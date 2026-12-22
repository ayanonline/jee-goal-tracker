// Sign in, sign up and password reset helpers for PreTrack.
(function () {
    "use strict";

    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const RECAPTCHA_SCRIPT_ID = "recaptchaScript";

    function recaptchaSiteKey() {
        return window.__APP_CONFIG__?.recaptchaSiteKey || "";
    }

    function recaptchaApi() {
        return window.grecaptcha && window.grecaptcha.enterprise ? window.grecaptcha.enterprise : null;
    }

    // Loads the reCAPTCHA Enterprise script once. Resolves false when there is no site key or the script fails.
    function loadRecaptcha() {
        const siteKey = recaptchaSiteKey();
        if (!siteKey) return Promise.resolve(false);

        const api = recaptchaApi();
        if (api && api.execute) return Promise.resolve(true);

        return new Promise(function (resolve) {
            function waitForApi() {
                const readyApi = recaptchaApi();
                if (!readyApi) {
                    resolve(false);
                    return;
                }
                readyApi.ready(function () { resolve(true); });
            }

            const existing = getElement(RECAPTCHA_SCRIPT_ID);
            if (existing) {
                existing.addEventListener("load", waitForApi);
                existing.addEventListener("error", function () { resolve(false); });
                if (recaptchaApi()) waitForApi();
                return;
            }

            const script = document.createElement("script");
            script.id = RECAPTCHA_SCRIPT_ID;
            script.src = "https://www.google.com/recaptcha/enterprise.js?render=" + encodeURIComponent(siteKey);
            script.async = true;
            script.defer = true;
            script.addEventListener("load", waitForApi);
            script.addEventListener("error", function () { resolve(false); });
            document.head.appendChild(script);
        });
    }

    // Gets a reCAPTCHA Enterprise token and asks the server to check it with Google.
    async function verifyCaptcha(action) {
        const siteKey = recaptchaSiteKey();
        if (!siteKey) return { ok: true };

        const ready = await loadRecaptcha();
        if (!ready) return { ok: true };

        try {
            const api = recaptchaApi();
            const token = await new Promise(function (resolve, reject) {
                api.ready(function () {
                    api.execute(siteKey, { action: action }).then(resolve, reject);
                });
            });

            const response = await fetch("/api/verify-captcha", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: token, action: action })
            });
            const result = await response.json().catch(function () { return {}; });

            if (response.ok && result.ok) return { ok: true };
            return { ok: false, message: result.message || "Security check failed. Please try again." };
        } catch (error) {
            console.warn("reCAPTCHA check was skipped:", error.message);
            return { ok: true };
        }
    }

    function getAuth() {
        if (typeof firebase === "undefined" || !firebase.auth) {
            throw new Error("Firebase Auth is not available.");
        }
        return firebase.auth();
    }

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
        }, 6000);
    }

    function clearAuthMessage(formType) {
        const messageElement = getElement(`${formType}Message`);
        if (!messageElement) return;

        messageElement.textContent = "";
        messageElement.className = "auth-message";
    }

    function activeFormType() {
        return getElement("signupForm")?.classList.contains("active") ? "signup" : "login";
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

    /* Shared error messages for Firebase Auth error codes. */
    function authErrorMessage(error) {
        const messages = {
            "auth/user-not-found": "No account exists with this email.",
            "auth/wrong-password": "The password is incorrect.",
            "auth/invalid-credential": "The email or password is incorrect.",
            "auth/invalid-email": "Enter a valid email address.",
            "auth/email-already-in-use": "An account with this email already exists.",
            "auth/weak-password": "Choose a stronger password.",
            "auth/too-many-requests": "Too many attempts. Try again later or reset your password.",
            "auth/network-request-failed": "Network error. Check your connection and try again.",
            "auth/unauthorized-domain": "This domain is not authorized in Firebase.",
            "auth/popup-closed-by-user": "Sign-in cancelled.",
            "auth/account-exists-with-different-credential":
                "An account already exists with this email using another sign-in method."
        };

        return messages[error?.code] || null;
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
            const check = await verifyCaptcha("login");
            if (!check.ok) {
                showAuthMessage(check.message, "error", "login");
                return;
            }

            await getAuth().signInWithEmailAndPassword(email, password);
        } catch (error) {
            showAuthMessage(
                authErrorMessage(error) || "Unable to sign in. Please try again.",
                "error",
                "login"
            );
        } finally {
            restoreButton();
        }
    }

    async function signInWithGoogle(event) {
        const formType = activeFormType();
        const button = event?.currentTarget || null;
        const restoreButton = setButtonLoading(button, "Opening Google...");

        try {
            const provider = new firebase.auth.GoogleAuthProvider();
            await getAuth().signInWithPopup(provider);
        } catch (error) {
            showAuthMessage(
                authErrorMessage(error) || "Google sign-in failed.",
                "error",
                formType
            );
        } finally {
            restoreButton();
        }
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

        if (password.length < 6) {
            showAuthMessage("Password must be at least 6 characters.", "error", "signup");
            return;
        }

        if (password !== confirmPassword) {
            showAuthMessage("Passwords do not match.", "error", "signup");
            return;
        }

        const restoreButton = setButtonLoading(signUpBtn, "Creating account...");

        try {
            const check = await verifyCaptcha("signup");
            if (!check.ok) {
                showAuthMessage(check.message, "error", "signup");
                return;
            }

            const credential = await getAuth().createUserWithEmailAndPassword(email, password);
            await credential.user.updateProfile({ displayName: name });
            showAuthMessage("Account created. Loading your dashboard...", "success", "signup");
        } catch (error) {
            showAuthMessage(
                authErrorMessage(error) || "Unable to create account. Please try again.",
                "error",
                "signup"
            );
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
            const check = await verifyCaptcha("reset");
            if (!check.ok) {
                showAuthMessage(check.message, "error", "login");
                return;
            }

            await getAuth().sendPasswordResetEmail(email, {
                url: `${window.location.origin}/reset-password.html`
            });
            showAuthMessage("Password reset email sent. Check your inbox.", "success", "login");
        } catch (error) {
            const message = authErrorMessage(error);
            showAuthMessage(
                error?.code === "auth/user-not-found"
                    ? "If this email has an account, a reset link has been sent."
                    : message || "Unable to send reset email.",
                "error",
                "login"
            );
        }
    }

    function redirectResetLinksToResetPage() {
        if (window.location.pathname.includes("reset-password.html")) return;

        const params = new URLSearchParams(window.location.search);
        const mode = params.get("mode");
        const oobCode = params.get("oobCode");

        if (mode === "resetPassword" && oobCode) {
            window.location.href = `reset-password.html?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`;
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
        redirectResetLinksToResetPage();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setupAuthUi);
    } else {
        setupAuthUi();
    }
})();
