# Full Stack FastAPI Template

[![Test Docker Compose](../../actions/workflows/test-docker-compose.yml/badge.svg)](../../actions/workflows/test-docker-compose.yml)
[![Test Backend](../../actions/workflows/test-backend.yml/badge.svg)](../../actions/workflows/test-backend.yml)

## Submission Map — Where Everything Lives

This fork bundles two separate Ender Turing assignment tasks on top of the
template, plus the AI conversation records the assignment requires. Start
here if you're reviewing the submission.

### Task 1 — Role-Based Access Control

Original assignment: <https://github.com/evios/Fullstack-Dev-Test-Task>.
Adds a three-tier role model (**Admin** / **Manager** / **Member**),
replacing the boolean `is_superuser` flag, enforced in the backend and
reflected in the frontend.

| Area | Where |
|---|---|
| Role model, migrations | `backend/app/models.py` (`UserRole`), `backend/app/alembic/versions/b1ad062423d5_add_user_role.py`, `8465fca293d2_drop_user_is_superuser.py` |
| Access-control dependencies, write-skew guard | `backend/app/api/deps.py` |
| Role-aware routes | `backend/app/api/routes/{users,items,metrics}.py` |
| Backend tests | `backend/tests/api/routes/{test_users,test_items,test_metrics,test_user_access_concurrency}.py` |
| Shared frontend role checks | `frontend/src/lib/access.ts` |
| Users / Metrics / Dashboard pages | `frontend/src/routes/_layout/{admin,metrics,index}.tsx` |
| Admin UI components, sidebar, global 401/403 handling | `frontend/src/components/Admin/*`, `frontend/src/components/Sidebar/AppSidebar.tsx`, `frontend/src/main.tsx` |
| Frontend e2e tests | `frontend/tests/{admin,metrics,login,user-settings}.spec.ts` |
| Manual review script (all 3 roles, from a fresh clone) | [development.md § Review Role-Based Access Locally](./development.md#review-role-based-access-locally) |

### Task 2 — Ghost Blog Deploy (Infrastructure Task)

A one-click script deploying [Ghost](https://ghost.org) to Hetzner Cloud
with **no public SSH access at all** (Tailscale SSH/Funnel tunnels only).

| Area | Where |
|---|---|
| Everything — scripts, cloud-init, env template, architecture notes | [infrastructure/ghost-deploy/](./infrastructure/ghost-deploy) (see that folder's own `README.md`) |

### AI Conversation Records

| What | Where |
|---|---|
| Complete raw transcript for Task 1 (required by the assignment) | [ai-conversations/claude-code-session-eb3e55cc.jsonl](./ai-conversations/claude-code-session-eb3e55cc.jsonl) |
| Human-readable companion rendering of the same session (non-authoritative) | [ai-conversations/conversation-readable.md](./ai-conversations/conversation-readable.md) |
| Notes on the one redaction applied | [ai-conversations/README.md](./ai-conversations/README.md) |

No separate AI-conversation record was produced for Task 2 in this repository.

## Technology Stack and Features

- ⚡ [**FastAPI**](https://fastapi.tiangolo.com) for the Python backend API.
  - 🧰 [SQLModel](https://sqlmodel.tiangolo.com) for the Python SQL database interactions (ORM).
  - 🔍 [Pydantic](https://docs.pydantic.dev), used by FastAPI, for the data validation and settings management.
  - 💾 [PostgreSQL](https://www.postgresql.org) as the SQL database.
- 🚀 [React](https://react.dev) for the frontend.
  - 🧩 Built into the backend application and served by FastAPI on the same domain as the API.
  - 💃 Using TypeScript, hooks, [Vite](https://vitejs.dev), and other parts of a modern frontend stack.
  - 🎨 [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com) for the frontend components.
  - 🤖 An automatically generated frontend client.
  - 🧪 [Playwright](https://playwright.dev) for end-to-end testing.
  - 🦇 Dark mode support.
- ☁️ [FastAPI Cloud](https://fastapicloud.com) for deployment.
- 🐋 [Docker Compose](https://www.docker.com) for local services and self-hosted deployment.
  - 📞 [Traefik](https://traefik.io) as a reverse proxy with automatic HTTPS.
- 🔒 Secure password hashing by default.
- 🔑 JWT (JSON Web Token) authentication.
- 📫 Email-based password recovery.
- ✉️ [React Email](https://react.email) for email templates.
- 📬 [Mailpit](https://mailpit.axllent.org) for local email testing during development.
- ✅ Tests with [Pytest](https://pytest.org).
- 🏭 CI (continuous integration) and CD (continuous deployment) based on GitHub Actions.

### Dashboard Login

![Dashboard login screenshot](img/login.png)

### Dashboard - Admin

![Admin dashboard screenshot](img/dashboard.png)

### Dashboard - Items

![Items dashboard screenshot](img/dashboard-items.png)

### Dashboard - Dark Mode

![Dark mode dashboard screenshot](img/dashboard-dark.png)

### React Email Templates

![Email templates screenshot](img/react-email.png)

### Mailpit - Local Email Testing

![Mailpit screenshot](img/mailpit.png)

### Interactive API Documentation

![API docs](img/docs.png)

## How to Use It

Click the **Use this template** button at the top of this page to create a new repository.

## Backend Development

Backend docs: [backend/README.md](./backend/README.md).

## Frontend Development

Frontend docs: [frontend/README.md](./frontend/README.md).

## Deployment

FastAPI Cloud deployment: [deployment.md](./deployment.md).

Self-hosted deployment with Docker Compose: [deployment-docker-compose.md](./deployment-docker-compose.md).

## Development

General development docs: [development.md](./development.md).

This includes the local FastAPI and Vite workflow, Docker Compose services, `.env` configuration, and more.

## Release Notes

Check the file [release-notes.md](./release-notes.md).

## License

The Full Stack FastAPI Template is licensed under the terms of the MIT license.
