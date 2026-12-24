# Frontend setup

## Requirements

- Node.js 20.9 or later. The audited development environment has Node 24.
- npm. The repository had no frontend package manager before this slice; npm is selected.
- A running Django API, or a local test API, reachable by the Next.js server.

The installed application uses Next.js 16.5.3 and React 19.3.1. All frontend source and configuration are under `client/`.

## Start the app

```sh
cd client
npm install
cp .env.example .env.local
npm run dev
```

The app listens at `http://localhost:3000` unless that port is in use. Set `KESTREL_API_URL` in `client/.env.local` to the Django API origin. The variable is read by server-side route handlers and must not use the `NEXT_PUBLIC_` prefix. Do not put secrets in this variable or commit `.env.local`.

## Available checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The route handlers use these backend routes:

- `POST /api/auth/signup`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-otp`
- `POST /api/auth/login`
- `GET /api/auth/me`

Authenticated workspace pages also use the same-origin `/api/session/organization` and allowlisted `/api/kestrel/[...path]` proxy handlers. No refresh, logout/revoke, password-reset, notification, or usage-analytics route exists yet. Local sign-out clears the frontend session cookies; backend access tokens expire after 30 minutes.
