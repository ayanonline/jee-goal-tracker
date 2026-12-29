"use strict";

const crypto = require("crypto");
const config = require("./config");
const { getAdminAuth, isAdminReady, getAdminError } = require("./firebase");

function parseCookies(req) {
    const header = req.headers.cookie;
    const cookies = {};
    if (!header) return cookies;

    for (const part of header.split(";")) {
        const idx = part.indexOf("=");
        if (idx <= 0) continue;
        const name = part.slice(0, idx).trim();
        const raw = part.slice(idx + 1).trim();
        if (!name) continue;
        try {
            cookies[name] = decodeURIComponent(raw);
        } catch (error) {
            cookies[name] = raw;
        }
    }
    return cookies;
}

function appendSetCookie(res, value) {
    const existing = res.getHeader("Set-Cookie");
    if (!existing) {
        res.setHeader("Set-Cookie", [value]);
    } else if (Array.isArray(existing)) {
        res.setHeader("Set-Cookie", [...existing, value]);
    } else {
        res.setHeader("Set-Cookie", [String(existing), value]);
    }
}

function serializeCookie(name, value, options = {}) {
    const parts = [`${name}=${encodeURIComponent(value)}`];
    parts.push(`Path=${options.path || "/"}`);
    if (options.maxAge !== undefined) {
        parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
    }
    if (options.expires) {
        parts.push(`Expires=${options.expires.toUTCString()}`);
    }
    if (options.httpOnly !== false) parts.push("HttpOnly");
    parts.push(`SameSite=${options.sameSite || "Lax"}`);
    if (options.secure) parts.push("Secure");
    return parts.join("; ");
}

function setSessionCookie(req, res, cookieValue) {
    appendSetCookie(
        res,
        serializeCookie(config.SESSION_COOKIE_NAME, cookieValue, {
            maxAge: Math.floor(config.SESSION_MAX_AGE_MS / 1000),
            httpOnly: true,
            sameSite: "Lax",
            secure: config.isSecureRequest(req)
        })
    );
}

function clearSessionCookie(req, res) {
    appendSetCookie(
        res,
        serializeCookie(config.SESSION_COOKIE_NAME, "", {
            maxAge: 0,
            expires: new Date(0),
            httpOnly: true,
            sameSite: "Lax",
            secure: config.isSecureRequest(req)
        })
    );
}

function setOAuthCookie(req, res, payload) {
    const token = signPayload(payload);
    appendSetCookie(
        res,
        serializeCookie(config.OAUTH_COOKIE_NAME, token, {
            maxAge: 600,
            httpOnly: true,
            sameSite: "Lax",
            secure: config.isSecureRequest(req)
        })
    );
}

function clearOAuthCookie(req, res) {
    appendSetCookie(
        res,
        serializeCookie(config.OAUTH_COOKIE_NAME, "", {
            maxAge: 0,
            expires: new Date(0),
            httpOnly: true,
            sameSite: "Lax",
            secure: config.isSecureRequest(req)
        })
    );
}

function signPayload(obj) {
    const body = Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
    const sig = crypto.createHmac("sha256", config.SESSION_SECRET).update(body).digest("base64url");
    return `${body}.${sig}`;
}

function verifyPayload(token) {
    if (typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expected = crypto.createHmac("sha256", config.SESSION_SECRET).update(body).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
        return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch (error) {
        return null;
    }
}

function safeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string") return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function originFromHeader(value) {
    if (!value) return "";
    try {
        return new URL(value).origin;
    } catch (error) {
        return "";
    }
}

function isOriginAllowed(req, origin) {
    if (!origin) return false;
    if (config.ALLOWED_ORIGINS.includes(origin)) return true;
    const host = String(req.get("host") || "").trim().toLowerCase();
    if (!config.IS_PROD && host && config.isLocalhostHost(host)) {
        try {
            const parsed = new URL(origin);
            return parsed.host.toLowerCase() === host;
        } catch (error) {
            return false;
        }
    }
    return false;
}

// Protects state-changing API endpoints from CSRF attacks.
function requireSameOrigin(req, res, next) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

    const origin = originFromHeader(req.get("origin"));
    const refererOrigin = originFromHeader(req.get("referer"));
    const requestedWith = req.get("x-requested-with");

    if (origin && !isOriginAllowed(req, origin)) {
        return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    if (!origin && refererOrigin && !isOriginAllowed(req, refererOrigin)) {
        return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    // Browsers cannot attach custom headers cross-site without a CORS preflight (which we deny).
    if (requestedWith !== "PreTrack") {
        return res.status(403).json({ error: "Missing request verification header." });
    }
    return next();
}

function getClientIp(req) {
    return req.ip || req.socket?.remoteAddress || "unknown";
}

function createRateLimiter({ windowMs, max, keyPrefix }) {
    const hits = new Map();

    // Prune expired buckets periodically without keeping the Node event loop alive.
    const interval = setInterval(() => {
        const cutoff = Date.now() - windowMs;
        for (const [key, list] of hits.entries()) {
            const fresh = list.filter((ts) => ts > cutoff);
            if (fresh.length) hits.set(key, fresh);
            else hits.delete(key);
        }
    }, Math.max(60000, windowMs));
    if (interval.unref) interval.unref();

    return function rateLimit(req, res, next) {
        const now = Date.now();
        const cutoff = now - windowMs;
        const key = `${keyPrefix}:${getClientIp(req)}`;
        const list = (hits.get(key) || []).filter((ts) => ts > cutoff);

        if (list.length >= max) {
            const retryAfter = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
            res.set("Retry-After", String(retryAfter));
            return res.status(429).json({ error: "Too many requests. Please try again later." });
        }

        list.push(now);
        hits.set(key, list);
        return next();
    };
}

const APP_CSP = [
    "default-src 'self'",
    "script-src 'self' https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'"
].join("; ");

const PUBLIC_CSP = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.adtrafficquality.google https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.adtrafficquality.google https://ep1.adtrafficquality.google",
    "frame-src https://googleads.g.doubleclick.net https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'"
].join("; ");

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

function securityHeaders(req, res, next) {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.set("X-Frame-Options", "SAMEORIGIN");
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()");
    res.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    if (config.isSecureRequest(req)) {
        res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    const p = req.path || "/";
    if (p.startsWith("/api/")) {
        res.set("Content-Security-Policy", API_CSP);
        res.set("Cache-Control", "no-store");
    } else if (p === "/login.html" || p === "/reset-password.html" || p === "/challenge.html") {
        res.set("Content-Security-Policy", APP_CSP);
        res.set("Cache-Control", "no-cache");
    } else if (p === "/" || p.endsWith(".html")) {
        res.set("Content-Security-Policy", PUBLIC_CSP);
    }

    next();
}

async function resolveSessionUser(req) {
    if (!isAdminReady()) return null;
    const cookies = parseCookies(req);
    const sessionCookie = cookies[config.SESSION_COOKIE_NAME];
    if (!sessionCookie) return null;

    const decoded = await getAdminAuth().verifySessionCookie(sessionCookie, true);
    const record = await getAdminAuth().getUser(decoded.uid);
    return {
        uid: record.uid,
        email: record.email || "",
        displayName: record.displayName || "",
        photoURL: record.photoURL || "",
        emailVerified: Boolean(record.emailVerified),
        providerIds: (record.providerData || []).map((p) => p.providerId)
    };
}

async function requireAuth(req, res, next) {
    if (!isAdminReady()) {
        return res.status(503).json({
            error: getAdminError() || "Server authentication is not configured."
        });
    }

    try {
        const user = await resolveSessionUser(req);
        if (!user) {
            clearSessionCookie(req, res);
            return res.status(401).json({ error: "Please sign in to continue." });
        }
        req.user = user;
        return next();
    } catch (error) {
        clearSessionCookie(req, res);
        return res.status(401).json({ error: "Session expired. Please sign in again." });
    }
}

module.exports = {
    parseCookies,
    setSessionCookie,
    clearSessionCookie,
    setOAuthCookie,
    clearOAuthCookie,
    signPayload,
    verifyPayload,
    safeEqual,
    requireSameOrigin,
    createRateLimiter,
    securityHeaders,
    resolveSessionUser,
    requireAuth
};
