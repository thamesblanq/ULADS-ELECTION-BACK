import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { createHash } from 'crypto';
import nodemailer from 'nodemailer';

import { DatabaseService } from '../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { StudentRegistrationDto } from './dto/student-registration.dto';

interface RegistrationOtpRecord {
  id: string;
}

interface ExistingStudentRecord {
  id: string;
  registration_status: string;
}

export interface RegisteredStudent {
  id: string;
  full_name: string;
  matric_number: string;
  email: string;
  academic_class: string;
  registration_status: string;
  registration_submitted_at: Date | null;
}

export interface StudentRegistration {
  id: string;
  full_name: string;
  matric_number: string;
  email: string;
  academic_class: string;
  registration_status: string;
  registration_submitted_at: Date;
}

@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // EMAIL NOTIFICATIONS

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private async sendRegistrationDecisionEmail(
    student: RegisteredStudent,
    decision: 'approved' | 'rejected',
    reason?: string,
  ): Promise<void> {
    try {
      const emailProvider = (
        process.env.EMAIL_PROVIDER ?? 'resend'
      ).toLowerCase();

      if (emailProvider !== 'gmail') {
        this.logger.warn(
          `Registration notification not sent: unsupported email provider "${emailProvider}".`,
        );
        return;
      }

      const smtpUser = process.env.SMTP_USER;
      const smtpPass = process.env.SMTP_PASS;
      const emailFrom = process.env.EMAIL_FROM ?? smtpUser;

      if (!smtpUser || !smtpPass || !emailFrom) {
        this.logger.error(
          'Registration notification not sent: Gmail SMTP configuration is incomplete.',
        );
        return;
      }

      const port = Number(process.env.SMTP_PORT ?? 465);

      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const fullName = student.full_name || 'Student';
      const safeName = this.escapeHtml(fullName);
      const safeMatricNumber = this.escapeHtml(student.matric_number);
      const safeClass = this.escapeHtml(student.academic_class);

      let subject: string;
      let html: string;
      let text: string;

      if (decision === 'approved') {
        subject = 'ULADS Elections - Registration Approved';

        html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
            <div style="background-color: #172554; padding: 24px; text-align: center;">
              <h2 style="color: #ffffff; margin: 0;">ULADS Elections</h2>
            </div>

            <div style="padding: 28px 24px;">
              <h2 style="color: #15803d;">Registration Approved</h2>

              <p>Hello ${safeName},</p>

              <p>
                Your student registration for the ULADS Elections platform
                has been reviewed and approved.
              </p>

              <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px;">
                <p><strong>Matriculation Number:</strong> ${safeMatricNumber}</p>
                <p><strong>Academic Class:</strong> ${safeClass}</p>
                <p><strong>Status:</strong> Approved</p>
              </div>

              <p>
                You can now access the student portal using your registered
                matriculation number and email address.
              </p>

              <p>
                Thank you for registering.
              </p>

              <p style="margin-top: 28px;">
                Regards,<br />
                <strong>ULADS Elections Team</strong>
              </p>
            </div>
          </div>
        `;

        text = `
Hello ${fullName},

Your student registration for the ULADS Elections platform has been approved.

Matriculation Number: ${student.matric_number}
Academic Class: ${student.academic_class}
Status: Approved

You can now access the student portal using your registered matriculation number and email address.

Regards,
ULADS Elections Team
        `.trim();
      } else {
        const rejectionReason =
          reason?.trim() || 'No specific reason was provided.';
        const safeReason = this.escapeHtml(rejectionReason);

        subject = 'ULADS Elections - Registration Update';

        html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
            <div style="background-color: #172554; padding: 24px; text-align: center;">
              <h2 style="color: #ffffff; margin: 0;">ULADS Elections</h2>
            </div>

            <div style="padding: 28px 24px;">
              <h2 style="color: #b91c1c;">Registration Not Approved</h2>

              <p>Hello ${safeName},</p>

              <p>
                Your student registration application for the ULADS Elections
                platform has been reviewed. Unfortunately, it was not approved.
              </p>

              <div style="background-color: #f3f4f6; padding: 16px; border-radius: 8px;">
                <p><strong>Matriculation Number:</strong> ${safeMatricNumber}</p>
                <p><strong>Academic Class:</strong> ${safeClass}</p>
                <p><strong>Status:</strong> Rejected</p>
              </div>

              <h3>Reason for rejection</h3>

              <div style="background-color: #fef2f2; padding: 16px; border-left: 4px solid #b91c1c; border-radius: 4px;">
                ${safeReason}
              </div>

              <p>
                If you need to correct your application, you may submit
                another registration application through the student portal.
                Please ensure the information provided is accurate.
              </p>

              <p style="margin-top: 28px;">
                Regards,<br />
                <strong>ULADS Elections Team</strong>
              </p>
            </div>
          </div>
        `;

        text = `
Hello ${fullName},

Your student registration application for the ULADS Elections platform was reviewed but was not approved.

Matriculation Number: ${student.matric_number}
Academic Class: ${student.academic_class}
Status: Rejected

Reason for rejection:
${rejectionReason}

If you need to correct your application, you may submit another registration application through the student portal. Please ensure the information provided is accurate.

Regards,
ULADS Elections Team
        `.trim();
      }

      const result = await transporter.sendMail({
        from: emailFrom,
        to: student.email,
        subject,
        text,
        html,
      });

      this.logger.log(
        `Registration ${decision} email accepted by SMTP for ${student.matric_number}. Message ID: ${result.messageId}`,
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.error(
        `Failed to send registration ${decision} email to ${student.email}: ${message}`,
      );

      // Email failure must not undo an admin's registration decision.
    }
  }

  // STUDENT REGISTRATION

  async register(dto: StudentRegistrationDto, verificationToken: string) {
    const matricNumber = dto.matricNumber.trim().toUpperCase();
    const fullName = dto.fullName.trim();
    const email = dto.email.trim().toLowerCase();
    const academicClass = dto.academicClass.trim();

    if (!verificationToken?.trim()) {
      throw new UnauthorizedException(
        'Email verification is required before registration.',
      );
    }

    if (!matricNumber || !fullName || !email || !academicClass) {
      throw new BadRequestException('All registration fields are required.');
    }

    const verificationTokenHash = createHash('sha256')
      .update(verificationToken.trim())
      .digest('hex');

    return this.databaseService.transaction(async (client) => {
      const verificationResult = await client.query<RegistrationOtpRecord>(
        `SELECT id
           FROM student_registration_otps
           WHERE UPPER(BTRIM(matric_number)) = $1
             AND LOWER(BTRIM(email)) = $2
             AND verification_token_hash = $3
             AND verified_at IS NOT NULL
             AND verification_token_expires_at > NOW()
             AND consumed_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1
           FOR UPDATE`,
        [matricNumber, email, verificationTokenHash],
      );

      const verificationRecord = verificationResult.rows[0];

      if (!verificationRecord) {
        throw new UnauthorizedException(
          'Your email verification has expired or is invalid. Please verify your email again.',
        );
      }

      const consumedResult = await client.query<{ id: string }>(
        `UPDATE student_registration_otps
         SET consumed_at = NOW()
         WHERE id = $1
           AND consumed_at IS NULL
           AND verification_token_expires_at > NOW()
         RETURNING id`,
        [verificationRecord.id],
      );

      if (consumedResult.rowCount !== 1) {
        throw new UnauthorizedException(
          'This email verification has already been used or has expired.',
        );
      }

      const existingResult = await client.query<ExistingStudentRecord>(
        `SELECT id, registration_status
         FROM students
         WHERE UPPER(BTRIM(matric_number)) = $1
         LIMIT 1
         FOR UPDATE`,
        [matricNumber],
      );

      const existingStudent = existingResult.rows[0];

      let student: RegisteredStudent | undefined;

      if (existingStudent) {
        if (
          existingStudent.registration_status === 'approved' ||
          existingStudent.registration_status === 'pending'
        ) {
          throw new ConflictException(
            'A registration application already exists for this matriculation number.',
          );
        }

        const updateResult = await client.query<RegisteredStudent>(
          `UPDATE students
           SET full_name = $2,
               email = $3,
               academic_class = $4,
               registration_status = 'pending',
               registration_submitted_at = NOW(),
               registration_reviewed_at = NULL,
               registration_reviewed_by = NULL,
               rejection_reason = NULL,
               updated_at = NOW()
           WHERE id = $1
           RETURNING
             id,
             full_name,
             matric_number,
             email,
             academic_class,
             registration_status,
             registration_submitted_at`,
          [existingStudent.id, fullName, email, academicClass],
        );

        student = updateResult.rows[0];
      } else {
        const insertResult = await client.query<RegisteredStudent>(
          `INSERT INTO students (
             matric_number,
             email,
             full_name,
             academic_class,
             registration_status,
             registration_submitted_at
           )
           VALUES ($1, $2, $3, $4, 'pending', NOW())
           RETURNING
             id,
             full_name,
             matric_number,
             email,
             academic_class,
             registration_status,
             registration_submitted_at`,
          [matricNumber, email, fullName, academicClass],
        );

        student = insertResult.rows[0];
      }

      if (!student) {
        throw new ConflictException(
          'Unable to submit your registration. Please try again.',
        );
      }

      return {
        message:
          'Registration submitted successfully. Awaiting admin approval.',
        registration: {
          id: student.id,
          fullName: student.full_name,
          matricNumber: student.matric_number,
          email: student.email,
          academicClass: student.academic_class,
          status: student.registration_status,
          submittedAt: student.registration_submitted_at,
        },
      };
    });
  }

  // ADMIN: VIEW PENDING REGISTRATIONS

  async getPendingRegistrations() {
    const result = await this.databaseService.query<RegisteredStudent>(
      `SELECT
         id,
         full_name,
         matric_number,
         email,
         academic_class,
         registration_status,
         registration_submitted_at
       FROM students
       WHERE registration_status = 'pending'
       ORDER BY registration_submitted_at ASC`,
    );

    return {
      count: result.rows.length,
      registrations: result.rows,
    };
  }

  // ADMIN: APPROVE REGISTRATION

  async approveRegistration(studentId: string, adminId: string) {
    const response = await this.databaseService.transaction(async (client) => {
      const existingResult = await client.query<RegisteredStudent>(
        `SELECT
           id,
           full_name,
           matric_number,
           email,
           academic_class,
           registration_status,
           registration_submitted_at
         FROM students
         WHERE id = $1
         FOR UPDATE`,
        [studentId],
      );

      const existingStudent = existingResult.rows[0];

      if (
        !existingStudent ||
        existingStudent.registration_status !== 'pending'
      ) {
        throw new ConflictException(
          'Student registration not found or already reviewed.',
        );
      }

      const result = await client.query<RegisteredStudent>(
        `UPDATE students
         SET registration_status = 'approved',
             registration_reviewed_at = NOW(),
             registration_reviewed_by = $2,
             rejection_reason = NULL
         WHERE id = $1
         RETURNING
           id,
           full_name,
           matric_number,
           email,
           academic_class,
           registration_status,
           registration_submitted_at`,
        [studentId, adminId],
      );

      const student = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'STUDENT_REGISTRATION_APPROVED',
        entityType: 'student',
        entityId: student.id,
        description: `Approved registration for ${student.full_name} (${student.matric_number})`,
        metadata: {
          previousStatus: existingStudent.registration_status,
          newStatus: student.registration_status,
          academicClass: student.academic_class,
        },
      });

      return {
        message: 'Student registration approved successfully.',
        student,
      };
    });

    // Send the email only after the database transaction commits.
    await this.sendRegistrationDecisionEmail(response.student, 'approved');

    return response;
  }

  // ADMIN: REJECT REGISTRATION

  async rejectRegistration(studentId: string, adminId: string, reason: string) {
    const rejectionReason = reason.trim();

    const response = await this.databaseService.transaction(async (client) => {
      const existingResult = await client.query<RegisteredStudent>(
        `SELECT
           id,
           full_name,
           matric_number,
           email,
           academic_class,
           registration_status,
           registration_submitted_at
         FROM students
         WHERE id = $1
         FOR UPDATE`,
        [studentId],
      );

      const existingStudent = existingResult.rows[0];

      if (
        !existingStudent ||
        existingStudent.registration_status !== 'pending'
      ) {
        throw new ConflictException(
          'Student registration not found or already reviewed.',
        );
      }

      const result = await client.query<RegisteredStudent>(
        `UPDATE students
         SET registration_status = 'rejected',
             registration_reviewed_at = NOW(),
             registration_reviewed_by = $2,
             rejection_reason = $3
         WHERE id = $1
         RETURNING
           id,
           full_name,
           matric_number,
           email,
           academic_class,
           registration_status,
           registration_submitted_at`,
        [studentId, adminId, rejectionReason],
      );

      const student = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'STUDENT_REGISTRATION_REJECTED',
        entityType: 'student',
        entityId: student.id,
        description: `Rejected registration for ${student.full_name} (${student.matric_number})`,
        metadata: {
          previousStatus: existingStudent.registration_status,
          newStatus: student.registration_status,
          reason: rejectionReason,
        },
      });

      return {
        message: 'Student registration rejected.',
        student,
        reason: rejectionReason,
      };
    });

    // Send the email only after the database transaction commits.
    await this.sendRegistrationDecisionEmail(
      response.student,
      'rejected',
      rejectionReason,
    );

    return response;
  }

  // ADMIN: REGISTRATION STATISTICS

  async getRegistrationStatistics() {
    const result = await this.databaseService.query<{
      total_students: number;
      not_registered: number;
      pending: number;
      approved: number;
      rejected: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_students,
         COUNT(*) FILTER (
           WHERE registration_status = 'not_registered'
         )::int AS not_registered,
         COUNT(*) FILTER (
           WHERE registration_status = 'pending'
         )::int AS pending,
         COUNT(*) FILTER (
           WHERE registration_status = 'approved'
         )::int AS approved,
         COUNT(*) FILTER (
           WHERE registration_status = 'rejected'
         )::int AS rejected
       FROM students`,
    );

    return result.rows[0];
  }
}
