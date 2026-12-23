(function () {
  "use strict";

  const THEME_KEY = "personal-os-theme";

  const root = document.documentElement;
  const header = document.getElementById("header");
  const themeToggle = document.getElementById("theme-toggle");
  const navToggle = document.getElementById("nav-toggle");
  const siteNav = document.getElementById("site-nav");
  const footerYear = document.getElementById("footer-year");

  /* ---------------------------------------------------------------------- */
  /* Light / Dark theme                                                      */
  /* ---------------------------------------------------------------------- */

  function getPreferredTheme() {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }

  root.setAttribute("data-theme", getPreferredTheme());

  function toggleTheme() {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setTheme(next);
  }

  if (themeToggle) {
    themeToggle.addEventListener("click", toggleTheme);
  }

  /* ---------------------------------------------------------------------- */
  /* Mobile nav & scroll header                                              */
  /* ---------------------------------------------------------------------- */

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
      if (window.innerWidth > 860) {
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

  /* ---------------------------------------------------------------------- */
  /* Scroll reveal & active nav tracking                                     */
  /* ---------------------------------------------------------------------- */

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
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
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
      { rootMargin: "-35% 0px -55% 0px" }
    );

    sections.forEach(function (section) {
      sectionObserver.observe(section);
    });
  } else {
    document.querySelectorAll(".reveal").forEach(function (element) {
      element.classList.add("is-visible");
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Interactive screenshot tabs (Desktop + TUI)                             */
  /* ---------------------------------------------------------------------- */

  function initScreenshotGallery(tabsRoot, image, caption, titleEl) {
    if (!tabsRoot || !image || !caption) {
      return;
    }

    const tabs = Array.from(tabsRoot.querySelectorAll(".tab-pill"));

    function selectTab(tab) {
      const src = tab.getAttribute("data-src");
      const alt = tab.getAttribute("data-alt");
      const captionText = tab.getAttribute("data-caption");
      const titleText = tab.getAttribute("data-title");

      if (!src) {
        return;
      }

      tabs.forEach(function (item) {
        const active = item === tab;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-selected", String(active));
      });

      image.classList.add("is-loading");

      const swap = function () {
        image.src = src;
        image.alt = alt || "";
        caption.textContent = captionText || "";
        if (titleEl && titleText) {
          titleEl.textContent = titleText;
        }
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

    tabs.forEach(function (tab, index) {
      tab.addEventListener("click", function () {
        selectTab(tab);
      });

      tab.addEventListener("keydown", function (event) {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          const dir = event.key === "ArrowRight" ? 1 : -1;
          const next = tabs[(index + dir + tabs.length) % tabs.length];
          next.focus();
          selectTab(next);
        }
      });
    });
  }

  initScreenshotGallery(
    document.getElementById("screenshot-thumbs"),
    document.getElementById("screenshot-image"),
    document.getElementById("screenshot-caption"),
    document.getElementById("screenshot-title")
  );

  initScreenshotGallery(
    document.getElementById("tui-thumbs"),
    document.getElementById("tui-image"),
    document.getElementById("tui-caption"),
    null
  );

  /* ---------------------------------------------------------------------- */
  /* Interactive 10-Theme Showcase (mirrors src/lib/themes.ts)               */
  /* ---------------------------------------------------------------------- */

  const APP_THEMES = [
    { id: "default", label: "Default", mode: "Light & Dark", bg: "#ffffff", sidebar: "#f5f5f5", card: "#fafafa", text: "#171717", muted: "#737373", border: "rgba(0,0,0,0.09)", accent: "#171717" },
    { id: "merino-dark", label: "Merino Dark", mode: "Dark", bg: "#0c0e11", sidebar: "#111419", card: "#161b22", text: "#eef1f6", muted: "#8a94a6", border: "rgba(255,255,255,0.09)", accent: "#3485fa" },
    { id: "cobalt-foundry", label: "Cobalt Foundry", mode: "Dark", bg: "#10151c", sidebar: "#151c26", card: "#1b2431", text: "#e6edf7", muted: "#8c9bb0", border: "rgba(255,255,255,0.09)", accent: "#4fa8ff" },
    { id: "misty-forest", label: "Misty Forest", mode: "Dark", bg: "#131a16", sidebar: "#18211c", card: "#1e2923", text: "#e8f0e9", muted: "#8fa694", border: "rgba(255,255,255,0.09)", accent: "#9dc2a0" },
    { id: "charcoal-atelier", label: "Charcoal Atelier", mode: "Dark", bg: "#161616", sidebar: "#1d1c1b", card: "#242220", text: "#f0ece8", muted: "#9e968f", border: "rgba(255,255,255,0.09)", accent: "#e66543" },
    { id: "velvet-dusk", label: "Velvet Dusk", mode: "Dark", bg: "#171122", sidebar: "#1d162b", card: "#241b35", text: "#f0eaf8", muted: "#a494b8", border: "rgba(255,255,255,0.09)", accent: "#c9a1f0" },
    { id: "petrol-lagoon", label: "Petrol Lagoon", mode: "Dark", bg: "#0c1618", sidebar: "#111e21", card: "#17272b", text: "#e5f3f4", muted: "#82a4a8", border: "rgba(255,255,255,0.09)", accent: "#35d0c0" },
    { id: "ember-hollow", label: "Ember Hollow", mode: "Dark", bg: "#171210", sidebar: "#1f1815", card: "#281f1b", text: "#f4ebe6", muted: "#aa968c", border: "rgba(255,255,255,0.09)", accent: "#f0955c" },
    { id: "nocturne-rose", label: "Nocturne Rose", mode: "Dark", bg: "#191216", sidebar: "#21171d", card: "#2a1d24", text: "#f5eaf0", muted: "#ad90a0", border: "rgba(255,255,255,0.09)", accent: "#f27fa5" },
    { id: "static-noir", label: "Static Noir", mode: "Dark", bg: "#0a0a0a", sidebar: "#121212", card: "#1a1a1a", text: "#f2f2f2", muted: "#8c8c8c", border: "rgba(255,255,255,0.1)", accent: "#ff3b30" },
  ];

  const swatchContainer = document.getElementById("theme-swatches");
  const themePreview = document.getElementById("theme-preview");
  const themePreviewLabel = document.getElementById("theme-preview-label");

  if (swatchContainer && themePreview) {
    function applyPreviewTheme(theme) {
      themePreview.style.setProperty("--tp-bg", theme.bg);
      themePreview.style.setProperty("--tp-sidebar", theme.sidebar);
      themePreview.style.setProperty("--tp-card", theme.card);
      themePreview.style.setProperty("--tp-text", theme.text);
      themePreview.style.setProperty("--tp-muted", theme.muted);
      themePreview.style.setProperty("--tp-border", theme.border);
      themePreview.style.setProperty("--tp-accent", theme.accent);

      if (themePreviewLabel) {
        themePreviewLabel.textContent = theme.label;
      }

      swatchContainer.querySelectorAll(".theme-swatch").forEach(function (btn) {
        const active = btn.getAttribute("data-theme-id") === theme.id;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }

    const fragment = document.createDocumentFragment();
    APP_THEMES.forEach(function (theme) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-swatch";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");
      btn.setAttribute("data-theme-id", theme.id);

      btn.innerHTML =
        '<span class="theme-swatch__chip" aria-hidden="true">' +
          '<span class="theme-swatch__side" style="background:' + theme.sidebar + '"></span>' +
          '<span class="theme-swatch__bg" style="background:' + theme.bg + '">' +
            '<span class="theme-swatch__dot" style="background:' + theme.accent + '"></span>' +
          '</span>' +
        '</span>' +
        '<span class="theme-swatch__meta">' +
          '<span class="theme-swatch__name">' + theme.label + '</span>' +
          '<span class="theme-swatch__mode">' + theme.mode + '</span>' +
        '</span>';

      btn.addEventListener("click", function () {
        applyPreviewTheme(theme);
      });

      fragment.appendChild(btn);
    });

    swatchContainer.appendChild(fragment);
    applyPreviewTheme(APP_THEMES[1]); // Default preview to Merino Dark
  }

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }

  /* ---------------------------------------------------------------------- */
  /* Toast + clipboard                                                       */
  /* ---------------------------------------------------------------------- */

  const toast = document.getElementById("toast");
  let toastTimer = 0;

  function showToast(message) {
    if (!toast) {
      return;
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 1900);
  }

  const INSTALL_COMMAND = "npm install -g @im4all/personal-os-tui\npos";

  function legacyCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  const copyInstall = document.getElementById("copy-install");
  if (copyInstall) {
    const copyInstallText = copyInstall.querySelector(".code-window__copy-text");
    copyInstall.addEventListener("click", function () {
      copyText(INSTALL_COMMAND).then(function (ok) {
        if (!ok) {
          showToast("Copy failed — select and copy manually");
          return;
        }
        copyInstall.classList.add("is-copied");
        if (copyInstallText) {
          copyInstallText.textContent = "Copied";
        }
        showToast("Install commands copied to clipboard");
        window.setTimeout(function () {
          copyInstall.classList.remove("is-copied");
          if (copyInstallText) {
            copyInstallText.textContent = "Copy";
          }
        }, 1900);
      });
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Command palette                                                         */
  /* ---------------------------------------------------------------------- */

  const palette = document.getElementById("palette");
  const paletteBackdrop = document.getElementById("palette-backdrop");
  const paletteInput = document.getElementById("palette-input");
  const paletteList = document.getElementById("palette-list");
  const commandOpen = document.getElementById("command-open");
  const commandKey = document.getElementById("command-key");

  if (palette && paletteInput && paletteList && commandOpen) {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
    const RELEASES_URL = "https://github.com/im4aLL/personal-os/releases";

    if (commandKey) {
      commandKey.textContent = isMac ? "\u2318K" : "Ctrl K";
    }

    const ICONS = {
      home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
      layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
      image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
      palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
      shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
      terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
      smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
      cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
      moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
      github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    };

    function icon(name) {
      return (
        '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        (ICONS[name] || ICONS.home) +
        "</svg>"
      );
    }

    function resolve(value) {
      return typeof value === "function" ? value() : value;
    }

    function openUrl(url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }

    function scrollToSelector(selector) {
      const target = document.querySelector(selector);
      if (target) {
        target.scrollIntoView();
      }
    }

    const COMMANDS = [
      { id: "overview", group: "Navigate", title: "Overview", hint: "Back to top", icon: "home", keywords: "top hero start home", run: function () { window.scrollTo({ top: 0 }); } },
      { id: "screenshots", group: "Navigate", title: "Desktop Preview", hint: "Inspect all six modules", icon: "image", keywords: "screens preview gallery desktop", run: function () { scrollToSelector("#screenshots"); } },
      { id: "features", group: "Navigate", title: "Core Modules", hint: "Dashboard, Todo, Planner, Notes, Links, Work Log", icon: "layers", keywords: "modules features kanban gantt", run: function () { scrollToSelector("#features"); } },
      { id: "themes", group: "Navigate", title: "Themes (New in v1.6.0)", hint: "Preview 10 built-in color palettes", icon: "palette", keywords: "themes colors merino cobalt forest noir", run: function () { scrollToSelector("#themes"); } },
      { id: "local-first", group: "Navigate", title: "Local-first Architecture", hint: "SQLite + optional Turso sync", icon: "shield", keywords: "privacy offline sqlite turso tombstones", run: function () { scrollToSelector("#local-first"); } },
      { id: "terminal", group: "Navigate", title: "Terminal Client (TUI)", hint: "OpenTUI + React in your shell", icon: "terminal", keywords: "tui cli shell pos npm", run: function () { scrollToSelector("#terminal"); } },
      { id: "mobile", group: "Navigate", title: "Mobile Client", hint: "Flutter app for Android & iOS", icon: "smartphone", keywords: "android ios flutter apk phone", run: function () { scrollToSelector("#mobile"); } },
      { id: "tech", group: "Navigate", title: "Tech Stack & v1.6.0 Highlights", hint: "What it's built with & what's new", icon: "cpu", keywords: "tauri react flutter changelog release", run: function () { scrollToSelector("#tech"); } },
      {
        id: "theme",
        group: "Actions",
        title: function () { return root.getAttribute("data-theme") === "dark" ? "Switch site to light mode" : "Switch site to dark mode"; },
        hint: function () { return root.getAttribute("data-theme") === "dark" ? "Currently dark" : "Currently light"; },
        icon: function () { return root.getAttribute("data-theme") === "dark" ? "sun" : "moon"; },
        keywords: "theme dark light appearance toggle",
        run: toggleTheme,
      },
      { id: "download", group: "Actions", title: "Download v1.6.0 for desktop", hint: "macOS, Windows, and Linux", icon: "download", keywords: "install release desktop", run: function () { openUrl(RELEASES_URL); } },
      { id: "source", group: "Actions", title: "View source on GitHub", hint: "github.com/im4aLL/personal-os", icon: "github", keywords: "repo code source", run: function () { openUrl("https://github.com/im4aLL/personal-os"); } },
      {
        id: "copy-install",
        group: "Actions",
        title: "Copy terminal install command",
        hint: "npm install -g @im4all/personal-os-tui",
        icon: "copy",
        keywords: "clipboard npm pos install terminal",
        run: function () {
          copyText(INSTALL_COMMAND).then(function (ok) {
            showToast(ok ? "Install commands copied to clipboard" : "Copy failed — select and copy manually");
          });
        },
      },
    ];

    let results = [];
    let selectedIndex = 0;
    let lastFocused = null;
    let closeTimer = 0;

    function fuzzyMatch(query, text) {
      if (!query) {
        return { score: 0, indices: [] };
      }
      const haystack = text.toLowerCase();
      const direct = haystack.indexOf(query);
      if (direct !== -1) {
        const indices = [];
        for (let i = 0; i < query.length; i += 1) {
          indices.push(direct + i);
        }
        return { score: 200 - direct, indices: indices };
      }
      let cursor = 0;
      let score = 0;
      let previous = -1;
      const indices = [];
      for (let i = 0; i < query.length; i += 1) {
        const found = haystack.indexOf(query[i], cursor);
        if (found === -1) {
          return null;
        }
        indices.push(found);
        score += previous !== -1 && found - previous === 1 ? 8 : 1;
        previous = found;
        cursor = found + 1;
      }
      return { score: score - text.length * 0.01, indices: indices };
    }

    function scoreCommand(command, query) {
      const titleMatch = fuzzyMatch(query, resolve(command.title));
      if (titleMatch) {
        return { score: 1000 + titleMatch.score, indices: titleMatch.indices };
      }
      const keywords = (command.keywords || "").toLowerCase();
      const keywordIndex = keywords.indexOf(query);
      if (keywordIndex !== -1) {
        return { score: 100 - keywordIndex, indices: [] };
      }
      return null;
    }

    function getResults(query) {
      const normalized = query.trim().toLowerCase();
      const matches = [];
      COMMANDS.forEach(function (command, order) {
        if (!normalized) {
          matches.push({ command: command, order: order, score: 0, indices: [] });
          return;
        }
        const match = scoreCommand(command, normalized);
        if (match) {
          matches.push({ command: command, order: order, score: match.score, indices: match.indices });
        }
      });
      matches.sort(function (a, b) {
        return b.score !== a.score ? b.score - a.score : a.order - b.order;
      });
      return matches;
    }

    function highlight(text, indices) {
      const fragment = document.createDocumentFragment();
      if (!indices || indices.length === 0) {
        fragment.appendChild(document.createTextNode(text));
        return fragment;
      }
      const marked = {};
      indices.forEach(function (index) { marked[index] = true; });
      let runText = "";
      let runMarked = false;
      function flush() {
        if (!runText) return;
        if (runMarked) {
          const mark = document.createElement("mark");
          mark.textContent = runText;
          fragment.appendChild(mark);
        } else {
          fragment.appendChild(document.createTextNode(runText));
        }
        runText = "";
      }
      for (let i = 0; i < text.length; i += 1) {
        const isMarked = Boolean(marked[i]);
        if (isMarked !== runMarked && runText) flush();
        runMarked = isMarked;
        runText += text[i];
      }
      flush();
      return fragment;
    }

    function buildOption(command, index, indices) {
      const option = document.createElement("li");
      option.className = "palette__option";
      option.id = "palette-option-" + index;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");

      const iconWrap = document.createElement("span");
      iconWrap.className = "palette__option-icon";
      iconWrap.innerHTML = icon(resolve(command.icon));
      option.appendChild(iconWrap);

      const body = document.createElement("span");
      body.className = "palette__option-body";

      const title = document.createElement("span");
      title.className = "palette__option-title";
      title.appendChild(highlight(resolve(command.title), indices));
      body.appendChild(title);

      const hintText = resolve(command.hint);
      if (hintText) {
        const hint = document.createElement("span");
        hint.className = "palette__option-hint";
        hint.textContent = hintText;
        body.appendChild(hint);
      }

      option.appendChild(body);

      option.addEventListener("mousemove", function () {
        if (selectedIndex !== index) {
          selectedIndex = index;
          updateSelection();
        }
      });

      option.addEventListener("click", function () {
        runCommand(command);
      });

      return option;
    }

    function updateSelection() {
      const options = Array.from(paletteList.querySelectorAll(".palette__option"));
      if (options.length === 0) {
        paletteInput.setAttribute("aria-activedescendant", "");
        return;
      }
      if (selectedIndex < 0) selectedIndex = options.length - 1;
      if (selectedIndex >= options.length) selectedIndex = 0;

      options.forEach(function (option, index) {
        const active = index === selectedIndex;
        option.classList.toggle("is-selected", active);
        option.setAttribute("aria-selected", String(active));
      });

      const active = options[selectedIndex];
      paletteInput.setAttribute("aria-activedescendant", active.id);
      active.scrollIntoView({ block: "nearest" });
    }

    function render(query) {
      results = getResults(query);
      selectedIndex = 0;
      paletteList.innerHTML = "";

      if (results.length === 0) {
        const empty = document.createElement("li");
        empty.className = "palette__empty";
        empty.textContent = "No commands match \u201c" + query.trim() + "\u201d";
        paletteList.appendChild(empty);
        paletteInput.setAttribute("aria-activedescendant", "");
        return;
      }

      const seenGroups = {};
      const fragment = document.createDocumentFragment();
      results.forEach(function (result, index) {
        const group = result.command.group;
        if (!seenGroups[group]) {
          seenGroups[group] = true;
          const heading = document.createElement("li");
          heading.className = "palette__group";
          heading.setAttribute("role", "presentation");
          heading.textContent = group;
          fragment.appendChild(heading);
        }
        fragment.appendChild(buildOption(result.command, index, result.indices));
      });
      paletteList.appendChild(fragment);
      updateSelection();
    }

    function runCommand(command) {
      closePalette();
      command.run();
    }

    function openPalette() {
      if (!palette.hidden) return;
      lastFocused = document.activeElement;
      palette.hidden = false;
      paletteInput.value = "";
      render("");
      document.body.classList.add("palette-open");
      window.requestAnimationFrame(function () {
        palette.classList.add("is-open");
      });
      paletteInput.focus();
    }

    function closePalette() {
      if (palette.hidden) return;
      palette.classList.remove("is-open");
      document.body.classList.remove("palette-open");
      window.clearTimeout(closeTimer);
      if (prefersReducedMotion) {
        palette.hidden = true;
      } else {
        closeTimer = window.setTimeout(function () {
          palette.hidden = true;
        }, 200);
      }
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
    }

    function isTypingTarget(target) {
      if (!target || !target.tagName) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable === true;
    }

    commandOpen.addEventListener("click", openPalette);
    if (paletteBackdrop) {
      paletteBackdrop.addEventListener("click", closePalette);
    }

    paletteInput.addEventListener("input", function () {
      render(paletteInput.value);
    });

    paletteInput.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        selectedIndex += 1;
        updateSelection();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        selectedIndex -= 1;
        updateSelection();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (results[selectedIndex]) runCommand(results[selectedIndex].command);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePalette();
      }
    });

    document.addEventListener("keydown", function (event) {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        if (palette.hidden) openPalette();
        else closePalette();
        return;
      }
      if (key === "/" && palette.hidden && !isTypingTarget(event.target)) {
        event.preventDefault();
        openPalette();
      }
    });
  }
})();
