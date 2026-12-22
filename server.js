// Server for PreTrack. Serves the static site from ./public and sends the
// Firebase web config to the browser from environment variables.
require("dotenv").config();

const path = require("path");
const express = require("express");

const app = express();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";
const publicDir = path.join(__dirname, "public");

// Maps Firebase config fields to environment variable names.
const FIREBASE_ENV_KEYS = {
    apiKey: "FIREBASE_API_KEY",
    authDomain: "FIREBASE_AUTH_DOMAIN",
    databaseURL: "FIREBASE_DATABASE_URL",
    projectId: "FIREBASE_PROJECT_ID",
    storageBucket: "FIREBASE_STORAGE_BUCKET",
    messagingSenderId: "FIREBASE_MESSAGING_SENDER_ID",
    appId: "FIREBASE_APP_ID",
    measurementId: "FIREBASE_MEASUREMENT_ID"
};

function buildClientConfig() {
    const firebase = {};

    for (const [field, envName] of Object.entries(FIREBASE_ENV_KEYS)) {
        const value = process.env[envName];
        if (value) {
            firebase[field] = value;
        }
    }

    const recaptchaSiteKey = process.env.RECAPTCHA_SITE_KEY || "";

    return { firebase, recaptchaSiteKey };
}

const RECAPTCHA_VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

app.disable("x-powered-by");

// Basic security headers for every response.
app.use((request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.set("X-Frame-Options", "SAMEORIGIN");
    next();
});

// Checks a reCAPTCHA Enterprise token with Google. The secret key stays on the server.
app.post("/api/verify-captcha", express.json({ limit: "10kb" }), async (request, response) => {
    const secretKey = process.env.RECAPTCHA_SECRET_KEY || "";
    const rawMinScore = Number(process.env.RECAPTCHA_MIN_SCORE);
    const minScore = Number.isFinite(rawMinScore) && rawMinScore >= 0 && rawMinScore <= 1 ? rawMinScore : 0.5;

    // Without a secret key the check is off, so local development still works.
    if (!secretKey) {
        response.json({ ok: true, skipped: true });
        return;
    }

    const token = typeof request.body?.token === "string" ? request.body.token : "";
    const action = typeof request.body?.action === "string" ? request.body.action : "";

    if (!token) {
        response.status(400).json({ ok: false, message: "Security check failed. Please try again." });
        return;
    }

    try {
        const form = new URLSearchParams({ secret: secretKey, response: token });
        const forwarded = String(request.headers["x-forwarded-for"] || "").split(",")[0].trim();
        const remoteIp = forwarded || request.socket.remoteAddress || "";
        if (remoteIp) form.set("remoteip", remoteIp);

        const googleResponse = await fetch(RECAPTCHA_VERIFY_URL, { method: "POST", body: form });
        const result = await googleResponse.json();

        const score = typeof result.score === "number" ? result.score : null;
        const actionOk = !result.action || !action || result.action === action;
        const passed = result.success === true && actionOk && (score === null || score >= minScore);

        if (passed) {
            response.json({ ok: true, score: score });
            return;
        }

        response.status(403).json({ ok: false, score: score, message: "Security check failed. Please try again." });
    } catch (error) {
        console.error("reCAPTCHA check failed:", error.message);
        response.status(502).json({ ok: false, message: "Security check is not available now. Try again." });
    }
});

// Bad JSON or a too-large body on /api routes returns JSON, not an HTML error page.
app.use("/api", (error, request, response, next) => {
    if (response.headersSent) {
        next(error);
        return;
    }
    const status = error.status >= 400 && error.status < 600 ? error.status : 400;
    response.status(status).json({
        ok: false,
        message: status === 413 ? "Request is too large." : "Bad request."
    });
});

// Old root-level Terms URL. Keep old links working.
app.get("/terms.html", (request, response) => {
    response.redirect(301, "/pages/terms.html");
});

// The browser loads this script before js/firebase-config.js.
app.get("/config.js", (request, response) => {
    const body = `window.__APP_CONFIG__ = ${JSON.stringify(buildClientConfig())};\n`;
    response.set("Cache-Control", "no-store");
    response.type("application/javascript").send(body);
});

app.use(express.static(publicDir, {
    extensions: false,
    index: "index.html"
}));

app.use((request, response) => {
    response.status(404).type("text/plain").send("Page not found");
});

app.listen(port, host, () => {
    console.log(`PreTrack is running at http://${host}:${port}`);

    if (!process.env.FIREBASE_API_KEY) {
        console.warn("FIREBASE_API_KEY is not set. Add your Firebase values to .env or to Render.");
    }
});
