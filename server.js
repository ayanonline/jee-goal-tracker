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

    return { firebase };
}

app.disable("x-powered-by");

// Basic security headers for every response.
app.use((request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.set("X-Frame-Options", "SAMEORIGIN");
    next();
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
