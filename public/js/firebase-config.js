// Firebase bootstrap for the Preparation Tracker app.
// Config values come from /config.js, which the server builds from .env or
// from Render environment variables. No keys are stored in this file.
(function initializeFirebase() {
    const appConfig = window.__APP_CONFIG__ || {};
    const firebaseConfig = appConfig.firebase || {};

    if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
        console.error("Firebase config is missing. Set the FIREBASE_* variables in .env or in Render.");
        return;
    }

    if (typeof firebase === "undefined") {
        console.error("Firebase SDK was not loaded.");
        return;
    }

    const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
    window.firebaseApp = app;

    if (firebase.auth) {
        window.auth = firebase.auth();
    }

    if (firebase.firestore) {
        const db = firebase.firestore();
        db.enablePersistence({ synchronizeTabs: true }).catch((error) => {
            if (error.code === "failed-precondition") {
                console.info("Offline persistence is available in one tab at a time.");
            } else if (error.code === "unimplemented") {
                console.info("Offline persistence is not supported in this browser.");
            }
        });

        window.db = db;
    }
})();
