// Shared browser API helper for PreTrack.
// All auth and data requests stay on this origin using HttpOnly session cookies.
(function () {
    "use strict";

    async function request(method, path, body) {
        const headers = {
            "X-Requested-With": "PreTrack"
        };
        const options = {
            method,
            credentials: "same-origin",
            headers
        };

        if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(body);
        }

        const response = await fetch(path, options);
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            const error = new Error(data.error || "Request failed. Please try again.");
            error.status = response.status;
            error.data = data;
            if (response.status === 401 && !path.startsWith("/api/auth/")) {
                window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: null } }));
            }
            throw error;
        }

        return data;
    }

    window.pretrackApi = {
        get: (path) => request("GET", path),
        post: (path, body) => request("POST", path, body),
        put: (path, body) => request("PUT", path, body),
        patch: (path, body) => request("PATCH", path, body),
        del: (path) => request("DELETE", path)
    };
})();
