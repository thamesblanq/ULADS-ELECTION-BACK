import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  ConflictException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Resend } from 'resend';
import * as argon2 from 'argon2';
import { randomInt, randomBytes, createHash } from 'crypto';

import { DatabaseService } from '../../database/database.service';

interface StudentRecord {
  id: string;
  matric_number: string;
  email: string;
  full_name: string;
  registration_status: string;
}

interface OtpRecord {
  id: string;
  otp_hash: string;
  attempts: number;
}

@Injectable()
export class StudentAuthService {
  private readonly resend: Resend;
  private readonly emailFrom: string;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    const emailFrom = this.configService.get<string>('EMAIL_FROM');

    if (!apiKey || !emailFrom) {
      throw new Error('Resend email configuration is missing');
    }

    this.resend = new Resend(apiKey);
    this.emailFrom = emailFrom;
  }

  // EXISTING STUDENT LOGIN OTP

  async requestOtp(matricNumber: string, email: string) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    const result = await this.databaseService.query<StudentRecord>(
      `SELECT id, matric_number, email, full_name, registration_status
       FROM students
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2
       LIMIT 1`,
      [normalizedMatric, normalizedEmail],
    );

    const student = result.rows[0];

    if (!student || student.registration_status !== 'approved') {
      throw new UnauthorizedException(
        'Unable to authenticate student with these details',
      );
    }

    const otp = randomInt(100000, 1000000).toString();
    const otpHash = await argon2.hash(otp);

    await this.databaseService.query(
      `DELETE FROM student_login_otps
       WHERE student_id = $1
       AND verified_at IS NULL`,
      [student.id],
    );

    const inserted = await this.databaseService.query<{ id: string }>(
      `INSERT INTO student_login_otps
       (student_id, otp_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '5 minutes')
       RETURNING id`,
      [student.id, otpHash],
    );

    const otpRecordId = inserted.rows[0].id;

    try {
      const { error } = await this.resend.emails.send({
        from: this.emailFrom,
        to: student.email,
        subject: 'Your ULADS Election Portal Verification Code',
        html: `
          <div style="font-family: Arial, sans-serif;">
            <h2>ULADS Election Portal</h2>
            <p>Hello ${this.escapeHtml(student.full_name)},</p>
            <p>Your login verification code is:</p>
            <h1 style="letter-spacing: 8px;">${otp}</h1>
            <p>This code expires in 5 minutes.</p>
            <p>If you did not request this code, please ignore this email.</p>
          </div>
        `,
      });

      if (error) {
        throw new Error('Email delivery failed');
      }
    } catch {
      await this.databaseService.query(
        `DELETE FROM student_login_otps WHERE id = $1`,
        [otpRecordId],
      );

      throw new InternalServerErrorException(
        'Unable to send verification code. Please try again.',
      );
    }

    return {
      message: 'Verification code sent to your registered email.',
    };
  }

  async verifyOtp(matricNumber: string, email: string, otp: string) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    const studentResult = await this.databaseService.query<StudentRecord>(
      `SELECT id, matric_number, email, full_name, registration_status
       FROM students
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2
       LIMIT 1`,
      [normalizedMatric, normalizedEmail],
    );

    const student = studentResult.rows[0];

    if (!student || student.registration_status !== 'approved') {
      throw new UnauthorizedException('Invalid verification request');
    }

    const otpResult = await this.databaseService.query<OtpRecord>(
      `SELECT id, otp_hash, attempts
       FROM student_login_otps
       WHERE student_id = $1
       AND verified_at IS NULL
       AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1`,
      [student.id],
    );

    const otpRecord = otpResult.rows[0];

    if (!otpRecord || otpRecord.attempts >= 5) {
      throw new UnauthorizedException('Invalid or expired verification code');
    }

    const isValid = await argon2.verify(otpRecord.otp_hash, otp);

    if (!isValid) {
      await this.databaseService.query(
        `UPDATE student_login_otps
         SET attempts = attempts + 1
         WHERE id = $1
         AND verified_at IS NULL
         AND attempts < 5`,
        [otpRecord.id],
      );

      throw new UnauthorizedException('Incorrect verification code');
    }

    const verified = await this.databaseService.query<{ id: string }>(
      `UPDATE student_login_otps
       SET verified_at = NOW()
       WHERE id = $1
       AND verified_at IS NULL
       AND expires_at > NOW()
       AND attempts < 5
       RETURNING id`,
      [otpRecord.id],
    );

    if (verified.rowCount !== 1) {
      throw new UnauthorizedException(
        'Verification code has expired or already been used',
      );
    }

    const accessToken = await this.jwtService.signAsync({
      sub: student.id,
      email: student.email,
      role: 'student',
    });

    return {
      message: 'Student login successful',
      student: {
        id: student.id,
        fullName: student.full_name,
        matricNumber: student.matric_number,
        email: student.email,
      },
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 1800,
    };
  }

  // NEW: STUDENT REGISTRATION OTP

  async requestRegistrationOtp(matricNumber: string, email: string) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedMatric || !normalizedEmail) {
      throw new UnauthorizedException(
        'Matriculation number and email are required.',
      );
    }

    // Prevent applicants who already have an approved or pending
    // registration from starting another application.
    const existingStudent = await this.databaseService.query<{
      registration_status: string;
    }>(
      `SELECT registration_status
       FROM students
       WHERE UPPER(BTRIM(matric_number)) = $1
       LIMIT 1`,
      [normalizedMatric],
    );

    const existingStatus = existingStudent.rows[0]?.registration_status;

    if (existingStatus === 'approved') {
      throw new ConflictException(
        'This student is already registered and approved. Please sign in.',
      );
    }

    if (existingStatus === 'pending') {
      throw new ConflictException(
        'A registration application for this matriculation number is already awaiting approval.',
      );
    }

    const otp = randomInt(100000, 1000000).toString();
    const otpHash = await argon2.hash(otp);

    // Remove previous unused registration codes for these details.
    await this.databaseService.query(
      `DELETE FROM student_registration_otps
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2
       AND consumed_at IS NULL`,
      [normalizedMatric, normalizedEmail],
    );

    const inserted = await this.databaseService.query<{ id: string }>(
      `INSERT INTO student_registration_otps
       (matric_number, email, otp_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes')
       RETURNING id`,
      [normalizedMatric, normalizedEmail, otpHash],
    );

    const otpRecordId = inserted.rows[0].id;

    try {
      const { error } = await this.resend.emails.send({
        from: this.emailFrom,
        to: normalizedEmail,
        subject: 'Your ULADS Election Portal Registration Code',
        html: `
          <div style="font-family: Arial, sans-serif;">
            <h2>ULADS Election Portal</h2>
            <p>Your registration verification code is:</p>
            <h1 style="letter-spacing: 8px;">${otp}</h1>
            <p>This code expires in 5 minutes.</p>
            <p>If you did not request this code, please ignore this email.</p>
          </div>
        `,
      });

      if (error) {
        throw new Error('Email delivery failed');
      }
    } catch {
      await this.databaseService.query(
        `DELETE FROM student_registration_otps WHERE id = $1`,
        [otpRecordId],
      );

      throw new InternalServerErrorException(
        'Unable to send registration verification code. Please try again.',
      );
    }

    return {
      message: 'Registration verification code sent to your email.',
    };
  }

  // NEW: VERIFY REGISTRATION OTP

  async verifyRegistrationOtp(
    matricNumber: string,
    email: string,
    otp: string,
  ) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    const result = await this.databaseService.query<OtpRecord>(
      `SELECT id, otp_hash, attempts
       FROM student_registration_otps
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2
       AND verified_at IS NULL
       AND consumed_at IS NULL
       AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalizedMatric, normalizedEmail],
    );

    const otpRecord = result.rows[0];

    if (!otpRecord || otpRecord.attempts >= 5) {
      throw new UnauthorizedException(
        'Invalid or expired registration verification code.',
      );
    }

    const isValid = await argon2.verify(otpRecord.otp_hash, otp);

    if (!isValid) {
      await this.databaseService.query(
        `UPDATE student_registration_otps
         SET attempts = attempts + 1
         WHERE id = $1
         AND verified_at IS NULL
         AND attempts < 5`,
        [otpRecord.id],
      );

      throw new UnauthorizedException('Incorrect verification code.');
    }

    // Generate a separate, short-lived registration credential.
    // This is NOT a student login token.
    const verificationToken = randomBytes(32).toString('hex');

    const verificationTokenHash = createHash('sha256')
      .update(verificationToken)
      .digest('hex');

    const verified = await this.databaseService.query<{ id: string }>(
      `UPDATE student_registration_otps
       SET verified_at = NOW(),
           verification_token_hash = $2,
           verification_token_expires_at = NOW() + INTERVAL '10 minutes'
       WHERE id = $1
       AND verified_at IS NULL
       AND consumed_at IS NULL
       AND expires_at > NOW()
       AND attempts < 5
       RETURNING id`,
      [otpRecord.id, verificationTokenHash],
    );

    if (verified.rowCount !== 1) {
      throw new UnauthorizedException(
        'Verification code has expired or already been used.',
      );
    }

    return {
      message:
        'Email verified successfully. You can now submit your application.',
      verificationToken,
    };
  }

  // EXISTING STUDENT PROFILE

  async getProfile(studentId: string) {
    const result = await this.databaseService.query<StudentRecord>(
      `SELECT id, matric_number, email, full_name, registration_status
       FROM students
       WHERE id = $1
       AND registration_status = 'approved'
       LIMIT 1`,
      [studentId],
    );

    const student = result.rows[0];

    if (!student) {
      throw new UnauthorizedException('Student account not available');
    }

    return {
      id: student.id,
      fullName: student.full_name,
      matricNumber: student.matric_number,
      email: student.email,
    };
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      };

      return entities[character];
    });
  }
}
