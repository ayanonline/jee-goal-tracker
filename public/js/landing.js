/* ==========================================
   PRETRACK LANDING PAGE
   Mobile nav • Smooth scroll • Reveal • Session redirect
========================================== */

(function () {
    "use strict";

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* Header state and mobile menu */
    function setupHeader() {
        const header = document.getElementById("siteHeader");
        const toggle = document.getElementById("navToggle");
        const links = document.getElementById("navLinks");

        if (header) {
            let ticking = false;
            const update = function () {
                header.classList.toggle("scrolled", window.scrollY > 40);
                ticking = false;
            };
            window.addEventListener("scroll", function () {
                if (ticking) return;
                ticking = true;
                window.requestAnimationFrame(update);
            }, { passive: true });
            update();
        }

        if (!toggle || !links) return;

        function setOpen(open) {
            links.classList.toggle("open", open);
            toggle.setAttribute("aria-expanded", String(open));
            toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
        }

        toggle.addEventListener("click", function () {
            setOpen(!links.classList.contains("open"));
        });

        links.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", function () {
                setOpen(false);
            });
        });

        document.addEventListener("click", function (event) {
            if (!links.classList.contains("open")) return;
            if (links.contains(event.target) || toggle.contains(event.target)) return;
            setOpen(false);
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") setOpen(false);
        });
    }

    /* Smooth scroll for in-page links */
    function setupSmoothScroll() {
        document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
            anchor.addEventListener("click", function (event) {
                const hash = anchor.getAttribute("href");
                if (!hash || hash === "#") return;

                const target = document.getElementById(hash.slice(1));
                if (!target) return;

                event.preventDefault();
                target.scrollIntoView({
                    behavior: reduceMotion ? "auto" : "smooth",
                    block: "start"
                });
                if (window.history && window.history.replaceState) {
                    window.history.replaceState(null, "", hash);
                }
            });
        });
    }

    /* Reveal cards when they enter the viewport */
    function setupReveal() {
        const items = document.querySelectorAll(
            ".section-head, .exam-card, .subject-card, .subject-note, .feature, .feature-challenge, .resource-card, .tip-card, .faq-item, .cta-box"
        );

        if (reduceMotion || !("IntersectionObserver" in window)) return;

        const observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("active");
                observer.unobserve(entry.target);
            });
        }, { threshold: 0.08 });

        items.forEach(function (item) {
            item.classList.add("reveal");
            observer.observe(item);
        });
    }

    /* Signed-in users go straight to the dashboard (checked via HttpOnly session cookie). */
    function redirectIfSignedIn() {
        fetch("/api/auth/session", { credentials: "same-origin" })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (data) {
                if (data && data.authenticated) {
                    window.location.replace("/login.html");
                }
            })
            .catch(function () {
                // Stay on the landing page if the session probe fails.
            });
    }

    redirectIfSignedIn();

    document.addEventListener("DOMContentLoaded", function () {
        setupHeader();
        setupSmoothScroll();
        setupReveal();
    });
})();
