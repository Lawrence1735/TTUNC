
# TTUNC

Talent tracking and scholarship workflow platform with:

- Frontend: React + TypeScript + Vite
- Backend: Laravel API + Sanctum

## Build Status

[![CI](https://github.com/Lawrence1735/TTUNC/actions/workflows/ci.yml/badge.svg)](https://github.com/Lawrence1735/TTUNC/actions/workflows/ci.yml)
[![Weekly Security](https://github.com/Lawrence1735/TTUNC/actions/workflows/security-weekly.yml/badge.svg)](https://github.com/Lawrence1735/TTUNC/actions/workflows/security-weekly.yml)

## Local Setup

### Frontend

1. Copy the example environment file:
   `Copy-Item .env.example .env.local`
2. Set `VITE_API_URL` and `VITE_BACKEND_URL` to the backend base URL in `.env.local`.
   These `VITE_` values are public; do not put credentials or secrets in them.
3. Install dependencies:
   `npm ci`
4. Start dev server:
   `npm run dev`
5. Build for production:
   `npm run build`

### Backend

1. Move to backend folder:
   `cd backend`
2. Install dependencies:
   `composer install`
3. Copy env and generate app key:
   `Copy-Item .env.example .env`
   `php artisan key:generate`
4. Apply database migrations:
   `php artisan migrate`
5. Start backend server:
   `php artisan serve`

### Private document storage

Document, event, excuse, and renewal uploads are stored outside the public web directory and served only through authenticated API requests. Before enabling the updated application on an installation that already has uploads, run the migration command from `backend/` during deployment:

`php artisan private-files:secure`

The command copies document, event-attachment, engagement-excuse, and legacy renewal files from the public disk to private storage, verifies each copied file, and only then removes the public copy. It reports an error and exits unsuccessfully if a file cannot be verified or an existing private copy conflicts; resolve those errors before considering the migration complete. New uploads do not require this command.

## VPS production checklist

- Set `APP_ENV=production`, `APP_DEBUG=false`, a generated `APP_KEY`, the public `APP_URL`, and `FRONTEND_URL` in the server-side backend environment. Configure production database and mail credentials there; do not commit them.
- Set `VITE_API_URL` and `VITE_BACKEND_URL` to the HTTPS backend origin when building the frontend. Vite embeds these values in browser assets, so they must not contain secrets.
- Point the web server document root at `backend/public` only. Keep `backend/storage/app/private` outside the served tree, persistent, and included in protected backups.
- During deployment, apply database migrations and run `php artisan private-files:secure` before users resume document downloads.
- Use HTTPS for both frontend and backend origins and configure the backend CORS origin to the exact frontend origin.

## Quality and Security Gates

### Frontend

- Security audit: `npm run audit:frontend`
- Type check: `npm run typecheck`
- Unit tests: `npm run test:frontend`
- Production build: `npm run build`

### Backend

- Security audit: `composer run-script audit:deps`
- Tests: `php artisan test`

## CI Automation

- Pull requests and pushes run frontend audit/type-check/tests/build and backend audit/tests.
- Weekly scheduled workflow runs security audits for frontend and backend.

## Dependency Automation

Dependabot is configured for weekly updates on:

- npm dependencies at repository root
- composer dependencies in backend
- GitHub Actions workflows

## Repository Governance

- Code ownership is defined in [.github/CODEOWNERS](.github/CODEOWNERS)
- Branch protection baseline is documented in [.github/BRANCH_PROTECTION.md](.github/BRANCH_PROTECTION.md)
- Contributor workflow is documented in [CONTRIBUTING.md](CONTRIBUTING.md)
  