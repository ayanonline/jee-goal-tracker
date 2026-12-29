"use strict";

const crypto = require("crypto");

const IS_PROD = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const DEFAULT_ALLOWED_ORIGINS = [
    "https://pretrack.xyz",
    "https://pretrack.onrender.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
];

function parseAllowedOrigins() {
    const raw = process.env.ALLOWED_ORIGINS;
    if (!raw || !raw.trim()) return DEFAULT_ALLOWED_ORIGINS.slice();

    const list = [];
    for (const part of raw.split(",")) {
        const value = part.trim().replace(/\/+$/, "");
        if (!value) continue;
        try {
            const parsed = new URL(value);
            if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                list.push(parsed.origin);
            }
        } catch (error) {
            // Ignore malformed origin entries.
        }
    }
    return list.length ? Array.from(new Set(list)) : DEFAULT_ALLOWED_ORIGINS.slice();
}

const ALLOWED_ORIGINS = parseAllowedOrigins();
const PRIMARY_ORIGIN = (() => {
    const configured = (process.env.APP_ORIGIN || "").trim().replace(/\/+$/, "");
    if (configured) {
        try {
            const parsed = new URL(configured);
            if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
        } catch (error) {
            // Fall back to default allowlist entry.
        }
    }
    return IS_PROD ? ALLOWED_ORIGINS[0] : `http://localhost:${PORT}`;
})();

let sessionSecret = (process.env.SESSION_SECRET || "").trim();
const SESSION_SECRET_EPHEMERAL = sessionSecret.length < 16;
if (SESSION_SECRET_EPHEMERAL) {
    sessionSecret = crypto.randomBytes(32).toString("hex");
}

function isLocalhostHost(hostHeader) {
    const host = String(hostHeader || "").toLowerCase().split(":")[0];
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function requestProtocol(req) {
    const forwarded = String(req.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
    if (forwarded === "https" || forwarded === "http") return forwarded;
    return req.secure ? "https" : "http";
}

function isSecureRequest(req) {
    if (requestProtocol(req) === "https") return true;
    return IS_PROD && !isLocalhostHost(req.get("host"));
}

// Returns the request's origin ONLY if it is explicitly allowlisted.
function resolveAllowedOrigin(req) {
    const host = String(req.get("host") || "").trim().toLowerCase();
    if (host) {
        const candidate = `${requestProtocol(req)}://${host}`;
        if (ALLOWED_ORIGINS.includes(candidate)) return candidate;
        // Also allow matching localhost port in local development.
        if (!IS_PROD && isLocalhostHost(host)) return candidate;
    }
    return PRIMARY_ORIGIN;
}

module.exports = {
    IS_PROD,
    PORT,
    HOST,
    ALLOWED_ORIGINS,
    PRIMARY_ORIGIN,
    SESSION_SECRET: sessionSecret,
    SESSION_SECRET_EPHEMERAL,
    SESSION_COOKIE_NAME: "pretrack_session",
    OAUTH_COOKIE_NAME: "pretrack_oauth",
    SESSION_MAX_AGE_MS: 14 * 24 * 60 * 60 * 1000, // 14 days (Firebase max)
    FIREBASE_API_KEY: (process.env.FIREBASE_API_KEY || "").trim(),
    FIREBASE_PROJECT_ID: (process.env.FIREBASE_PROJECT_ID || "").trim(),
    GOOGLE_OAUTH_CLIENT_ID: (process.env.GOOGLE_OAUTH_CLIENT_ID || "").trim(),
    GOOGLE_OAUTH_CLIENT_SECRET: (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim(),
    isLocalhostHost,
    isSecureRequest,
    resolveAllowedOrigin
};
