/* Mobile navigation toggle and scrolled header state for public subpages. */
(function () {
    "use strict";

    function setupHeaderScroll() {
        const header = document.querySelector("header");
        if (!header) return;

        let ticking = false;
        const update = function () {
            header.classList.toggle("scrolled", window.scrollY > 24);
            ticking = false;
        };

        window.addEventListener("scroll", function () {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(update);
        }, { passive: true });
        update();
    }

    function setupMobileNav() {
        const toggle = document.getElementById("navToggle");
        const links = document.getElementById("navLinks");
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

    document.addEventListener("DOMContentLoaded", function () {
        setupHeaderScroll();
        setupMobileNav();
    });
})();
