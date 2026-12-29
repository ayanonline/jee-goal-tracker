// Contact form for PreTrack. Opens the user's email app with mailto:
// so no third-party email service or API key is needed.
(function () {
    "use strict";

    const CONTACT_EMAIL = "pretrack001@gmail.com";
    const form = document.getElementById("contactForm");
    const status = document.getElementById("status");

    if (!form || !status) return;

    function setStatus(text, color) {
        status.style.color = color;
        status.textContent = text;
    }

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        const name = (document.getElementById("name")?.value || "").trim();
        const email = (document.getElementById("email")?.value || "").trim();
        const subject = (document.getElementById("subject")?.value || "").trim();
        const message = (document.getElementById("message")?.value || "").trim();

        if (!name || !email || !subject || !message) {
            setStatus("Fill in your name, email, subject, and message.", "#d96a78");
            return;
        }

        const body = `Name: ${name}\nEmail: ${email}\n\n${message}`;
        const mailtoUrl =
            `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}` +
            `&body=${encodeURIComponent(body)}`;

        setStatus(`Opening your email app to send to ${CONTACT_EMAIL}...`, "#56b892");
        window.location.href = mailtoUrl;
    });
})();
