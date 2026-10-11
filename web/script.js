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

  function toggleTheme() {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setTheme(next);
  }

  if (themeToggle) {
    themeToggle.addEventListener("click", toggleTheme);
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
      if (window.innerWidth > 1120) {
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
    } catch (error) {
      ok = false;
    }

    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return legacyCopy(text);
        }
      );
    }

    return Promise.resolve(legacyCopy(text));
  }

  const copyInstall = document.getElementById("copy-install");

  if (copyInstall) {
    const copyInstallText = copyInstall.querySelector(".terminal__window-copy-text");

    copyInstall.addEventListener("click", function () {
      copyText(INSTALL_COMMAND).then(function (ok) {
        if (!ok) {
          showToast("Copy failed - select and copy manually");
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
        '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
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

    function scrollToTop() {
      window.scrollTo({ top: 0 });
    }

    const COMMANDS = [
      { id: "overview", group: "Navigate", title: "Overview", hint: "Back to the top of the page", icon: "home", keywords: "top hero start home", run: scrollToTop },
      { id: "features", group: "Navigate", title: "Features", hint: "The six modules in one window", icon: "layers", keywords: "modules dashboard todo notes links", run: function () { scrollToSelector("#features"); } },
      { id: "screenshots", group: "Navigate", title: "Screenshots", hint: "Real screens from the app", icon: "image", keywords: "screens preview gallery", run: function () { scrollToSelector("#screenshots"); } },
      { id: "local-first", group: "Navigate", title: "Local-first", hint: "Your data stays yours", icon: "shield", keywords: "privacy offline sqlite private", run: function () { scrollToSelector("#local-first"); } },
      { id: "terminal", group: "Navigate", title: "Terminal app", hint: "The same Personal OS in your terminal", icon: "terminal", keywords: "tui cli shell command prompt", run: function () { scrollToSelector("#terminal"); } },
      { id: "mobile", group: "Navigate", title: "Mobile app", hint: "Android and iOS", icon: "smartphone", keywords: "android ios flutter phone", run: function () { scrollToSelector("#mobile"); } },
      { id: "tech", group: "Navigate", title: "Tech stack", hint: "What it is built with", icon: "cpu", keywords: "tauri react flutter sqlite turso", run: function () { scrollToSelector("#tech"); } },
      {
        id: "theme",
        group: "Actions",
        title: function () {
          return root.getAttribute("data-theme") === "dark" ? "Switch to light theme" : "Switch to dark theme";
        },
        hint: function () {
          return root.getAttribute("data-theme") === "dark" ? "Currently dark" : "Currently light";
        },
        icon: function () {
          return root.getAttribute("data-theme") === "dark" ? "sun" : "moon";
        },
        keywords: "theme dark light appearance toggle mode",
        run: toggleTheme,
      },
      { id: "download", group: "Actions", title: "Download for desktop", hint: "macOS, Windows, and Linux", icon: "download", keywords: "install release desktop app", run: function () { openUrl(RELEASES_URL); } },
      { id: "source", group: "Actions", title: "View source on GitHub", hint: "github.com/im4aLL/personal-os", icon: "github", keywords: "repo code source", run: function () { openUrl("https://github.com/im4aLL/personal-os"); } },
      { id: "tui-source", group: "Actions", title: "Terminal app on GitHub", hint: "github.com/im4aLL/personal-os-tui", icon: "terminal", keywords: "tui repo source cli", run: function () { openUrl("https://github.com/im4aLL/personal-os-tui"); } },
      { id: "mobile-source", group: "Actions", title: "Mobile app on GitHub", hint: "github.com/im4aLL/personal-os-flutter", icon: "smartphone", keywords: "flutter mobile repo source", run: function () { openUrl("https://github.com/im4aLL/personal-os-flutter"); } },
      {
        id: "copy-install",
        group: "Actions",
        title: "Copy terminal install command",
        hint: "npm install -g @im4all/personal-os-tui",
        icon: "copy",
        keywords: "clipboard npm pos install terminal",
        run: function () {
          copyText(INSTALL_COMMAND).then(function (ok) {
            showToast(ok ? "Install commands copied to clipboard" : "Copy failed - select and copy manually");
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
        if (b.score !== a.score) {
          return b.score - a.score;
        }

        return a.order - b.order;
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

      indices.forEach(function (index) {
        marked[index] = true;
      });

      let runText = "";
      let runMarked = false;

      function flush() {
        if (!runText) {
          return;
        }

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

        if (isMarked !== runMarked && runText) {
          flush();
        }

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

      if (selectedIndex < 0) {
        selectedIndex = options.length - 1;
      }

      if (selectedIndex >= options.length) {
        selectedIndex = 0;
      }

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
      if (!palette.hidden) {
        return;
      }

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
      if (palette.hidden) {
        return;
      }

      palette.classList.remove("is-open");
      document.body.classList.remove("palette-open");
      window.clearTimeout(closeTimer);

      if (prefersReducedMotion) {
        palette.hidden = true;
      } else {
        closeTimer = window.setTimeout(function () {
          palette.hidden = true;
        }, 220);
      }

      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
    }

    function isTypingTarget(target) {
      if (!target || !target.tagName) {
        return false;
      }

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
      } else if (event.key === "Home") {
        event.preventDefault();
        selectedIndex = 0;
        updateSelection();
      } else if (event.key === "End") {
        event.preventDefault();
        selectedIndex = results.length - 1;
        updateSelection();
      } else if (event.key === "Enter") {
        event.preventDefault();

        if (results[selectedIndex]) {
          runCommand(results[selectedIndex].command);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closePalette();
      } else if (event.key === "Tab") {
        event.preventDefault();
      }
    });

    document.addEventListener("keydown", function (event) {
      const key = event.key.toLowerCase();

      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();

        if (palette.hidden) {
          openPalette();
        } else {
          closePalette();
        }

        return;
      }

      if (key === "/" && palette.hidden && !isTypingTarget(event.target)) {
        event.preventDefault();
        openPalette();
      }
    });
  }
})();
