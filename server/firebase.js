"use strict";

const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const config = require("./config");

let adminAuth = null;
let adminDb = null;
let initError = null;

function loadServiceAccount() {
    const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
    if (rawJson) {
        const decoded = rawJson.startsWith("{")
            ? rawJson
            : Buffer.from(rawJson, "base64").toString("utf8");
        const parsed = JSON.parse(decoded);
        if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
            throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email, or private_key.");
        }
        return parsed;
    }

    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
    const privateKeyRaw = (process.env.FIREBASE_PRIVATE_KEY || "").trim();
    const projectId = config.FIREBASE_PROJECT_ID;

    if (clientEmail && privateKeyRaw && projectId) {
        return {
            project_id: projectId,
            client_email: clientEmail,
            private_key: privateKeyRaw.replace(/\\n/g, "\n")
        };
    }

    return null;
}

function initFirebase() {
    try {
        const serviceAccount = loadServiceAccount();
        if (!serviceAccount) {
            initError =
                "Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON " +
                "(or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY) in .env or Render.";
            return false;
        }

        const app = getApps().length
            ? getApps()[0]
            : initializeApp({
                credential: cert(serviceAccount),
                projectId: serviceAccount.project_id
            });

        adminAuth = getAuth(app);
        adminDb = getFirestore(app);
        initError = null;
        return true;
    } catch (error) {
        initError = `Firebase Admin failed to start: ${error.message}`;
        adminAuth = null;
        adminDb = null;
        return false;
    }
}

function isAdminReady() {
    return Boolean(adminAuth && adminDb);
}

function getAdminAuth() {
    return adminAuth;
}

function getAdminDb() {
    return adminDb;
}

function getAdminError() {
    return initError;
}

async function firebaseIdentityRequest(endpoint, body) {
    if (!config.FIREBASE_API_KEY) {
        const err = new Error("FIREBASE_API_KEY is not configured on the server.");
        err.code = "SERVER_CONFIG_MISSING";
        throw err;
    }

    const url = `https://identitytoolkit.googleapis.com/v1/${endpoint}?key=${encodeURIComponent(config.FIREBASE_API_KEY)}`;
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const rawCode = String(data?.error?.message || "UNKNOWN_ERROR").split(":")[0].trim();
        const err = new Error(rawCode);
        err.code = rawCode;
        err.status = response.status;
        throw err;
    }
    return data;
}

function mapFirebaseError(code) {
    const map = {
        EMAIL_NOT_FOUND: "The email or password is incorrect.",
        INVALID_PASSWORD: "The email or password is incorrect.",
        INVALID_LOGIN_CREDENTIALS: "The email or password is incorrect.",
        INVALID_EMAIL: "Enter a valid email address.",
        USER_DISABLED: "This account has been disabled.",
        EMAIL_EXISTS: "An account with this email already exists.",
        WEAK_PASSWORD: "Choose a stronger password (at least 8 characters).",
        TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts. Try again later or reset your password.",
        INVALID_OOB_CODE: "Invalid password reset link. Please request a new one.",
        EXPIRED_OOB_CODE: "The password reset link has expired. Please request a new one.",
        "auth/email-already-exists": "An account with this email already exists.",
        "auth/invalid-email": "Enter a valid email address.",
        "auth/invalid-password": "Choose a stronger password (at least 8 characters).",
        "auth/user-not-found": "The email or password is incorrect.",
        "auth/too-many-requests": "Too many attempts. Try again later."
    };
    return map[code] || null;
}

module.exports = {
    initFirebase,
    isAdminReady,
    getAdminAuth,
    getAdminDb,
    getAdminError,
    firebaseIdentityRequest,
    mapFirebaseError,
    FieldValue
};
