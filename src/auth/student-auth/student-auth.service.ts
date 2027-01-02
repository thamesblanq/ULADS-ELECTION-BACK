import {
  Injectable,
  UnauthorizedException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Resend } from 'resend';
import * as nodemailer from 'nodemailer';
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

interface RegistrationOtpRecord {
  id: string;
  otp_hash: string;
  attempts: number;
}

type EmailProvider = 'gmail' | 'resend';

@Injectable()
export class StudentAuthService {
  private readonly logger = new Logger(StudentAuthService.name);

  private readonly emailProvider: EmailProvider;
  private readonly emailFrom: string;

  private readonly resend: Resend | null;
  private readonly smtpTransporter: nodemailer.Transporter | null;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    const provider = (
      this.configService.get<string>('EMAIL_PROVIDER') ?? 'resend'
    )
      .trim()
      .toLowerCase();

    if (provider !== 'gmail' && provider !== 'resend') {
      throw new Error(
        `Unsupported EMAIL_PROVIDER: ${provider}. Use gmail or resend.`,
      );
    }

    this.emailProvider = provider;
    this.emailFrom = this.configService.get<string>('EMAIL_FROM') ?? '';

    if (!this.emailFrom) {
      throw new Error('EMAIL_FROM configuration is missing');
    }

    if (this.emailProvider === 'gmail') {
      const smtpHost = this.configService.get<string>('SMTP_HOST') ?? '';

      const smtpPort = Number(
        this.configService.get<string>('SMTP_PORT') ?? '465',
      );

      const smtpUser = this.configService.get<string>('SMTP_USER') ?? '';

      const smtpPass = this.configService.get<string>('SMTP_PASS') ?? '';

      if (!smtpHost || !smtpUser || !smtpPass) {
        throw new Error(
          'Gmail SMTP configuration is incomplete. Check SMTP_HOST, SMTP_USER and SMTP_PASS.',
        );
      }

      if (!Number.isInteger(smtpPort) || smtpPort <= 0) {
        throw new Error('SMTP_PORT configuration is invalid');
      }

      this.smtpTransporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      this.resend = null;

      this.logger.log('Email provider configured: Gmail SMTP');
    } else {
      const apiKey = this.configService.get<string>('RESEND_API_KEY') ?? '';

      if (!apiKey) {
        throw new Error('RESEND_API_KEY configuration is missing');
      }

      this.resend = new Resend(apiKey);
      this.smtpTransporter = null;

      this.logger.log('Email provider configured: Resend');
    }
  }

  private logEmailError(context: string, error: unknown): void {
    if (error instanceof Error) {
      this.logger.error(
        `${context}: ${error.name}: ${error.message}`,
        error.stack,
      );
      return;
    }

    this.logger.error(`${context}: ${JSON.stringify(error)}`);
  }

  private async sendEmail(
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    if (this.emailProvider === 'gmail') {
      if (!this.smtpTransporter) {
        throw new Error('Gmail SMTP transporter is not configured');
      }

      const result = await this.smtpTransporter.sendMail({
        from: this.emailFrom,
        to,
        subject,
        html,
      });

      this.logger.log(
        `Email accepted by Gmail SMTP. Message ID: ${result.messageId}`,
      );

      return;
    }

    if (!this.resend) {
      throw new Error('Resend email provider is not configured');
    }

    const { data, error } = await this.resend.emails.send({
      from: this.emailFrom,
      to,
      subject,
      html,
    });

    if (error) {
      this.logEmailError('Resend email delivery failed', error);
      throw new Error('Resend rejected the email request');
    }

    this.logger.log(
      `Email accepted by Resend. Email ID: ${data?.id ?? 'not returned'}`,
    );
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
      const safeName = this.escapeHtml(student.full_name);

      await this.sendEmail(
        student.email,
        'Your ULADS Election Portal Verification Code',
        `
          <div style="font-family: Arial, sans-serif;">
            <h2>ULADS Election Portal</h2>
            <p>Hello ${safeName},</p>
            <p>Your login verification code is:</p>
            <h1 style="letter-spacing: 8px;">${otp}</h1>
            <p>This code expires in 5 minutes.</p>
            <p>If you did not request this code, please ignore this email.</p>
          </div>
        `,
      );
    } catch (error) {
      this.logEmailError('Student login OTP email operation failed', error);

      try {
        await this.databaseService.query(
          `DELETE FROM student_login_otps WHERE id = $1`,
          [otpRecordId],
        );
      } catch (cleanupError) {
        this.logEmailError('Student login OTP cleanup failed', cleanupError);
      }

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

  // NEW STUDENT REGISTRATION OTP

  async requestRegistrationOtp(matricNumber: string, email: string) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    this.logger.log(
      `Registration OTP requested for matric number ${normalizedMatric}`,
    );

    const otp = randomInt(100000, 1000000).toString();
    const otpHash = await argon2.hash(otp);

    this.logger.log('Registration OTP hash generated successfully');

    await this.databaseService.query(
      `DELETE FROM student_registration_otps
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2`,
      [normalizedMatric, normalizedEmail],
    );

    this.logger.log('Previous registration OTP records cleared');

    const inserted = await this.databaseService.query<{ id: string }>(
      `INSERT INTO student_registration_otps
       (matric_number, email, otp_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes')
       RETURNING id`,
      [normalizedMatric, normalizedEmail, otpHash],
    );

    const otpRecordId = inserted.rows[0].id;

    this.logger.log(
      `Registration OTP record created successfully: ${otpRecordId}`,
    );

    try {
      this.logger.log(
        `Sending registration verification email from ${this.emailFrom} using ${this.emailProvider}`,
      );

      await this.sendEmail(
        normalizedEmail,
        'Verify Your ULADS Student Registration',
        `
          <div style="font-family: Arial, sans-serif;">
            <h2>ULADS Election Portal</h2>
            <p>Your student registration verification code is:</p>
            <h1 style="letter-spacing: 8px;">${otp}</h1>
            <p>This code expires in 5 minutes.</p>
            <p>If you did not request this code, please ignore this email.</p>
          </div>
        `,
      );

      this.logger.log('Registration verification email sent successfully');
    } catch (error) {
      this.logEmailError('Registration OTP email operation failed', error);

      try {
        await this.databaseService.query(
          `DELETE FROM student_registration_otps WHERE id = $1`,
          [otpRecordId],
        );

        this.logger.log('Failed registration OTP record cleaned up');
      } catch (cleanupError) {
        this.logEmailError(
          'Failed to clean up registration OTP record',
          cleanupError,
        );
      }

      throw new InternalServerErrorException(
        'Unable to send verification code. Please try again.',
      );
    }

    return {
      message: 'Registration verification code sent to your email.',
    };
  }

  async verifyRegistrationOtp(
    matricNumber: string,
    email: string,
    otp: string,
  ) {
    const normalizedMatric = matricNumber.trim().toUpperCase();
    const normalizedEmail = email.trim().toLowerCase();

    const result = await this.databaseService.query<RegistrationOtpRecord>(
      `SELECT id, otp_hash, attempts
       FROM student_registration_otps
       WHERE UPPER(BTRIM(matric_number)) = $1
       AND LOWER(BTRIM(email)) = $2
       AND verified_at IS NULL
       AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalizedMatric, normalizedEmail],
    );

    const otpRecord = result.rows[0];

    if (!otpRecord || otpRecord.attempts >= 5) {
      throw new UnauthorizedException(
        'Invalid or expired registration verification code',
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

      throw new UnauthorizedException('Incorrect verification code');
    }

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
       AND expires_at > NOW()
       AND attempts < 5
       RETURNING id`,
      [otpRecord.id, verificationTokenHash],
    );

    if (verified.rowCount !== 1) {
      throw new UnauthorizedException(
        'Verification code has expired or already been used',
      );
    }

    return {
      message: 'Email verified successfully.',
      verificationToken,
    };
  }

  // STUDENT PROFILE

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
