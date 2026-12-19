// Firebase bootstrap for the Preparation Tracker app.
// The public Firebase config is safe to ship in a browser app; access is
// controlled by Firebase Authentication and Firestore security rules.
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_MEASUREMENT_ID
};

(function initializeFirebase() {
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
