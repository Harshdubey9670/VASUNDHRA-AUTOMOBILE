# AutoDesk — Dealership Management System (DMS)

**Branch: Sultanpur, Uttar Pradesh, India**

AutoDesk is a production-oriented Dealership Management System engineered specifically for auto-rickshaw and e-rickshaw dealerships in India. It is built as a TypeScript monorepo with an Express backend, React/Vite web application, MongoDB Atlas database integration, Zod schema validation, and S3-compatible private document storage.

---

## Architecture Overview

```
autodesk/
├── apps/
│   └── web/                   # Frontend React + TypeScript + Vite + Tailwind CSS
├── services/
│   └── api/                   # Backend Express + Node.js + TypeScript + Mongoose
├── packages/
│   ├── shared-types/          # Type definitions shared between frontend and backend
│   └── validation/            # Zod validation schemas for API inputs & environment
├── .env.example               # Root environment configuration template (no secrets)
├── package.json               # Root monorepo workspace configuration
├── tsconfig.base.json         # Strict base TypeScript compiler options
└── DEVELOPMENT_STATUS.md      # Live development status, test results & audit log
```

### Business Scope

- **Dealership Branch**: Sultanpur, Uttar Pradesh (single branch configuration).
- **Authorized User Tiers**: 2–3 active users:
  - `ADMIN` / Dealership Owner
  - `MANAGER` / Branch Manager
  - `STAFF` / Sales Executive
- **Vehicle Scope**: Auto-Rickshaws & E-Rickshaws (Electric, CNG, Petrol, Diesel).
- **Core Operations**: Digital customer onboarding, KYC document verification (Aadhaar, PAN), inventory tracking, sales invoicing, down payments, and installment (EMI) recording.
- **Device Support**: Fully responsive across mobile, tablet, and desktop viewports.

---

## Security & Compliance Architecture

1. **Centralized Sensitive Data Masking**:
   - Aadhaar numbers are masked to `XXXX-XXXX-1234`.
   - PAN numbers are masked to `XXXXX1234X`.
   - Passwords, Bearer tokens, secrets, and raw document payloads are automatically redacted from all application logs.
2. **Private Document Storage**:
   - Customer identity proofs and vehicle papers are stored via S3-compatible object storage with server-side encryption (AES-256).
   - Zero direct public folder exposure; documents are accessed strictly via short-lived pre-signed URLs.
3. **Environment Separation**:
   - Independent configuration management for `development`, `test`, and `production`.
   - Environment variables are strictly parsed and validated at startup using Zod (`@autodesk/validation`).
4. **Standardized API Contract**:
   - Success: `{ "success": true, "data": ..., "timestamp": "..." }`
   - Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] }, "timestamp": "..." }`

---

## Prerequisites

- **Node.js**: `v20.x` or higher (verified on Node `v25.2.1`)
- **npm**: `v10.x` or higher
- **MongoDB**: Local MongoDB instance (`mongodb://localhost:27017`) or MongoDB Atlas URI
- **S3 Storage (Optional for Foundation)**: AWS S3, MinIO, or Cloudflare R2 credentials

---

## Quickstart & Installation

### 1. Clone the repository and install dependencies

```bash
git clone <repository_url>
cd Vasundhra
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Review and adjust variables in `.env`:

```env
NODE_ENV=development
PORT=5000
API_PREFIX=/api/v1
CORS_ORIGIN=http://localhost:5173

# Set your MongoDB Atlas or local connection string:
MONGODB_URI=mongodb://localhost:27017/autodesk_dev
MONGODB_DEBUG=false

# Generate strong secrets (min 16 characters):
JWT_SECRET=your_secure_random_secret_at_least_16_chars
JWT_EXPIRES_IN=7d

# S3 Document Storage (optional for Phase 0 foundation):
STORAGE_PROVIDER=s3
STORAGE_BUCKET=autodesk-documents-private
STORAGE_REGION=ap-south-1
```

### 3. Build Shared Packages

```bash
npm run build
```

### 4. Run Development Servers

To run both backend API and frontend web concurrently:

```bash
npm run dev
```

Or run individual workspaces:

```bash
# Start Backend API (runs on http://localhost:5000)
npm run dev:api

# Start Frontend Web (runs on http://localhost:5173)
npm run dev:web
```

---

## Verifying Health & Probes

| Endpoint                              | Method | Description                                                           |
| ------------------------------------- | ------ | --------------------------------------------------------------------- |
| `http://localhost:5000/health`        | `GET`  | Full system health check (Express, MongoDB state, latency, S3 status) |
| `http://localhost:5000/health/live`   | `GET`  | Service liveness probe (uptime & status)                              |
| `http://localhost:5000/health/ready`  | `GET`  | Readiness probe (database connection readiness)                       |
| `http://localhost:5000/api/v1/health` | `GET`  | Versioned health check under API prefix                               |

In the web interface (`http://localhost:5173`), open **System & DB Health** in the sidebar to execute real-time diagnostic pings against the running API.

---

## Running Verification Tests & Linter

```bash
# Run all automated tests across workspaces (Vitest & Supertest)
npm test

# Run ESLint across monorepo
npm run lint

# Check code formatting with Prettier
npm run format:check
```

---

## Development Roadmap

- [x] **Phase 0: Project Audit & Foundation Layer** (Complete)
- [ ] **Module 01: Authentication, Dealership Staff & RBAC**
- [ ] **Module 02: Customer Records & KYC Verification (Aadhaar / PAN)**
- [ ] **Module 03: Auto & E-Rickshaw Inventory Management**
- [ ] **Module 04: Sales Invoicing & Tax Calculation**
- [ ] **Module 05: Financing, Down Payments & Installments (EMI)**
- [ ] **Module 06: Encrypted Document Vault & Audit Logs**
