# Dynamic Multi-Website Sales CRM

Production-oriented, modular Multi-Website Sales CRM built with **React + Vite + Tailwind CSS** on the frontend and **Node.js + Express 5 + MongoDB (Mongoose 9) + Socket.IO** on the backend.

## Architecture Principles

- **Zero hardcoded business data**: All websites, users, leads, stages, settings, and metrics come from MongoDB.
- **Unlimited dynamic websites**: Register any number of websites from **Admin → Websites**; each receives a unique cryptographically hashed API credential (`apiKeyPrefix` + SHA-256 `apiKeyHash`, shown once on creation/rotation).
- **Strict website-based lead assignment (NO round-robin)**:
  - Each website has one optional default salesperson.
  - One salesperson can manage multiple websites.
  - Changing a website's default owner affects **future leads only**.
  - Deactivated users never receive new leads.
  - Admin (and scoped Sales Managers) can manually override ownership on individual or bulk leads.
  - All ownership changes are logged in `AssignmentHistory`.
- **Three separate role modules & layouts**:
  - `ADMIN` → `/admin/*`
  - `SALES_MANAGER` → `/manager/*`
  - `SALESPERSON` → `/sales/*`
- **Backend-enforced RBAC & data isolation**: Every route verifies JWT access token, active status, permission matrix, and MongoDB scope filters.

## Project Structure

```
Sales_CRM/
  backend/
    server.js
    src/
      app.js
      config/          # env, db, socket
      constants/       # roles, permissions, system stage defaults
      middleware/      # auth, rbac, websiteAuth, sanitize, validate, rateLimit, upload, error
      services/        # assignment.service, scope.service, notification.service, audit.service
      utils/           # ApiError, asyncHandler, crypto, csv, pagination
      scripts/         # setupAdmin.js
      modules/         # auth, users, websites, stages, leads, followups, notifications,
                       # integrations, reports, settings, audit
    tests/
      crm.test.js
  frontend/
    src/
      app/             # App.jsx, router.jsx, providers (Auth, Toast)
      components/      # reusable ui, forms, tables, charts, modals, feedback
      constants/
      services/api/    # Axios client with refresh-token retry queue
      utils/
      styles/
      modules/
        auth/
        admin/
        sales-manager/
        salesperson/
        shared/
```

## Quick Start

### 1. Backend (`PORT=5300`)

Configure `backend/.env` (see `backend/.env.example`) pointing to local MongoDB:

```env
PORT=5300
MONGO_URI=mongodb://127.0.0.1:27017/sales_crm
```

Start the API server:

```powershell
cd backend
npm run dev
```

### 2. Initial Admin Setup (One-Time, Secure)

Option A — via the web UI:
Open `http://localhost:5173` — when no `ADMIN` exists, it automatically redirects to `/setup`, which locks permanently after creating the first administrator.

Option B — via CLI:
```powershell
cd backend
node src/scripts/setupAdmin.js --name "Your Name" --email "admin@yourdomain.com" --password "StrongPassword123!"
```

### 3. Frontend (`PORT=5173`)

```powershell
cd frontend
npm run dev
```

## Integrating External Websites

Use a server-to-server call from each website's **Node.js backend** (never expose API keys in React frontend code):

```http
POST http://<CRM_HOST>:5300/api/integrations/leads
X-API-Key: <WEBSITE_API_KEY>
Idempotency-Key: <UNIQUE_SUBMISSION_ID>
Content-Type: application/json

{
  "name": "Lead Name",
  "email": "lead@example.com",
  "phone": "+1 555-0100",
  "message": "Inquiry message",
  "source": "contact_form",
  "formName": "hero_form",
  "pageUrl": "https://yoursite.com/contact",
  "externalLeadId": "EXT-12345",
  "utm": { "source": "google", "medium": "cpc", "campaign": "spring" }
}
```

### Recommended Outbox Pattern (Zero Lost Leads)
1. Save the inquiry inside the website's own MongoDB database first.
2. Mark `crmSyncStatus: 'pending'`.
3. Send to `POST /api/integrations/leads` with `Idempotency-Key` set to the website's lead `_id`.
4. On network error / `5xx`, keep `pending` and retry with exponential backoff. Retries are completely safe because the CRM enforces idempotency per website.

## Testing

```powershell
cd backend
npm test
```

Runs `tests/crm.test.js` against an isolated `sales_crm_test` database and drops it afterward.
