# ULADS Election Management System (EMS)

A web-based Election Management System built for the **University of Lagos Association of Dental Students (ULADS)** to support the administration and conduct of student elections.

The system provides a centralized platform for election administration, student voter registration, candidate management, ballot submission, election monitoring, and results reporting.

The backend is built with **NestJS, TypeScript, and PostgreSQL**, using raw SQL queries for database operations.

---

## Features

### Authentication and Access Control

- Separate authentication strategies for administrators and students.
- JWT-based authentication.
- Role-specific protected API endpoints.
- Argon2 password hashing for administrator credentials.
- Email-based one-time password (OTP) authentication for students.

### Student Management

- Student registration using matriculation number, email, full name, and academic class.
- Registration approval and rejection by administrators.
- Registration status tracking.
- Student profile retrieval.

### Election Management

- Create, retrieve, update, and manage elections.
- Election lifecycle management:
  - Draft
  - Scheduled
  - Active
  - Closed
- Create and manage multiple positions within an election.
- Restrict election and position modifications once an election becomes active or closed.

### Candidate Management

- Add candidates to specific election positions.
- Store candidate names, academic levels, photographs (via image URLs), and manifestos.
- Approve or reject candidate applications.
- Track candidate review status and rejection reasons.
- Restrict candidate modifications once an election is active or closed.

### Voter Management

- Enroll eligible, approved students into an election.
- Retrieve election voter lists.
- Search and view voter participation statistics.
- Remove voters before an election becomes active.

### Voting

- Retrieve eligible students' ballots.
- Display approved candidates by position.
- Validate candidate and position selections.
- Prevent duplicate voting.
- Record ballot submissions transactionally.
- Track voter participation separately from individual ballot selections.

### Election Results

- Retrieve results for closed elections.
- Calculate votes received by candidates.
- Identify winners and tied positions.
- Calculate voter turnout and participation statistics.
- Handle positions without approved candidates or recorded votes.

### Dashboards and Audit Logging

- Administrative overview statistics.
- Election summaries and participation statistics.
- Student dashboard and election information.
- Recent administrative activity.
- Audit logs for administrative actions.

---

## Technology Stack

| Technology        | Purpose                    |
| ----------------- | -------------------------- |
| NestJS            | Backend framework          |
| TypeScript        | Programming language       |
| PostgreSQL        | Relational database        |
| Neon              | Hosted PostgreSQL database |
| Node.js           | Runtime environment        |
| `pg`              | PostgreSQL database driver |
| Passport.js       | Authentication strategies  |
| JWT               | Authentication tokens      |
| Argon2            | Password and OTP hashing   |
| Resend            | Email delivery             |
| class-validator   | Request validation         |
| class-transformer | Request transformation     |
| Swagger / OpenAPI | API documentation          |

---

## Architecture

The backend follows a modular architecture using NestJS modules.

Each major feature is separated into its own module, with controllers handling HTTP requests and services containing business logic.

Database operations are performed using PostgreSQL and parameterized SQL queries through the `pg` package. No ORM is used.

### Project Structure

```text
src/
├── auth/
│   ├── admin-auth/
│   ├── student-auth/
│   └── strategies/
│
├── database/
│
├── students/
│
├── elections/
│
├── candidates/
│
├── election-voters/
│
├── voting/
│
├── election-results/
│
├── admin-dashboard/
│
├── student-dashboard/
│
├── audit-logs/
│
├── app.module.ts
└── main.ts
```

---

## Database Design

The application uses PostgreSQL with UUID-based primary keys and relational constraints.

Major database tables include:

| Table                | Description                                           |
| -------------------- | ----------------------------------------------------- |
| `admins`             | Administrator accounts                                |
| `students`           | Official student records and registration information |
| `student_login_otps` | Student login OTP records                             |
| `elections`          | Election information and lifecycle status             |
| `election_positions` | Positions available within elections                  |
| `candidates`         | Candidate profiles and approval status                |
| `election_voters`    | Students eligible to vote in each election            |
| `election_ballots`   | Submitted ballots                                     |
| `ballot_selections`  | Candidate selections within submitted ballots         |
| `audit_logs`         | Administrative activity records                       |

### Ballot Privacy

The voting implementation separates voter participation tracking from individual ballot selections.

The `election_voters` table tracks whether an eligible student has voted, while submitted ballot selections are stored separately from the student's identity.

This separation is intended to support secret-ballot voting.

---

## API Documentation

The backend uses Swagger/OpenAPI for API documentation.

When the application is running, access the documentation at:

```text
/api/docs
```

### Main API Routes

| Module                 | Method | Endpoint                               |
| ---------------------- | ------ | -------------------------------------- |
| Admin Authentication   | POST   | `/auth/admin/login`                    |
| Admin Authentication   | GET    | `/auth/admin/me`                       |
| Student Authentication | POST   | `/auth/student/request-otp`            |
| Student Authentication | POST   | `/auth/student/verify-otp`             |
| Student Authentication | GET    | `/auth/student/me`                     |
| Student Registration   | POST   | `/students/register`                   |
| Elections              | GET    | `/elections`                           |
| Elections              | POST   | `/elections`                           |
| Elections              | GET    | `/elections/:id`                       |
| Elections              | PATCH  | `/elections/:id`                       |
| Positions              | POST   | `/elections/:electionId/positions`     |
| Positions              | GET    | `/elections/:electionId/positions`     |
| Candidates             | POST   | `/candidates/positions/:positionId`    |
| Candidates             | GET    | `/candidates/positions/:positionId`    |
| Voter Management       | POST   | `/elections/:electionId/voters/enroll` |
| Voting                 | GET    | `/voting/elections/:electionId/ballot` |
| Voting                 | POST   | `/voting/elections/:electionId/ballot` |
| Results                | GET    | `/election-results/:electionId`        |
| Admin Dashboard        | GET    | `/admin-dashboard/overview`            |
| Student Dashboard      | GET    | `/student-dashboard/overview`          |
| Audit Logs             | GET    | `/audit-logs`                          |

All administrative endpoints require administrator authentication. Student-specific endpoints require student authentication, except public registration and OTP authentication endpoints.

Refer to Swagger for complete request parameters, response schemas, and available routes.

---

## Getting Started

### Prerequisites

Ensure you have the following installed:

- Node.js
- pnpm
- PostgreSQL database or a Neon PostgreSQL account
- Git

### 1. Clone the Repository

```bash
git clone <https://github.com/thamesblanq/ULADS-ELECTION-BACK>
```

Navigate to the backend directory:

```bash
cd <https://github.com/thamesblanq/ULADS-ELECTION-BACK>/backend
```

If the repository contains only the backend, navigate directly into the cloned repository instead.

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Configure Environment Variables

Create a `.env` file in the backend root directory.

```env
PORT=3000

DATABASE_URL=your_postgresql_connection_string

JWT_ADMIN_SECRET=your_admin_jwt_secret
JWT_STUDENT_SECRET=your_student_jwt_secret

RESEND_API_KEY=your_resend_api_key
EMAIL_FROM=your_verified_sender_email
```

Replace the placeholder values with your actual credentials.

**Never commit your `.env` file or expose your database credentials, JWT secrets, or email API keys.**

### 4. Build the Application

```bash
pnpm build
```

### 5. Run the Application

Development mode:

```bash
pnpm start:dev
```

Production mode:

```bash
pnpm start:prod
```

The application listens on port `3000` by default, unless another port is supplied through the `PORT` environment variable.

---

## Deployment

The backend is intended to be deployed as a Render Web Service, with Neon PostgreSQL providing the hosted database.

### Render Configuration

| Setting        | Value                                          |
| -------------- | ---------------------------------------------- |
| Runtime        | Node                                           |
| Root Directory | `backend` if using a monorepo                  |
| Build Command  | `pnpm install --frozen-lockfile && pnpm build` |
| Start Command  | `pnpm start:prod`                              |

Configure the required environment variables in the Render dashboard.

The deployed API's Swagger documentation will be available at:

```text
https://YOUR-RENDER-SERVICE-URL/api/docs
```

Deployment status and the live API URL will be added once deployment is complete.

---

## Security Considerations

The backend incorporates several security measures:

- JWT-based authentication with separate administrator and student strategies.
- Argon2 hashing.
- Request validation using NestJS `ValidationPipe`.
- Rejection of unexpected request properties.
- Parameterized SQL queries.
- Database transactions for critical operations.
- Election lifecycle restrictions.
- Voter eligibility checks before ballot submission.
- Duplicate-voting prevention.
- Administrative audit logging.

Additional security review, operational monitoring, and deployment hardening are required before using the system for an actual institutional election.

---

## Current Development Status

The backend's core modules have been implemented, including authentication, student registration, election administration, candidate management, voter enrollment, voting, results, dashboards, and audit logging.

The next development phase focuses on:

- Frontend implementation.
- Integration of the frontend with the backend API.
- End-to-end testing.
- Deployment and integration verification.
- Additional security and production-readiness improvements.

---

## Contributing

Contributions, suggestions, and bug reports are welcome.

For significant changes, create a feature branch and submit a pull request for review.

---

## License

This project is currently developed for the University of Lagos Association of Dental Students (ULADS).

License details will be added when the project's licensing terms are established.
