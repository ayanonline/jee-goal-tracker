# PreTrack

A responsive study goal tracker for exam aspirants. Students can sign in, plan daily goals, track completion, review history, and visualize subject priority with Firebase-backed sync.

## Features

- Secure email and password authentication with Firebase Auth
- Google sign-in
- Optional reCAPTCHA v3 bot check on sign in, sign up, and password reset
- Cloud-synced study goals with Firestore
- Daily goal tracking with any subject name, topic, target, and planned time
- Plan goals for today or for another date
- Search, subject filter, and status filter for today's goals
- Study streak counter and daily summary cards
- Focus timer (25 minute focus, 5 and 15 minute breaks) with daily focus totals
- Subject priority chart powered by Chart.js
- Weekly activity chart for the last seven days
- History view with date picker and recent day cards
- Export all goals as a CSV file
- One combined app inside `/login.html` with five sections: Dashboard, History, Reports, Rewards, and Settings. PreTrack goals and the 100 Questions Challenge share one login, one header, one account menu, one Firestore database, and one user profile
- Combined Dashboard: PreTrack goals, stats, focus timer, and the 100 Questions daily target, missions, question tracker, Pomodoro, exam countdown, and heatmap
- Combined History: PreTrack goal history by date and 100 Questions daily history in one place. Past question history can be edited per subject (Physics, Chemistry, Mathematics)
- Combined Reports: PreTrack subject priority, weekly activity, and study trend charts with weekly question reports and past weeks
- Combined Settings: PreTrack account (name, password, export, sign out) and Challenge settings (target, timer lengths, exam countdown, reward, consequence)
- Daily question target by subject, XP, coins, levels, daily missions, badges, Pomodoro timer, exam countdown, calendar heatmap, weekly reports, and 3 to 30 day challenges
- Landing page, about page, contact form, privacy policy, and terms
- Responsive dark interface for desktop and mobile

## Project Structure

```text
.
├── server.js                 # Node/Express server for Render
├── package.json              # npm scripts and dependencies
├── render.yaml               # Render Blueprint
├── .env.example              # Environment variable names (no values)
├── firestore.rules           # Firestore access rules
└── public/                   # Static files served by the server
    ├── index.html            # Landing page
    ├── login.html            # Sign in, sign up, and combined dashboard app
    ├── challenge.html        # Old link; redirects to /login.html#challenge
    ├── reset-password.html   # Firebase password reset page
    ├── service-worker.js     # Offline cache for the PWA
    ├── pages/
    │   ├── about.html
    │   ├── contactus.html
    │   ├── privacy.html
    │   └── terms.html
    ├── css/
    │   ├── landing.css       # Landing, privacy, and terms styling
    │   ├── app.css           # Login, dashboard, and shared header styling
    │   ├── challenge.css     # 100 Questions Challenge view styling
    │   └── contact.css       # Contact page styling
    ├── js/
    │   ├── firebase-config.js  # Starts Firebase from /config.js
    │   ├── auth.js             # Sign in, sign up, password reset email
    │   ├── reset-password.js   # New password form
    │   ├── app.js              # Dashboard logic and view switch
    │   ├── challenge.js        # 100 Questions Challenge view logic
    │   ├── chart.js            # Chart.js wrapper
    │   ├── landing.js          # Landing page effects
    │   ├── account-menu.js     # Dropdown menu for static pages
    │   ├── contact.js          # Contact form (EmailJS)
    │   └── sw-register.js      # Registers the service worker
    ├── images/               # Logo, background, and profile assets
    └── favicon/              # PWA and browser icon assets
```

## How the Firebase Config Works

The server reads the Firebase values from environment variables and serves them at `/config.js`. The browser loads `/config.js`, then `public/js/firebase-config.js` starts Firebase.

No keys are in the code or in GitHub. Local values go in `.env`. Production values go in the Render dashboard.

> Note: a Firebase web API key is sent to every browser that uses the app. `.env` keeps it out of GitHub, but it is not a secret in the browser. Real protection comes from `firestore.rules` and Firebase App Check. Deploy the rules from `firestore.rules` in the Firebase Console.

## 100 Questions Challenge Data

The challenge uses the same sign-in, header, Firebase config (`/config.js`), and Firestore database as PreTrack. Open it from the Dashboard tab. The old `/challenge.html` link redirects to `/login.html#challenge`. It adds these Firestore paths:

```text
users/{uid}                  challenge profile: target, reward, consequence, xp, coins, badges,
                             missions, challenge, pomodoro, examName, examDate, displayName, notifRead
users/{uid}/days/{date}      daily log: total, subjects {Physics, Chemistry, Mathematics}, completed, pomodoros
```

Goals stay in the separate `goals` collection. `firestore.rules` allows only the signed-in owner to read or write `goals`, `users/{uid}`, and `users/{uid}/days/{date}`. Republish `firestore.rules` after you copy it.

The old 100 Questions Challenge app used a different Firebase project. Data in that old project does not move automatically. Add your new numbers in the new view if you want them there.

## Environment Variables

Copy `.env.example` to `.env` and fill in the values from Firebase Console > Project settings > General > Your apps > Web app:

```text
FIREBASE_API_KEY
FIREBASE_AUTH_DOMAIN
FIREBASE_DATABASE_URL
FIREBASE_PROJECT_ID
FIREBASE_STORAGE_BUCKET
FIREBASE_MESSAGING_SENDER_ID
FIREBASE_APP_ID
FIREBASE_MEASUREMENT_ID
RECAPTCHA_SITE_KEY      (optional, see below)
RECAPTCHA_SECRET_KEY    (optional, see below)
```

## reCAPTCHA (Optional)

PreTrack can check sign in, sign up, and password reset with Google reCAPTCHA. The browser loads the reCAPTCHA Enterprise script (`enterprise.js`) and calls `grecaptcha.enterprise.execute`. The server checks each token with Google at `POST /api/verify-captcha`.

1. In the Google Cloud console, open **Fraud Defense > Keys** and select your website key.
2. Copy the **Key ID** (the site key) to `RECAPTCHA_SITE_KEY`.
3. On the same key, get the **legacy secret key**: open the **Integration** tab, click **Use legacy key** (or **Integrate with a third-party service or plugin**), and copy the secret key. Or click **Edit key** and click **Reveal** next to **Secret key**. Put it in `RECAPTCHA_SECRET_KEY`.
4. Add `pretrack.onrender.com` and `localhost` to the key's **Domain list**.
5. Add both values to Render > Environment, then redeploy.

The server sends only the site key to the browser in `/config.js`. The secret key stays on the server and never goes to the browser. If the keys are empty, the check is off and the forms work as before.

## Local Development

```bash
npm install
npm start
```

Then open `http://localhost:3000`.

For auto-restart on file changes, run `npm run dev`.

## Deploy to Render (from GitHub)

1. Push this project to a GitHub repository. `.env` is in `.gitignore` and is not pushed.
2. In Render, choose **New > Blueprint** and select the repository. Render reads `render.yaml`. Or choose **New > Web Service** and set:
   - Build Command: `npm ci`
   - Start Command: `npm start`
3. Add the `FIREBASE_*` variables from `.env` in the Render **Environment** tab.
4. After the first deploy, add your Render URL (`https://your-app.onrender.com`) to Firebase Console > Authentication > Settings > Authorized domains.
5. Add `https://your-app.onrender.com/__/auth/handler` to the Google OAuth redirect URLs if Google sign-in fails.
