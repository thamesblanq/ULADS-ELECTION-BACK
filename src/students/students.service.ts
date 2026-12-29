import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';

import { DatabaseService } from '../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { StudentRegistrationDto } from './dto/student-registration.dto';

interface OfficialStudentRecord {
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

  async register(dto: StudentRegistrationDto) {
    const matricNumber = dto.matricNumber.trim().toUpperCase();
    const fullName = dto.fullName.trim();
    const email = dto.email.trim().toLowerCase();
    const academicClass = dto.academicClass.trim();

    return this.databaseService.transaction(async (client) => {
      const result = await client.query<OfficialStudentRecord>(
        `SELECT id, registration_status
         FROM students
         WHERE UPPER(BTRIM(matric_number)) = $1
           AND LOWER(BTRIM(full_name)) = LOWER($2)
           AND LOWER(BTRIM(email)) = LOWER($3)
         LIMIT 1
         FOR UPDATE`,
        [matricNumber, fullName, email],
      );

      const officialStudent = result.rows[0];

      if (!officialStudent) {
        throw new BadRequestException(
          'Your details could not be verified. Please check your information or contact the administrator.',
        );
      }

      if (officialStudent.registration_status !== 'not_registered') {
        throw new ConflictException(
          'A registration request already exists for this student.',
        );
      }

      const updateResult = await client.query<RegisteredStudent>(
        `UPDATE students
         SET registration_status = 'pending',
             registration_submitted_at = NOW(),
             registration_reviewed_at = NULL,
             registration_reviewed_by = NULL,
             rejection_reason = NULL
         WHERE id = $1
           AND registration_status = 'not_registered'
         RETURNING
           id,
           full_name,
           matric_number,
           email,
           academic_class,
           registration_status,
           registration_submitted_at`,
        [officialStudent.id],
      );

      const student = updateResult.rows[0];

      if (!student) {
        throw new ConflictException(
          'A registration request already exists for this student.',
        );
      }

      return {
        message:
          'Registration submitted successfully. Awaiting admin approval.',
        registration: {
          matricNumber: student.matric_number,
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
