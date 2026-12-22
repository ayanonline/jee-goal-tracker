// Contact form for PreTrack. Sends messages with EmailJS.
(function () {
    "use strict";

    const EMAILJS_PUBLIC_KEY = "sdnqsrxtQaUP_Kayf";
    const SERVICE_ID = "service_n2pz3eo";
    const TEMPLATES = ["template_thusdnn", "template_fefupob"];

    const form = document.getElementById("contactForm");
    const button = document.getElementById("sendBtn");
    const status = document.getElementById("status");

    if (!form || !button || !status) return;

    if (typeof emailjs === "undefined") {
        status.textContent = "The contact form is unavailable right now.";
        return;
    }

    emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });

    function setStatus(text, color) {
        status.style.color = color;
        status.textContent = text;
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        button.disabled = true;
        button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending...';
        setStatus("", "");

        const templateParams = {
            from_name: document.getElementById("name").value.trim(),
            reply_to: document.getElementById("email").value.trim(),
            subject: document.getElementById("subject").value.trim(),
            message: document.getElementById("message").value.trim()
        };

        try {
            for (const templateId of TEMPLATES) {
                await emailjs.send(SERVICE_ID, templateId, templateParams);
            }
            setStatus("Message sent successfully!", "#56b892");
            form.reset();
        } catch (error) {
            console.error("Contact form error:", error);
            setStatus("Failed to send message.", "#d96a78");
        } finally {
            button.disabled = false;
            button.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Send Message';
        }
    });
})();
