# PreTrack

PreTrack is a study planner for exam students. It helps you plan daily goals, track study time, revise topics, and see your progress by subject.

Live site: [pretrack.xyz](https://pretrack.xyz)

## Features

- Daily study goals with subject, topic, target, hours, and date
- Add many goals at once by pasting formatted text
- Focus timer with XP and coins
- 100 Questions Challenge
- Revision tracker with spaced review steps
- Study notes per subject
- Progress history, subject charts, and daily activity
- Email/password login, Google login, and password reset
- Installable as a web app (PWA)

## How it works

PreTrack is a small Node.js and Express app. The browser never talks to Firebase directly. All login and data requests go to the server, which uses the Firebase Admin SDK.

- Login uses an HttpOnly session cookie.
- All Firestore access is on the server, with input checks, origin checks, and rate limits.
- Firestore rules block all direct browser access.
- The browser code has no Firebase keys or secrets.
- The contact page uses a `mailto:` link. No email service is needed.

## Tech stack

- Node.js, Express
- Firebase Authentication and Firestore (server-side only)
- Plain HTML, CSS, and JavaScript
- Service worker for offline static files

## Project structure

```text
.
├── server.js              # App entry point
├── server/
│   ├── config.js          # Environment config and allowed origins
│   ├── firebase.js        # Firebase Admin setup and auth helper
│   ├── security.js        # Cookies, CSRF checks, rate limits, CSP headers
│   ├── validators.js      # Input checks and helpers
│   └── routes/
│       ├── auth.js        # Login, signup, reset, Google OAuth
│       └── data.js        # Goals, focus, days, notes, missions, profile
├── public/                # Static pages, CSS, JS, images
├── scripts/
│   └── build-static.js    # Syntax check script
├── firestore.rules        # Blocks all direct client access
├── render.yaml            # Render web service config
├── .env.example
└── package.json
```

## Run locally

You need Node.js 18 or newer.

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000).

For auto-restart while editing, run `npm run dev`.

`npm run build` checks the JavaScript syntax. It does not create a build folder. The app runs directly from source.

## Environment variables

Copy `.env.example` to `.env` and fill in the values. Never commit `.env`.

| Variable | What it is |
| --- | --- |
| `PORT` | Local server port. Default is `3000`. Render sets this itself. |
| `NODE_ENV` | Use `development` locally and `production` on Render. |
| `APP_ORIGIN` | Public site URL, for example `https://pretrack.xyz`. |
| `ALLOWED_ORIGINS` | Comma-separated list of allowed origins. |
| `SESSION_SECRET` | Random string of 32 or more characters. |
| `FIREBASE_API_KEY` | Firebase Web API key, used on the server only. |
| `FIREBASE_PROJECT_ID` | Firebase project ID. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Service account JSON, or base64 JSON, from Firebase Console. |
| `GOOGLE_OAUTH_CLIENT_ID` | Google OAuth client ID. Needed for Google login. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Google OAuth client secret. Needed for Google login. |

You can use `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` instead of `FIREBASE_SERVICE_ACCOUNT_JSON`.

### Google login setup

In Google Cloud Console, open your OAuth 2.0 Web Client and add these Authorized redirect URIs:

- `https://pretrack.xyz/api/auth/google/callback`
- `http://localhost:3000/api/auth/google/callback`

### Local login note

If your `.env` has production values, Google login will send you to `https://pretrack.xyz`. For local login tests, use:

```env
NODE_ENV=development
APP_ORIGIN=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

## Deploy on Render

1. Push this project to GitHub. Do not upload `.env`, `node_modules/`, or service account JSON files.
2. In Render, create a Web Service and connect the repository. `render.yaml` sets the build and start commands.
3. Add the environment variables in Render under Environment. Use `NODE_ENV=production`, `APP_ORIGIN=https://pretrack.xyz`, and `ALLOWED_ORIGINS=https://pretrack.xyz`.
4. In Firebase Console, open Firestore Database > Rules and publish `firestore.rules`.
5. In Google Cloud Console, add the production callback URL to your OAuth client.
6. Point your domain `pretrack.xyz` to the Render service.

## API overview

All routes are under `/api` and return JSON. Write requests need the `X-Requested-With: PreTrack` header.

- `/api/auth/*` — session, signup, login, logout, password reset, Google login
- `/api/goals` — list, create, update, and delete goals; `POST /api/goals/bulk` adds up to 100 goals
- `/api/workspace`, `/api/profile`, `/api/days/:date`, `/api/focus/complete`, `/api/missions/claim`, `/api/weekly-missions/claim` — study data

## Bulk goal text format

In the dashboard, open Study Plan > Plan > Add goals from text. Paste one goal per line:

```text
Physics | Kinematics | Solve 20 questions from NCERT | 1.5 | 2026-12-30
```

The fields are Subject, Topic, Target, Hours, and Date. Do not paste a header line.

- Hours are optional (default `1`).
- Date is optional (default today, `YYYY-MM-DD`).
- Lines that start with `#` are ignored.
- If any line is wrong, nothing is added, and the error shows the line number.

## License

Private project. All rights reserved.
