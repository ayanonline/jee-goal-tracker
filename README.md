# PreTrack

A responsive study goal tracker for exam aspirants. Students sign in, plan daily goals, track completion, run a focus timer, review history, and visualize subject progress with Firebase-backed sync handled entirely on the Node server.

## Security Architecture (Zero Browser Keys)

PreTrack runs as a **Node/Express Web Service**.

- **No `config.js` and no Firebase SDK in the browser.**
- **No third-party email service or email API key needed** (Contact uses `mailto:pretrack001@gmail.com`).
- Authentication uses **HttpOnly, SameSite=Lax, Secure** Firebase session cookies minted on the server with `firebase-admin`.
- All Firestore reads and writes go through `/api/*` endpoints with ownership checks, strict input validation, CSRF origin/header verification, and rate limiting.
- `firestore.rules` blocks **all** direct browser access (`allow read, write: if false;`).
- Dashboard and reset pages (`/login.html`, `/reset-password.html`) enforce a strict `Content-Security-Policy` with no `'unsafe-inline'` scripts.
- Public informational pages may show Google AdSense ads; sign-in, password reset, and the dashboard remain ad-free.

## Project Structure

```text
.
├── server.js                 # Express entrypoint
├── server/
│   ├── config.js             # Env config & origin allowlist
│   ├── firebase.js           # Firebase Admin SDK + server-side Auth REST helper
│   ├── security.js           # Cookies, HMAC state, CSRF, rate limiter, CSP headers
│   ├── validators.js         # Schema validation, normalization, mission/badge logic
│   └── routes/
│       ├── auth.js           # /api/auth/* (email, signup, reset, change pw, Google OAuth)
│       └── data.js           # /api/goals, /api/workspace, /api/profile, /api/days, /api/focus, /api/missions
├── render.yaml               # Render Node Web Service blueprint
├── firestore.rules           # Blocks all direct client Firestore access
├── .env.example              # Environment variable names (no values)
└── public/                   # Static HTML, CSS, images, and browser JS (zero secrets)
```

## Required Environment Variables

Copy `.env.example` to `.env` locally (and add the same variables in Render > Environment):

- `SESSION_SECRET` — random 32+ character secret
- `FIREBASE_API_KEY` — used server-side only for Firebase Auth REST calls
- `FIREBASE_PROJECT_ID` — your Firebase project ID
- `FIREBASE_SERVICE_ACCOUNT_JSON` — JSON (or base64 JSON) from Firebase Console > Project settings > Service accounts > Generate new private key
- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` — optional for email login; required for **Continue with Google**

Add these Google OAuth **Authorized redirect URIs** in Google Cloud Console:
- `https://pretrack.xyz/api/auth/google/callback`
- `https://pretrack.onrender.com/api/auth/google/callback`
- `http://localhost:3000/api/auth/google/callback`

## Local Development

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Deploy to Render (Node Web Service)

1. Push the project to GitHub (never commit `.env`, `dist/`, or service account JSON files).
2. Create or switch to a **Web Service** on Render using `render.yaml` (Build Command: `npm ci`, Start Command: `npm start`).
3. Set the environment variables above in Render > Environment.
4. Republish `firestore.rules` in Firebase Console > Firestore Database > Rules to block all direct client access.
