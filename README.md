# SkillBridge AI – Smart Skill-Gap and Training Planner

SkillBridge AI is a full-stack workforce skill-gap analysis, assessment, personalized learning roadmap, and talent pipeline platform built with strict separation across three tiers:

1. **Frontend (`/`)**: React 19 + TypeScript + Vite + Material UI (MUI) + Recharts + Axios + React Router
2. **Backend (`/backend`)**: .NET 10 ASP.NET Core Web API (Clean Architecture: `Domain`, `Application`, `Infrastructure`, `API`, `UnitTests`) + Entity Framework Core + Microsoft SQL Server + ASP.NET Core Identity + JWT + Refresh Token Rotation + Hangfire + Swagger + Serilog + QuestPDF
3. **AI Service (`/ai-service`)**: Python + FastAPI + Google Gemini (`google-genai` SDK) + Scikit-learn (`StandardScaler` + `KMeans` when assessed sample size `>= 15`, falling back transparently to `ExplainableRuleBased` analysis for smaller cohorts)

---

## Folder Structure

```text
├── src/                        # React 19 + TypeScript + MUI frontend (23 Figma screens + Admin Approvals)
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
    │   │   ├── gemini_client.py
    │   │   └── skill_clustering.py
    │   └── main.py
    ├── requirements.txt
    ├── requirements-dev.txt
    ├── .env.example
    └── tests/
        └── test_ai_service.py
```

---

## Local Development Setup

### Prerequisites
- **Node.js** 20+
- **.NET 10 SDK**
- **Microsoft SQL Server** (LocalDB, SQL Server Express, or Docker SQL Server)
- **Python 3.10+**
- **Google Gemini API key** (optional for deterministic skill/resource fallbacks)

---

### 1. Start Python FastAPI AI Service (`/ai-service`)

```bash
cd ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
```

Set `GEMINI_API_KEY` in `ai-service/.env` to enable Gemini features. `GEMINI_TIMEOUT_MS` and `GEMINI_RETRY_ATTEMPTS` configure bounded requests and retries. Set `INTERNAL_SERVICE_KEY` to a long random value and configure the same value as `AiService:InternalKey` in the .NET API. Keep `.env` local; never commit API keys or internal service credentials.

Start FastAPI on port `8000`:
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Verify health at `http://localhost:8000/ai/v1/health`.

---

### 2. Configure & Run .NET 10 Backend (`/backend`)

Configure secrets using .NET user-secrets (from the repository root):
```bash
dotnet user-secrets init --project backend/src/SkillBridge.API
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<your SQL Server connection string>" --project backend/src/SkillBridge.API
dotnet user-secrets set "Jwt:SecretKey" "<a unique random secret of at least 32 characters>" --project backend/src/SkillBridge.API
dotnet user-secrets set "AiService:InternalKey" "<same random value as INTERNAL_SERVICE_KEY>" --project backend/src/SkillBridge.API
dotnet user-secrets set "Seed:AdminPassword" "<strong local-only password>" --project backend/src/SkillBridge.API
```

The initial EF Core SQL Server migration is already included. Apply it with:
```bash
cd backend
dotnet tool install --global dotnet-ef
dotnet ef database update \
  --project src/SkillBridge.Infrastructure \
  --startup-project src/SkillBridge.API
```

Run tests and start the `.NET 10` API on port `5000`:
```bash
dotnet test
dotnet run --project src/SkillBridge.API --urls "http://localhost:5000"
```

- **Swagger UI**: `http://localhost:5000/swagger`
- **Hangfire Dashboard (Development)**: `http://localhost:5000/hangfire`

---

### 3. Run React + Vite Frontend (`/`)

```bash
npm install
cp .env.example .env
npm run dev
```

Vite runs on `http://localhost:3000` and proxies `/api/*` requests to `http://localhost:5000`. Set `VITE_API_BASE_URL` in the root `.env` only when using a non-proxied API URL.

---

## Authentication & Role Workflows

1. **Development accounts** are seeded by `DbInitializer` when configured. Set seed passwords using .NET user-secrets; do not store passwords in source control.
2. **Employees** register via `/signup` -> `Employee` tab and wait for manager approval before signing in. Once active, they can take assessments, view skill gaps, generate learning plans, track progress, and use the AI Assistant.
3. **Managers** register via `/signup` -> `Manager` tab:
   - With a cryptographic single-use invitation code issued by an Admin: activated immediately (`Active`).
   - Without an invitation code: created as `PendingApproval` until an Admin approves the request.
4. **Administrators** sign in at `/login?role=manager` (configured via `Seed:AdminPassword`) and manage invitations and pending approvals at `/admin/approvals`.

## Configuration and verification

- Root `.env.example` documents the optional `VITE_API_BASE_URL`; `ai-service/.env.example` documents AI service settings. Copy these templates locally and never commit `.env` files.
- The AI service's skill clustering uses explainable rule-based grouping when the sample is too small. Resource recommendations can rank the database catalog deterministically without Gemini. Gemini-backed plan generation and chat require a valid API key; they are not represented as live when that key is absent.
- Manager reports use inclusive `From` and `To` dates to filter skill assessments, completed assessments, or completed learning modules. Scheduled report jobs archive generated reports in the application. Email delivery is not configured.
- Frontend checks: `npm run lint` and `npm run build`.
- Backend tests/build: `dotnet test backend/SkillBridge.sln` and `dotnet build backend/src/SkillBridge.API/SkillBridge.API.csproj`.
- AI service: install `ai-service/requirements-dev.txt`, run `python -m pytest` and `python -m compileall app` from `ai-service`, and start with the `uvicorn` command above.
