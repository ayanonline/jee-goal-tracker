// Handles the password reset page through our server (/api/auth/reset-password).
(function () {
    "use strict";

    const params = new URLSearchParams(window.location.search);
    const oobCode = params.get("oobCode");
    const mode = params.get("mode");

    if (!oobCode || mode !== "resetPassword") {
        window.location.replace("login.html");
        return;
    }

    const form = document.getElementById("resetPasswordForm");
    const resetBtn = form?.querySelector(".btn-primary");
    const messageElement = document.getElementById("resetMessage");

    function showMessage(message, type) {
        if (!messageElement) return;
        messageElement.textContent = message;
        messageElement.className = `auth-message ${type || "error"} show`;
    }

    function togglePasswordVisibility(inputId) {
        const input = document.getElementById(inputId);
        if (!input) return;

        const icon = input.parentElement?.querySelector(".toggle-password");
        input.type = input.type === "password" ? "text" : "password";

        if (icon) {
            const isHidden = input.type === "password";
            icon.classList.toggle("fa-eye", isHidden);
            icon.classList.toggle("fa-eye-slash", !isHidden);
            icon.setAttribute("aria-label", isHidden ? "Show password" : "Hide password");
        }
    }

    async function resetPassword(event) {
        event.preventDefault();

        const newPassword = document.getElementById("newPassword")?.value || "";
        const confirmPassword = document.getElementById("confirmPassword")?.value || "";

        if (newPassword !== confirmPassword) {
            showMessage("Passwords do not match", "error");
            return;
        }

        if (newPassword.length < 8) {
            showMessage("Password must be at least 8 characters long", "error");
            return;
        }

        const originalHtml = resetBtn.innerHTML;
        resetBtn.disabled = true;
        resetBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Resetting...';

        try {
            const data = await window.pretrackApi.post("/api/auth/reset-password", { oobCode, newPassword });
            showMessage(data.message || "Password reset successfully! Redirecting to login...", "success");
            window.setTimeout(function () {
                window.location.href = "login.html";
            }, 2000);
        } catch (error) {
            showMessage(error.message || "Failed to reset password. Please try again.", "error");
        } finally {
            resetBtn.disabled = false;
            resetBtn.innerHTML = originalHtml;
        }
    }

    form?.addEventListener("submit", resetPassword);

    document.querySelectorAll(".toggle-password[data-toggle]").forEach(function (toggle) {
        const inputId = toggle.getAttribute("data-toggle");
        if (!inputId) return;

        toggle.addEventListener("click", function () {
            togglePasswordVisibility(inputId);
        });

        toggle.addEventListener("keydown", function (event) {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            togglePasswordVisibility(inputId);
        });
    });
})();
