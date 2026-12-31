import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { createHash } from 'crypto';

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
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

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
      // Find and lock the verified OTP record.
      // It must match both the matriculation number and email.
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

      // Consume the verification credential.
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

      // Check whether this matriculation number already exists.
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
        // An approved or pending application cannot be submitted again.
        if (
          existingStudent.registration_status === 'approved' ||
          existingStudent.registration_status === 'pending'
        ) {
          throw new ConflictException(
            'A registration application already exists for this matriculation number.',
          );
        }

        // Allow rejected applicants and old unregistered records
        // to submit or resubmit their applications.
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
        // No existing record: create a new student application.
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
    return this.databaseService.transaction(async (client) => {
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
  }

  // ADMIN: REJECT REGISTRATION

  async rejectRegistration(studentId: string, adminId: string, reason: string) {
    return this.databaseService.transaction(async (client) => {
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
        [studentId, adminId, reason.trim()],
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
          reason: reason.trim(),
        },
      });

      return {
        message: 'Student registration rejected.',
        student,
        reason: reason.trim(),
      };
    });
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
