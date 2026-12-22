// Builds the static site into ./dist for hosts like Render Static Sites.
// Reads Firebase config from environment variables (or local .env) at build time
// so no keys need to be committed to GitHub.
require("dotenv").config();

const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const distDir = path.join(rootDir, "dist");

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

const REQUIRED_ENV_KEYS = [
    "FIREBASE_API_KEY",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_APP_ID"
];

const missing = REQUIRED_ENV_KEYS.filter((name) => !process.env[name]);
if (missing.length > 0) {
    console.error(
        `Missing required environment variables: ${missing.join(", ")}. ` +
        "Add them in Render > Environment (or in your local .env) and build again."
    );
    process.exit(1);
}

const firebase = {};
for (const [field, envName] of Object.entries(FIREBASE_ENV_KEYS)) {
    const value = process.env[envName];
    if (value) {
        firebase[field] = value;
    }
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.cpSync(publicDir, distDir, { recursive: true });

const configBody = `window.__APP_CONFIG__ = ${JSON.stringify({ firebase })};\n`;
fs.writeFileSync(path.join(distDir, "config.js"), configBody, "utf8");

// Keep old root-level /terms.html links working on static hosts without redirect rules.
const legacyTermsPath = path.join(distDir, "terms.html");
if (!fs.existsSync(legacyTermsPath)) {
    const redirectHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0; url=/pages/terms.html">
    <link rel="canonical" href="/pages/terms.html">
    <title>Redirecting...</title>
</head>
<body>
    <p>Redirecting to <a href="/pages/terms.html">Terms of Service</a>...</p>
</body>
</html>
`;
    fs.writeFileSync(legacyTermsPath, redirectHtml, "utf8");
}

console.log("Static site built in ./dist");
