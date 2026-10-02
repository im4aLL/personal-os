(function () {
  "use strict";

  const THEME_KEY = "personal-os-theme";

  const root = document.documentElement;
  const header = document.getElementById("header");
  const themeToggle = document.getElementById("theme-toggle");
  const navToggle = document.getElementById("nav-toggle");
  const siteNav = document.getElementById("site-nav");
  const footerYear = document.getElementById("footer-year");

  function getPreferredTheme() {
    const stored = localStorage.getItem(THEME_KEY);

    if (stored === "dark" || stored === "light") {
      return stored;
    }

    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
  }

  function setTheme(theme) {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }

  applyTheme(getPreferredTheme());

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      setTheme(next);
    });
  }

  function setNavOpen(isOpen) {
    if (!siteNav || !navToggle) {
      return;
    }

    siteNav.classList.toggle("is-open", isOpen);
    navToggle.classList.toggle("is-open", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
  }

  if (navToggle && siteNav) {
    navToggle.addEventListener("click", function () {
      setNavOpen(!siteNav.classList.contains("is-open"));
    });

    siteNav.addEventListener("click", function (event) {
      if (event.target instanceof Element && event.target.closest("a")) {
        setNavOpen(false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        setNavOpen(false);
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 820) {
        setNavOpen(false);
      }
    });
  }

  function updateHeaderState() {
    if (header) {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    }
  }

  window.addEventListener("scroll", updateHeaderState, { passive: true });
  updateHeaderState();

  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );

    document.querySelectorAll(".reveal").forEach(function (element) {
      revealObserver.observe(element);
    });

    const navLinks = Array.from(document.querySelectorAll(".header__nav-link[href^='#']"));
    const sections = navLinks
      .map(function (link) {
        return document.querySelector(link.getAttribute("href"));
      })
      .filter(Boolean);

    const sectionObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) {
            return;
          }

          navLinks.forEach(function (link) {
            link.classList.toggle("is-active", link.getAttribute("href") === "#" + entry.target.id);
          });
        });
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );

    sections.forEach(function (section) {
      sectionObserver.observe(section);
    });
  } else {
    document.querySelectorAll(".reveal").forEach(function (element) {
      element.classList.add("is-visible");
    });
  }

  function initScreenshotGallery(thumbsRoot, image, caption) {
    if (!thumbsRoot || !image || !caption) {
      return;
    }

    const thumbs = Array.from(thumbsRoot.querySelectorAll(".screenshots__thumb"));

    function selectThumb(thumb) {
      const src = thumb.getAttribute("data-src");
      const alt = thumb.getAttribute("data-alt");
      const captionText = thumb.getAttribute("data-caption");

      if (!src) {
        return;
      }

      thumbs.forEach(function (item) {
        item.classList.toggle("is-active", item === thumb);
      });

      image.classList.add("is-loading");

      const swap = function () {
        image.src = src;
        image.alt = alt || "";
        caption.textContent = captionText || "";
        image.classList.remove("is-loading");
      };

      if (image.getAttribute("src") === src) {
        swap();
        return;
      }

      const preload = new Image();

      preload.addEventListener("load", swap);
      preload.addEventListener("error", swap);
      preload.src = src;
    }

    thumbs.forEach(function (thumb) {
      thumb.addEventListener("click", function () {
        selectThumb(thumb);
      });
    });
  }

  initScreenshotGallery(
    document.getElementById("screenshot-thumbs"),
    document.getElementById("screenshot-image"),
    document.getElementById("screenshot-caption")
  );

  initScreenshotGallery(
    document.getElementById("tui-thumbs"),
    document.getElementById("tui-image"),
    document.getElementById("tui-caption")
  );

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }
})();
