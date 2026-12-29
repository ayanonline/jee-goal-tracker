"use strict";

const crypto = require("crypto");
const express = require("express");
const config = require("../config");
const {
    isAdminReady,
    getAdminAuth,
    getAdminDb,
    getAdminError,
    firebaseIdentityRequest,
    mapFirebaseError,
    FieldValue
} = require("../firebase");
const {
    parseCookies,
    setSessionCookie,
    clearSessionCookie,
    setOAuthCookie,
    clearOAuthCookie,
    verifyPayload,
    safeEqual,
    createRateLimiter,
    resolveSessionUser,
    requireAuth
} = require("../security");
const { isValidEmail, cleanName } = require("../validators");

const router = express.Router();

const authLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 15, keyPrefix: "auth" });
const resetLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 6, keyPrefix: "reset" });

function ensureAdmin(res) {
    if (!isAdminReady()) {
        res.status(503).json({ error: getAdminError() || "Server authentication is not configured." });
        return false;
    }
    return true;
}

function formatUserResponse(record) {
    return {
        uid: record.uid,
        email: record.email || "",
        displayName: record.displayName || "",
        photoURL: record.photoURL || "",
        emailVerified: Boolean(record.emailVerified),
        providerIds: (record.providerData || []).map((p) => p.providerId)
    };
}

async function issueSessionCookie(req, res, idToken) {
    const cookieValue = await getAdminAuth().createSessionCookie(idToken, {
        expiresIn: config.SESSION_MAX_AGE_MS
    });
    setSessionCookie(req, res, cookieValue);
}

// Public session probe (returns 200 so signed-out visitors do not get console 401 noise).
router.get("/session", async (req, res) => {
    if (!isAdminReady()) {
        return res.json({
            authenticated: false,
            user: null,
            configured: false,
            googleEnabled: Boolean(config.GOOGLE_OAUTH_CLIENT_ID && config.GOOGLE_OAUTH_CLIENT_SECRET)
        });
    }

    try {
        const user = await resolveSessionUser(req);
        return res.json({
            authenticated: Boolean(user),
            user: user || null,
            configured: true,
            googleEnabled: Boolean(config.GOOGLE_OAUTH_CLIENT_ID && config.GOOGLE_OAUTH_CLIENT_SECRET && config.FIREBASE_API_KEY)
        });
    } catch (error) {
        clearSessionCookie(req, res);
        return res.json({
            authenticated: false,
            user: null,
            configured: true,
            googleEnabled: Boolean(config.GOOGLE_OAUTH_CLIENT_ID && config.GOOGLE_OAUTH_CLIENT_SECRET && config.FIREBASE_API_KEY)
        });
    }
});

router.get("/me", requireAuth, (req, res) => {
    return res.json({ user: req.user });
});

router.post("/login", authLimiter, async (req, res) => {
    if (!ensureAdmin(res)) return;

    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!isValidEmail(email) || !password || password.length > 256) {
        return res.status(400).json({ error: "Enter a valid email address and password." });
    }

    try {
        const data = await firebaseIdentityRequest("accounts:signInWithPassword", {
            email,
            password,
            returnSecureToken: true
        });
        await issueSessionCookie(req, res, data.idToken);
        const record = await getAdminAuth().getUser(data.localId);
        return res.json({ user: formatUserResponse(record) });
    } catch (error) {
        if (error.code === "SERVER_CONFIG_MISSING") {
            return res.status(503).json({ error: "Server authentication is not fully configured." });
        }
        const message = mapFirebaseError(error.code) || "Unable to sign in. Please try again.";
        const status = error.code === "TOO_MANY_ATTEMPTS_TRY_LATER" ? 429 : 401;
        return res.status(status).json({ error: message });
    }
});

router.post("/signup", authLimiter, async (req, res) => {
    if (!ensureAdmin(res)) return;

    const name = cleanName(req.body?.name);
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (name.length < 2) {
        return res.status(400).json({ error: "Enter your full name (2 to 30 characters)." });
    }
    if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (password.length < 8 || password.length > 256) {
        return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    try {
        const data = await firebaseIdentityRequest("accounts:signUp", {
            email,
            password,
            returnSecureToken: true
        });
        await getAdminAuth().updateUser(data.localId, { displayName: name });
        await issueSessionCookie(req, res, data.idToken);
        const record = await getAdminAuth().getUser(data.localId);
        return res.status(201).json({ user: formatUserResponse(record) });
    } catch (error) {
        if (error.code === "SERVER_CONFIG_MISSING") {
            return res.status(503).json({ error: "Server authentication is not fully configured." });
        }
        const message = mapFirebaseError(error.code) || "Unable to create account. Please try again.";
        const status = error.code === "EMAIL_EXISTS" ? 409 : error.code === "TOO_MANY_ATTEMPTS_TRY_LATER" ? 429 : 400;
        return res.status(status).json({ error: message });
    }
});

router.post("/logout", (req, res) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
});

router.post("/forgot-password", resetLimiter, async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (!config.FIREBASE_API_KEY) {
        return res.status(503).json({ error: "Server email reset is not configured." });
    }

    const origin = config.resolveAllowedOrigin(req);
    try {
        await firebaseIdentityRequest("accounts:sendOobCode", {
            requestType: "PASSWORD_RESET",
            email,
            continueUrl: `${origin}/reset-password.html`
        });
    } catch (error) {
        if (error.code === "TOO_MANY_ATTEMPTS_TRY_LATER") {
            return res.status(429).json({ error: "Too many attempts. Try again later." });
        }
        // Intentionally suppress EMAIL_NOT_FOUND to prevent account enumeration.
    }

    return res.json({ message: "If this email has an account, a reset link has been sent." });
});

router.post("/reset-password", resetLimiter, async (req, res) => {
    const oobCode = String(req.body?.oobCode || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (!oobCode || oobCode.length > 512) {
        return res.status(400).json({ error: "Invalid password reset link. Please request a new one." });
    }
    if (newPassword.length < 8 || newPassword.length > 256) {
        return res.status(400).json({ error: "Password must be at least 8 characters long." });
    }

    try {
        await firebaseIdentityRequest("accounts:resetPassword", {
            oobCode,
            newPassword
        });
        return res.json({ message: "Password reset successfully! Redirecting to login..." });
    } catch (error) {
        if (error.code === "SERVER_CONFIG_MISSING") {
            return res.status(503).json({ error: "Server password reset is not configured." });
        }
        const message = mapFirebaseError(error.code) || "Failed to reset password. Please try again.";
        return res.status(400).json({ error: message });
    }
});

router.post("/change-password", authLimiter, requireAuth, async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");

    if (!req.user.providerIds.includes("password")) {
        return res.status(400).json({ error: "This account uses Google sign-in. Password change is not available." });
    }
    if (!currentPassword || currentPassword.length > 256) {
        return res.status(400).json({ error: "Enter your current password." });
    }
    if (newPassword.length < 8 || newPassword.length > 256) {
        return res.status(400).json({ error: "New password must be at least 8 characters." });
    }

    try {
        const reauth = await firebaseIdentityRequest("accounts:signInWithPassword", {
            email: req.user.email,
            password: currentPassword,
            returnSecureToken: true
        });
        if (reauth.localId !== req.user.uid) {
            return res.status(403).json({ error: "Current password is incorrect." });
        }

        await getAdminAuth().updateUser(req.user.uid, { password: newPassword });
        await getAdminAuth().revokeRefreshTokens(req.user.uid);

        // Mint a fresh cookie for this device while old stolen sessions stay invalid.
        const fresh = await firebaseIdentityRequest("accounts:signInWithPassword", {
            email: req.user.email,
            password: newPassword,
            returnSecureToken: true
        });
        await issueSessionCookie(req, res, fresh.idToken);

        return res.json({ message: "Password updated successfully." });
    } catch (error) {
        const wrongPassword = error.code === "INVALID_PASSWORD" || error.code === "INVALID_LOGIN_CREDENTIALS" || error.code === "EMAIL_NOT_FOUND";
        return res.status(wrongPassword ? 401 : 400).json({
            error: wrongPassword ? "Current password is incorrect." : (mapFirebaseError(error.code) || "Unable to update password.")
        });
    }
});

router.patch("/profile", requireAuth, async (req, res) => {
    const displayName = cleanName(req.body?.displayName);
    if (displayName.length < 2 || displayName.length > 30) {
        return res.status(400).json({ error: "Name must be between 2 and 30 characters." });
    }

    try {
        const updated = await getAdminAuth().updateUser(req.user.uid, { displayName });
        await getAdminDb().collection("users").doc(req.user.uid).set(
            { displayName, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
        );
        return res.json({ user: formatUserResponse(updated) });
    } catch (error) {
        console.error("Unable to update account name:", error.message);
        return res.status(500).json({ error: "Unable to save your name. Please try again." });
    }
});

// Server-side Google OAuth 2.0 Authorization Code flow with PKCE and state.
router.get("/google/start", authLimiter, (req, res) => {
    if (!isAdminReady() || !config.FIREBASE_API_KEY || !config.GOOGLE_OAUTH_CLIENT_ID || !config.GOOGLE_OAUTH_CLIENT_SECRET) {
        return res.redirect("/login.html?authError=google_unavailable");
    }

    const origin = config.resolveAllowedOrigin(req);
    const redirectUri = `${origin}/api/auth/google/callback`;
    const state = crypto.randomBytes(24).toString("base64url");
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

    setOAuthCookie(req, res, { state, verifier, redirectUri, ts: Date.now() });

    const params = new URLSearchParams({
        client_id: config.GOOGLE_OAUTH_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
        prompt: "select_account"
    });

    return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get("/google/callback", authLimiter, async (req, res) => {
    const cookies = parseCookies(req);
    const saved = verifyPayload(cookies[config.OAUTH_COOKIE_NAME]);
    clearOAuthCookie(req, res);

    if (!isAdminReady() || !config.FIREBASE_API_KEY || !config.GOOGLE_OAUTH_CLIENT_ID || !config.GOOGLE_OAUTH_CLIENT_SECRET) {
        return res.redirect("/login.html?authError=google_unavailable");
    }

    if (req.query.error) {
        return res.redirect("/login.html?authError=google_cancelled");
    }

    const code = String(req.query.code || "");
    const returnedState = String(req.query.state || "");
    if (!saved || !code || !returnedState || !safeEqual(returnedState, saved.state) || (Date.now() - Number(saved.ts || 0)) > 10 * 60 * 1000) {
        return res.redirect("/login.html?authError=google_state");
    }

    try {
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                code,
                client_id: config.GOOGLE_OAUTH_CLIENT_ID,
                client_secret: config.GOOGLE_OAUTH_CLIENT_SECRET,
                redirect_uri: saved.redirectUri,
                grant_type: "authorization_code",
                code_verifier: saved.verifier
            })
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData.id_token) {
            return res.redirect("/login.html?authError=google_failed");
        }

        // Uses Firebase Auth's IdP sign-in so existing Google users keep the exact same UID.
        const fbData = await firebaseIdentityRequest("accounts:signInWithIdp", {
            postBody: `id_token=${encodeURIComponent(tokenData.id_token)}&providerId=google.com`,
            requestUri: saved.redirectUri,
            returnSecureToken: true,
            returnIdpCredential: false
        });

        await issueSessionCookie(req, res, fbData.idToken);
        return res.redirect("/login.html");
    } catch (error) {
        if (error.code === "EMAIL_EXISTS_WITH_DIFFERENT_CREDENTIAL") {
            return res.redirect("/login.html?authError=different_provider");
        }
        console.error("Google OAuth callback failed:", error.code || error.message);
        return res.redirect("/login.html?authError=google_failed");
    }
});

module.exports = router;
