// Registers the PreTrack service worker for offline support.
(function () {
    if (!("serviceWorker" in navigator)) return;

    window.addEventListener("load", function () {
        navigator.serviceWorker.register("/service-worker.js").catch(function (error) {
            console.warn("Service worker registration failed:", error);
        });
    });
})();
