// Server for PreTrack. Handles auth and Firestore on the server
// so zero Firebase keys are ever sent to the browser.
require("dotenv").config();

const path = require("path");
const express = require("express");
const config = require("./server/config");
const { initFirebase, getAdminError } = require("./server/firebase");
const { securityHeaders, requireSameOrigin } = require("./server/security");
const authRoutes = require("./server/routes/auth");
const dataRoutes = require("./server/routes/data");

const app = express();
const publicDir = path.join(__dirname, "public");

app.disable("x-powered-by");
app.set("trust proxy", 1);

// Send the old Render host to the main domain with a permanent redirect.
const CANONICAL_ORIGIN = "https://pretrack.xyz";
app.use((request, response, next) => {
    if (request.path === "/healthz") return next();

    const host = String(request.get("host") || "").trim().toLowerCase().split(":")[0];
    if (host !== "pretrack.onrender.com") return next();

    const target = `${CANONICAL_ORIGIN}${request.originalUrl || "/"}`;
    return response.redirect(301, target);
});

app.use(securityHeaders);
app.use(express.json({ limit: "300kb" }));

// CSRF protection on all state-changing API calls.
app.use("/api", requireSameOrigin);

app.use("/api/auth", authRoutes);
app.use("/api", dataRoutes);

// Explicitly block legacy /config.js requests so nothing expects browser keys.
app.get("/config.js", (request, response) => {
    response.status(404).type("text/plain").send("Not found");
});

// Old root-level redirects.
app.get("/terms.html", (request, response) => {
    response.redirect(301, "/pages/terms.html");
});
app.get("/challenge.html", (request, response) => {
    response.redirect(302, "/login.html#challenge");
});

// Health endpoint for Render.
app.get("/healthz", (request, response) => {
    response.json({ ok: true });
});

app.use(express.static(publicDir, {
    extensions: false,
    index: "index.html",
    dotfiles: "ignore"
}));

// Never leak stack traces or internal details on JSON errors.
app.use((error, request, response, next) => {
    if (error && error.type === "entity.parse.failed") {
        return response.status(400).json({ error: "Invalid JSON payload." });
    }
    if (error && error.type === "entity.too.large") {
        return response.status(413).json({ error: "Request body is too large." });
    }
    console.error("Unhandled server error:", error && error.message);
    if (request.path.startsWith("/api/")) {
        return response.status(500).json({ error: "Server error. Please try again." });
    }
    return response.status(500).type("text/plain").send("Server error");
});

app.use((request, response) => {
    if (request.path.startsWith("/api/")) {
        return response.status(404).json({ error: "Endpoint not found." });
    }
    return response.status(404).type("text/plain").send("Page not found");
});

const firebaseReady = initFirebase();

app.listen(config.PORT, config.HOST, () => {
    console.log(`PreTrack is running at http://${config.HOST}:${config.PORT}`);

    if (!firebaseReady) {
        console.warn(getAdminError());
    }
    if (!config.FIREBASE_API_KEY) {
        console.warn("FIREBASE_API_KEY is not set. Add it to .env or Render for email/password sign-in.");
    }
    if (config.IS_PROD && config.SESSION_SECRET_EPHEMERAL) {
        console.warn("SESSION_SECRET is not set. Set a random 32+ character SESSION_SECRET in Render.");
    }
    if (!config.GOOGLE_OAUTH_CLIENT_ID || !config.GOOGLE_OAUTH_CLIENT_SECRET) {
        console.info("Google OAuth client credentials not set. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET to enable Google sign-in.");
    }
});
