// Sign in, sign up and password reset helpers for PreTrack.
// All auth calls go through our server (/api/auth/*) with HttpOnly session cookies.
(function () {
    "use strict";

    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    function getElement(id) {
        return document.getElementById(id);
    }

    function setButtonLoading(button, loadingText) {
        if (!button) return function () {};

        const originalHtml = button.innerHTML;
        button.disabled = true;
        button.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${loadingText}`;

        return function () {
            button.disabled = false;
            button.innerHTML = originalHtml;
        };
    }

    function showAuthMessage(message, type, formType) {
        const messageElement = getElement(`${formType}Message`);
        if (!messageElement) return;

        messageElement.textContent = message;
        messageElement.className = "auth-message";
        messageElement.classList.add(type || "error", "show");

        window.clearTimeout(messageElement.hideTimer);
        messageElement.hideTimer = window.setTimeout(function () {
            messageElement.classList.remove("show");
        }, 7000);
    }

    function clearAuthMessage(formType) {
        const messageElement = getElement(`${formType}Message`);
        if (!messageElement) return;

        messageElement.textContent = "";
        messageElement.className = "auth-message";
    }

    function togglePasswordVisibility(inputId) {
        const input = getElement(inputId);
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

    function showAuthForm(formType) {
        const loginForm = getElement("loginForm");
        const signupForm = getElement("signupForm");
        const isSignup = formType === "signup";

        loginForm?.classList.toggle("active", !isSignup);
        signupForm?.classList.toggle("active", isSignup);

        getElement("loginFormElement")?.reset();
        getElement("signupFormElement")?.reset();
        clearAuthMessage("login");
        clearAuthMessage("signup");

        const focusTarget = isSignup ? getElement("signupName") : getElement("loginEmail");
        focusTarget?.focus();
    }

    async function signIn() {
        const email = getElement("loginEmail")?.value.trim() || "";
        const password = getElement("loginPassword")?.value || "";
        const signInBtn = document.querySelector("#loginForm .btn-primary");

        if (!EMAIL_PATTERN.test(email)) {
            showAuthMessage("Enter a valid email address.", "error", "login");
            return;
        }

        if (!password) {
            showAuthMessage("Enter your password.", "error", "login");
            return;
        }

        const restoreButton = setButtonLoading(signInBtn, "Signing in...");

        try {
            const data = await window.pretrackApi.post("/api/auth/login", { email, password });
            window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: data.user } }));
        } catch (error) {
            showAuthMessage(error.message || "Unable to sign in. Please try again.", "error", "login");
        } finally {
            restoreButton();
        }
    }

    function signInWithGoogle() {
        window.location.href = "/api/auth/google/start";
    }

    async function signUp() {
        const name = getElement("signupName")?.value.trim() || "";
        const email = getElement("signupEmail")?.value.trim() || "";
        const password = getElement("signupPassword")?.value || "";
        const confirmPassword = getElement("signupConfirmPassword")?.value || "";
        const signUpBtn = document.querySelector("#signupForm .btn-primary");

        if (name.length < 2) {
            showAuthMessage("Enter your full name.", "error", "signup");
            return;
        }

        if (!EMAIL_PATTERN.test(email)) {
            showAuthMessage("Enter a valid email address.", "error", "signup");
            return;
        }

        if (password.length < 8) {
            showAuthMessage("Password must be at least 8 characters.", "error", "signup");
            return;
        }

        if (password !== confirmPassword) {
            showAuthMessage("Passwords do not match.", "error", "signup");
            return;
        }

        const restoreButton = setButtonLoading(signUpBtn, "Creating account...");

        try {
            const data = await window.pretrackApi.post("/api/auth/signup", { name, email, password });
            showAuthMessage("Account created. Loading your dashboard...", "success", "signup");
            window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: data.user } }));
        } catch (error) {
            showAuthMessage(error.message || "Unable to create account. Please try again.", "error", "signup");
        } finally {
            restoreButton();
        }
    }

    async function requestPasswordReset() {
        const email = getElement("loginEmail")?.value.trim() || "";

        if (!EMAIL_PATTERN.test(email)) {
            showAuthMessage("Enter your email address first, then click Forgot password.", "error", "login");
            return;
        }

        try {
            const data = await window.pretrackApi.post("/api/auth/forgot-password", { email });
            showAuthMessage(data.message || "If this email has an account, a reset link has been sent.", "success", "login");
        } catch (error) {
            showAuthMessage(error.message || "Unable to send reset email.", "error", "login");
        }
    }

    function handleQueryNotices() {
        const params = new URLSearchParams(window.location.search);
        const mode = params.get("mode");
        const oobCode = params.get("oobCode");

        if (mode === "resetPassword" && oobCode) {
            window.location.href = `reset-password.html?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`;
            return;
        }

        const authError = params.get("authError");
        if (!authError) return;

        const messages = {
            google_unavailable: "Google sign-in is not configured on the server yet.",
            google_cancelled: "Google sign-in was cancelled.",
            google_state: "Sign-in session expired. Please try Google sign-in again.",
            google_failed: "Google sign-in failed. Please try again.",
            different_provider: "An account already exists with this email using another sign-in method."
        };
        if (messages[authError]) {
            showAuthMessage(messages[authError], "error", "login");
        }
        if (window.history && window.history.replaceState) {
            params.delete("authError");
            const nextQuery = params.toString();
            window.history.replaceState(null, "", `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`);
        }
    }

    function bindPasswordToggles() {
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
    }

    function setupAuthUi() {
        getElement("loginFormElement")?.addEventListener("submit", function (event) {
            event.preventDefault();
            signIn();
        });

        getElement("signupFormElement")?.addEventListener("submit", function (event) {
            event.preventDefault();
            signUp();
        });

        getElement("switchToSignup")?.addEventListener("click", function (event) {
            event.preventDefault();
            showAuthForm("signup");
        });

        getElement("switchToLogin")?.addEventListener("click", function (event) {
            event.preventDefault();
            showAuthForm("login");
        });

        getElement("forgotPasswordBtn")?.addEventListener("click", function (event) {
            event.preventDefault();
            requestPasswordReset();
        });

        getElement("googleLoginBtn")?.addEventListener("click", signInWithGoogle);
        getElement("googleSignupBtn")?.addEventListener("click", signInWithGoogle);

        bindPasswordToggles();
        showAuthForm("login");
        handleQueryNotices();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setupAuthUi);
    } else {
        setupAuthUi();
    }
})();
