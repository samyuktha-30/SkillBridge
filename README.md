# SkillBridge AI — Smart Skill-Gap, Proctored Assessment & Training Planner

**SkillBridge AI** is a full-stack workforce skill-gap analysis, proctored assessment, personalized AI learning roadmap, and manager reporting platform built across three cleanly separated tiers:

1. **Frontend (`/`)** — React 19, TypeScript, Vite, Material UI (MUI), Recharts, Axios, React Router, and MediaPipe Vision (`@mediapipe/tasks-vision`) for client-side proctoring.
2. **Backend (`/backend`)** — .NET 10 ASP.NET Core Web API (Clean Architecture: `Domain`, `Application`, `Infrastructure`, `API`, `UnitTests`) with EF Core, Microsoft SQL Server, ASP.NET Core Identity, JWT + Refresh Token Rotation, Hangfire, Serilog, Swagger, and QuestPDF.
3. **AI Service (`/ai-service`)** — Python FastAPI microservice powered by Google Gemini (`google-genai`) and Scikit-learn (`StandardScaler` + `KMeans` clustering with transparent `ExplainableRuleBased` fallback for cohorts `< 15`).

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite + MUI)"]
        UI["Employee / Manager / Admin UI"]
        Proctor["Fullscreen & MediaPipe Proctoring"]
    end

    subgraph Backend[".NET 10 Web API (Clean Architecture)"]
        API["REST API Controllers + Rate Limiting"]
        App["Application Services & Skill-Gap Engine"]
        Jobs["Hangfire Scheduled Jobs"]
        PDF["QuestPDF & CSV Report Exporter"]
    end

    subgraph Data["Persistence"]
        SQL[("Microsoft SQL Server")]
        Uploads[("Proctoring Evidence Storage")]
    end

    subgraph AI["Python FastAPI AI Service"]
        FastAPI["FastAPI Endpoints"]
        Gemini["Google Gemini (Chat, Plans, Questions)"]
        ML["Scikit-learn KMeans / Rule-Based Clustering"]
    end

    UI -->|"/api/v1/* (JWT)"| API
    Proctor -->|"Violations + Evidence"| API
    API --> App
    App --> SQL
    App --> Uploads
    App --> PDF
    App --> Jobs
    Jobs --> SQL
    App -->|"X-Internal-Service-Key"| FastAPI
    FastAPI --> Gemini
    FastAPI --> ML
```

---

## Key Capabilities

- **Role-Based Workspaces & Approvals**: Admin invitation codes, Manager/Employee signup approval workflows, and JWT + refresh token authentication.
- **Assessment Management & AI Question Generation**: Managers create, edit, assign, and publish timed assessments with optional Gemini-assisted question drafting.
- **Timed & Proctored Assessments**:
  - Server-authoritative UTC deadlines (`DeadlineUtc`) with automatic submission at `00:00`.
  - Refresh persistence for both remaining timer and saved answers.
  - Duplicate submission prevention (`409 Conflict` + UI submission locks).
  - Fullscreen enforcement, tab-switch detection, webcam face/phone detection, rate-limited violation logging, and evidence image upload/viewing.
- **Skill-Gap Analytics & AI Learning Plans**: Automated proficiency scoring against role requirements, KMeans / explainable clustering, personalized learning plans, and resource recommendations.
- **Manager Reports & Scheduling**: Generate, archive, and download **Skill gap summary**, **Assessment summary**, **Training progress**, and **Proctoring summary** reports in **CSV** or **PDF** (QuestPDF), with Hangfire recurring report schedules.

---

## Repository Structure

```text
├── src/                        # React 19 + TypeScript + MUI frontend
│   ├── api/                    # Axios API clients (auth, employee, manager, admin)
│   ├── auth/                   # AuthContext, ProtectedRoute, session storage
│   ├── components/             # Charts & shared UI components
│   ├── layouts/                # Public, Auth, Employee, and Manager layouts
│   ├── pages/                  # Employee, Manager, Admin, and Shared screens
│   └── utils/                  # Fullscreen & helper utilities
├── tests/frontend/             # Node/TSX frontend unit tests
├── backend/
│   ├── SkillBridge.sln
│   ├── src/
│   │   ├── SkillBridge.Domain/
│   │   ├── SkillBridge.Application/
│   │   ├── SkillBridge.Infrastructure/
│   │   └── SkillBridge.API/
│   └── tests/
│       └── SkillBridge.UnitTests/
└── ai-service/                 # Python FastAPI microservice (Gemini + Scikit-learn)
    ├── app/
    │   ├── core/config.py
    │   ├── schemas/contracts.py
    │   ├── services/
    │   └── main.py
    └── tests/
        └── test_ai_service.py
```

---

## Local Development Setup

### Prerequisites
- **Node.js** 20+
- **.NET 10 SDK**
- **Microsoft SQL Server** (Docker SQL Server 2022, LocalDB, or SQL Server Express)
- **Python 3.10+**
- **Google Gemini API key** *(optional — deterministic fallbacks work without it)*

### 1. Start SQL Server (Docker Quickstart)

```bash
docker run -d --name skillbridge-mssql \
  -e ACCEPT_EULA=Y \
  -e MSSQL_SA_PASSWORD="YourStrong@Passw0rd" \
  -p 1433:1433 \
  mcr.microsoft.com/mssql/server:2022-latest
```

### 2. Start Python FastAPI AI Service (`/ai-service`)

```bash
cd ai-service
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- **Health check**: `http://localhost:8000/ai/v1/health`
- Set `INTERNAL_SERVICE_KEY` in `ai-service/.env` to match `AiService:InternalKey` in the `.NET` API.

### 3. Configure & Run .NET 10 Backend (`/backend`)

Configure local secrets using either `dotnet user-secrets` or a gitignored `backend/src/SkillBridge.API/appsettings.Development.json` (see `appsettings.Development.json.example`):

```bash
ASPNETCORE_ENVIRONMENT=Development dotnet run \
  --project backend/src/SkillBridge.API \
  --urls "http://localhost:5000"
```

- **Swagger UI**: `http://localhost:5000/swagger`
- **Hangfire Dashboard (Development)**: `http://localhost:5000/hangfire`

#### Google sign-in

Set the Google Web Client ID in ASP.NET Core user-secrets (from the repository root):

```powershell
dotnet user-secrets set "Google:ClientId" "YOUR_GOOGLE_WEB_CLIENT_ID" --project .\backend\src\SkillBridge.API\SkillBridge.API.csproj
dotnet user-secrets list --project .\backend\src\SkillBridge.API\SkillBridge.API.csproj
```

Google Identity Services returns an ID credential to the React app; the API verifies its Google signature, issuer, audience, expiry, nonce, and verified email before issuing SkillBridge JWT and refresh tokens. The client ID is public and is read from the API configuration endpoint. No Google client secret is needed for this credential flow, and neither token is placed in a URL.

In Google Cloud Console, configure the OAuth Web Client's **Authorized JavaScript origins** as `http://localhost:3000`. This implementation does not use a redirect-based OAuth flow, so no **Authorized redirect URI** is required; remove the obsolete `http://localhost:5000/signin-google` redirect URI if it is configured. Keep the JavaScript origin in sync with the Vite development origin.

To test manually, start the API and Vite frontend, open `http://localhost:3000/signup`, and select **Continue with Google**. Employee registrations remain pending manager approval. Manager registrations without a valid matching invitation remain pending administrator approval; a valid invitation for the verified Google email activates the manager account. Sign in from `/login` with an existing active account and its matching role. Pending and rejected accounts cannot receive tokens. The backend unit tests use an isolated in-memory database and do not touch the configured SQL Server database.

### 4. Run React + Vite Frontend (`/`)

```bash
npm install
cp .env.example .env
npm run dev
```

- **Frontend**: `http://localhost:3000` (proxies `/api/*` to `http://localhost:5000`; use `npx vite --port=5173` if port `3000` is in use).

---

## Verification & Testing

```bash
# Backend (.NET 10 unit & end-to-end service tests)
dotnet test backend/SkillBridge.sln

# Frontend (TypeScript check, unit tests, production build)
npm run lint
npm run test:frontend
npm run build

# AI Service (pytest & bytecode check)
cd ai-service && python -m pytest && python -m compileall app
```
