# IssuePilot — Real-Time Incident Management & Response Platform

IssuePilot is a full-stack incident management application for teams to report, assign, track and resolve operational incidents. It includes role-based access control, live updates with Socket.IO, an incident activity timeline, comments, notifications and optional automated escalation jobs with Redis + BullMQ.

> **Project status:** deployable full-stack MVP / portfolio project. The source is prepared for GitHub and common hosting providers. You must connect your own MongoDB and (for automated escalation) Redis services, configure environment variables, and complete the verification checklist below before presenting it as production-ready. No live deployment or production load test is included.

## Features

- Email/password registration and login with bcrypt password hashing and JWT authentication
- Roles: `admin`, `lead`, `engineer`, `reporter`
- Incident creation with priority, category, team and response deadline
- Incident assignment with role checks
- Incident status tracking: open, in progress, blocked and resolved
- Real-time workspace refresh and notifications over Socket.IO
- Incident comments and activity history
- Priority-based escalation deadlines
- Background escalation jobs using BullMQ + Redis
- Dashboard, incident filters, team directory and notifications
- Responsive React interface

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Lucide |
| Backend | Node.js 20+, Express |
| Database | MongoDB + Mongoose |
| Authentication | JWT + bcryptjs |
| Real-time | Socket.IO |
| Background jobs | BullMQ + Redis |
| Local services | Docker Compose |

## Run locally (Windows / VS Code)

### 1. Install prerequisites

Install:
- Node.js 20 LTS or newer
- Git
- Docker Desktop (recommended for local MongoDB and Redis), or install/run MongoDB and Redis separately

Check Node and npm in Command Prompt / VS Code terminal:

```bash
node -v
npm -v
```

### 2. Extract and open the project

Extract the ZIP. In VS Code, choose **File → Open Folder** and select the `IssuePilot` folder (the one containing this README and `package.json`).

### 3. Start MongoDB and Redis

If Docker Desktop is installed and running, open a terminal at the project root and run:

```bash
docker compose up -d
```

This starts MongoDB on port `27017` and Redis on port `6379`.

### 4. Create environment files

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`.

**server/.env** (local example):

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/issuepilot
JWT_SECRET=replace-with-a-long-random-secret-at-least-32-characters
CLIENT_URL=http://localhost:5173
REDIS_URL=redis://127.0.0.1:6379
```

Generate a strong secret instead of using the example value. PowerShell example:

```powershell
 node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**client/.env** (local example):

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

Never commit `.env` files. `.gitignore` excludes them; only `.env.example` files belong in GitHub.

### 5. Install dependencies

From the project root:

```bash
npm install
npm run install:all
```

### 6. Start the application

From the project root:

```bash
npm run dev
```

Open <http://localhost:5173>. The backend health endpoint is <http://localhost:5000/api/health>.

You can build the frontend with:

```bash
npm run build
```

## First admin account

For security, public registration always creates a `reporter` account. Register through the app, then promote your own account using MongoDB Shell (`mongosh`):

```javascript
use issuepilot
db.users.updateOne(
  { email: "your-email@example.com" },
  { $set: { role: "admin" } }
)
```

Sign out and sign back in to refresh the role in your JWT session. Only admins can change user roles through the API. Do not enable public role selection during registration.

## Escalation rules

| Priority | Response deadline |
|---|---:|
| Critical | 5 minutes |
| High | 15 minutes |
| Medium | 60 minutes |
| Low | 4 hours |

When Redis is configured and reachable, BullMQ schedules a delayed job. If the incident is still unresolved at its deadline, it is marked escalated and active admins/leads receive notifications. Without Redis, the core incident workflow still runs, but automatic background escalation is disabled.

## Deploy online

The recommended beginner-friendly setup is **MongoDB Atlas + Render (backend) + Vercel (frontend)**. Use a managed Redis provider such as Upstash if you want automatic escalation in the hosted app.

### A. Create a MongoDB Atlas database

1. Create a free MongoDB Atlas project and cluster.
2. Create a database user with a strong password.
3. In Network Access, allow the hosting provider to connect. For a quick portfolio deployment you may temporarily allow `0.0.0.0/0`, but use a least-privilege/network-restricted setup where possible.
4. Copy the Node.js connection string and replace the password placeholder. Use a database name such as `issuepilot`.

### B. Deploy the backend to Render

A `render.yaml` Blueprint is included in the repository.

1. Push this project to a GitHub repository (instructions below).
2. Sign in to Render and choose **New → Blueprint**.
3. Connect your GitHub repository and select the repository containing `render.yaml`.
4. Render detects the Blueprint and creates the `issuepilot-api` web service. Confirm the service settings.
5. In the Render service's Environment settings, set:
   - `MONGO_URI` = your MongoDB Atlas connection string
   - `CLIENT_URL` = your future Vercel frontend URL (for example `https://issuepilot-yourname.vercel.app`)
   - `REDIS_URL` = your managed Redis URL (optional, but required for automatic escalation)
   - `JWT_SECRET` = a unique random secret of at least 32 characters (Render can generate it from the Blueprint)
6. Deploy. Confirm `https://YOUR-API.onrender.com/api/health` returns JSON with `"status":"ok"`.

If you do not use Render Blueprint, create a **Web Service** manually with:
- Root Directory: `server`
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Environment variables listed above

### C. Deploy the frontend to Vercel

1. In Vercel, choose **Add New → Project** and import the same GitHub repository.
2. Set **Root Directory** to `client`.
3. Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
4. Add these environment variables (replace the API hostname with your actual Render service URL):
   - `VITE_API_URL` = `https://YOUR-API.onrender.com/api`
   - `VITE_SOCKET_URL` = `https://YOUR-API.onrender.com`
5. Deploy. The included `client/vercel.json` supports client-side route fallback.
6. Copy your deployed Vercel URL and set it as `CLIENT_URL` in Render. If you have more than one frontend origin, separate origins with commas. Redeploy the backend after changing it.

**Important:** Vite environment variables are embedded at build time. If you change `VITE_API_URL` or `VITE_SOCKET_URL`, trigger a new Vercel deployment.

### D. Enable automatic escalation (optional)

Create a managed Redis database (for example, Upstash Redis) and set `REDIS_URL` in Render to the provider's Redis connection URL. Ensure the URL is compatible with `ioredis` and that TLS settings are included if required by the provider. Redeploy the backend and inspect its logs for `BullMQ escalation worker ready`.

### E. Verify the deployed app

- [ ] Frontend loads over HTTPS.
- [ ] Backend `/api/health` returns `status: ok`.
- [ ] A new user can register and sign in.
- [ ] Promote your account to admin using a one-time database operation.
- [ ] Admin can assign a user role.
- [ ] Reporter can create an incident.
- [ ] Lead/admin can assign an incident to an active engineer.
- [ ] Assigned engineer can update incident status.
- [ ] A second browser session sees live incident changes.
- [ ] Comments and notifications work.
- [ ] If Redis is configured, verify escalation using a test incident and a short test deadline in a non-production environment.

Free hosting tiers may sleep when idle and can have cold starts or resource limits. Check the current provider limits before relying on this for real operational incidents.

## Upload to GitHub

1. Create a **new empty repository** on GitHub. Do not add a README or license there because this project already contains files.
2. Extract the ZIP and open the `IssuePilot` project root in VS Code.
3. Open **Terminal → New Terminal** and run:

```bash
git init
git add .
git status
git commit -m "Initial commit: IssuePilot incident management platform"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Replace `YOUR-USERNAME` and `YOUR-REPOSITORY` with your GitHub username and repository name. If Git asks you to sign in, complete the browser authentication flow.

Before committing, inspect `git status` and confirm that no `.env` file, password, database credential or private key is staged.

## API overview

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| GET | `/api/health` | Health check | Public |
| POST | `/api/auth/register` | Create account | Public |
| POST | `/api/auth/login` | Sign in | Public |
| GET | `/api/auth/me` | Current user | Authenticated |
| GET | `/api/incidents` | List/filter incidents | Authenticated |
| POST | `/api/incidents` | Create incident | Authenticated |
| GET | `/api/incidents/:id` | Incident, comments and timeline | Authenticated |
| PATCH | `/api/incidents/:id` | Update status/assignment/priority | Role-checked |
| POST | `/api/incidents/:id/comments` | Add comment | Authenticated |
| DELETE | `/api/incidents/:id` | Delete incident | Admin |
| GET | `/api/users` | Team directory | Authenticated |
| PATCH | `/api/users/:id/role` | Change user role | Admin |
| GET | `/api/notifications` | List own notifications | Authenticated |
| PATCH | `/api/notifications/:id/read` | Mark notification read | Owner |

Protected HTTP routes require `Authorization: Bearer <token>`. Socket.IO authenticates with `auth: { token }`.

## Repository structure

```text
IssuePilot/
├── .github/workflows/validate.yml
├── client/                 # React + Vite frontend
│   ├── src/App.jsx         # Application screens and interactions
│   ├── src/api.js          # Axios client and JWT header
│   ├── src/styles.css      # Responsive UI styles
│   ├── .env.example
│   └── vercel.json         # SPA route fallback
├── server/                 # Express API
│   ├── src/config/         # MongoDB connection
│   ├── src/middleware/     # JWT auth and role checks
│   ├── src/models/         # Mongoose schemas
│   ├── src/routes/         # API endpoints
│   ├── src/services/       # BullMQ escalation jobs
│   └── .env.example
├── docker-compose.yml      # Local MongoDB and Redis
├── render.yaml             # Render backend Blueprint
├── package.json
└── README.md
```

## Known limitations and production hardening

This is a portfolio-grade MVP, not a certified or load-tested incident response service. Before production/business-critical use, add automated unit/integration tests, schema validation for every request, pagination, durable audit logging, password reset/email verification, account lockout and recovery flows, stronger concurrency controls, structured logs/monitoring, database backups, Redis job retry/dead-letter policies, and security review. Test the exact deployed configuration and provider limits yourself.

## License

No license has been assigned. Add a license file if you want to permit reuse or redistribution under specific terms.
