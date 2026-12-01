# Full Stack FastAPI Template

## Role-Based Access Control

Users have one of three roles, stored in `user.role`:

| Role | Can do |
| --- | --- |
| **Admin** | Manage users and their access (create, edit, change role, deactivate, delete), view metrics, manage all items |
| **Manager** | View users and metrics; cannot change any user or access |
| **Member** | View and update their own profile, manage their own items |

- The role to permission map lives in one place: `ROLE_PERMISSIONS` in `backend/app/models.py`. Routes check permissions with `require_permission(...)` from `backend/app/api/deps.py`.
- `GET /api/v1/users/me` returns the user's `role` and resolved `permissions`; the frontend uses `permissions` to show menus and to guard `/admin` and `/metrics` on direct navigation.
- The current user is loaded from the database on every request, so a role change or deactivation applies to existing sessions on their next request. Deactivated or deleted users get `401` and are logged out; a missing permission returns `403` and keeps the session.
- Admins cannot change their own role, deactivate themselves, or delete themselves, so at least one active admin always remains.
- Signup and `PATCH /users/me` cannot set a role; new users are Members.

### Migration

`b7c1e4a2d9f3` replaces `is_superuser` with `role` in one transaction: existing superusers become Admins and everyone else becomes a Member, so nobody gains or loses access. Downgrade maps Admins back to superusers and Managers to regular users.

### Trying all three roles locally

Run the app as described in [development.md](./development.md) (`bash scripts/prestart.sh` from `backend` applies the migration). Log in as the first superuser (`FIRST_SUPERUSER` in `.env`), which is an Admin, open **Admin**, and use **Add User** to create a Manager and a Member. Log in as each to compare the menus, the **Metrics** page, and direct navigation to `/admin` and `/metrics`.

Setup and test commands are unchanged (`uv run bash scripts/tests-start.sh` from `backend`).

[![Test Docker Compose](../../actions/workflows/test-docker-compose.yml/badge.svg)](../../actions/workflows/test-docker-compose.yml)
[![Test Backend](../../actions/workflows/test-backend.yml/badge.svg)](../../actions/workflows/test-backend.yml)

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
