(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "personal-os-theme";
  var RELEASES_URL = "https://github.com/im4aLL/personal-os/releases";
  var INSTALL_COMMAND = "npm install -g @im4all/personal-os-tui\npos";

  /* ---------------------------------------------------------------------- */
  /* Light / Dark theme                                                      */
  /* ---------------------------------------------------------------------- */

  var themeToggles = document.querySelectorAll(".js-theme-toggle");

  function getPreferredTheme() {
    var stored = null;

    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch (error) {
      stored = null;
    }

    if (stored === "dark" || stored === "light") {
      return stored;
    }

    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function setTheme(theme, persist) {
    root.setAttribute("data-theme", theme);

    themeToggles.forEach(function (button) {
      button.setAttribute("aria-pressed", String(theme === "dark"));
    });

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch (error) {
        return;
      }
    }
  }

  function toggleTheme() {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setTheme(next, true);
  }

  setTheme(getPreferredTheme(), false);

  themeToggles.forEach(function (button) {
    button.addEventListener("click", toggleTheme);
  });

  /* ---------------------------------------------------------------------- */
  /* Mobile navigation                                                       */
  /* ---------------------------------------------------------------------- */

  var navToggle = document.querySelector(".js-nav-toggle");
  var siteNav = document.getElementById("site-nav");

  function setNavOpen(isOpen) {
    if (!navToggle || !siteNav) {
      return;
    }

    siteNav.classList.toggle("is--open", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
  }

  if (navToggle && siteNav) {
    navToggle.addEventListener("click", function () {
      setNavOpen(navToggle.getAttribute("aria-expanded") !== "true");
    });

    siteNav.addEventListener("click", function (event) {
      if (event.target instanceof Element && event.target.closest("a")) {
        setNavOpen(false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && siteNav.classList.contains("is--open")) {
        setNavOpen(false);
      }
    });

    var desktopQuery = window.matchMedia("(min-width: 64rem)");
    var handleDesktop = function (event) {
      if (event.matches) {
        setNavOpen(false);
      }
    };

    if (desktopQuery.addEventListener) {
      desktopQuery.addEventListener("change", handleDesktop);
    } else if (desktopQuery.addListener) {
      desktopQuery.addListener(handleDesktop);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Module preview galleries                                                */
  /* ---------------------------------------------------------------------- */

  function initGallery(tabs) {
    var gallery = tabs.getAttribute("data-gallery");

    if (!gallery) {
      return;
    }

    var image = document.querySelector('[data-gallery-image="' + gallery + '"]');
    var caption = document.querySelector('[data-gallery-caption="' + gallery + '"]');
    var tabButtons = Array.prototype.slice.call(tabs.querySelectorAll(".js-tab"));

    if (!image || !caption || tabButtons.length === 0) {
      return;
    }

    function selectTab(tab) {
      tabButtons.forEach(function (button) {
        var active = button === tab;
        button.classList.toggle("is--active", active);
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });

      var src = tab.getAttribute("data-src");
      var alt = tab.getAttribute("data-alt");
      var captionText = tab.getAttribute("data-caption");

      if (src) {
        image.setAttribute("src", src);
      }

      if (alt) {
        image.setAttribute("alt", alt);
      }

      if (captionText) {
        caption.textContent = captionText;
      }
    }

    tabButtons.forEach(function (button, index) {
      button.addEventListener("click", function () {
        selectTab(button);
      });

      button.addEventListener("keydown", function (event) {
        var nextIndex = -1;

        if (event.key === "ArrowRight") {
          nextIndex = (index + 1) % tabButtons.length;
        } else if (event.key === "ArrowLeft") {
          nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = tabButtons.length - 1;
        }

        if (nextIndex >= 0) {
          event.preventDefault();
          var next = tabButtons[nextIndex];
          next.focus();
          selectTab(next);
        }
      });
    });

    var initial = tabs.querySelector('.js-tab[aria-selected="true"]') || tabButtons[0];
    selectTab(initial);
  }

  document.querySelectorAll(".js-tabs").forEach(initGallery);

  /* ---------------------------------------------------------------------- */
  /* Interactive 10-theme showcase (mirrors src/lib/themes.ts)               */
  /* ---------------------------------------------------------------------- */

  var APP_THEMES = [
    { id: "default", label: "Default", mode: "Light & Dark", bg: "#ffffff", sidebar: "#f5f5f5", card: "#fafafa", text: "#171717", muted: "#737373", border: "rgba(0,0,0,0.09)", accent: "#171717" },
    { id: "merino-dark", label: "Merino Dark", mode: "Dark", bg: "#0c0e11", sidebar: "#111419", card: "#161b22", text: "#eef1f6", muted: "#8a94a6", border: "rgba(255,255,255,0.09)", accent: "#3485fa" },
    { id: "cobalt-foundry", label: "Cobalt Foundry", mode: "Dark", bg: "#10151c", sidebar: "#151c26", card: "#1b2431", text: "#e6edf7", muted: "#8c9bb0", border: "rgba(255,255,255,0.09)", accent: "#4fa8ff" },
    { id: "misty-forest", label: "Misty Forest", mode: "Dark", bg: "#131a16", sidebar: "#18211c", card: "#1e2923", text: "#e8f0e9", muted: "#8fa694", border: "rgba(255,255,255,0.09)", accent: "#9dc2a0" },
    { id: "charcoal-atelier", label: "Charcoal Atelier", mode: "Dark", bg: "#161616", sidebar: "#1d1c1b", card: "#242220", text: "#f0ece8", muted: "#9e968f", border: "rgba(255,255,255,0.09)", accent: "#e66543" },
    { id: "velvet-dusk", label: "Velvet Dusk", mode: "Dark", bg: "#171122", sidebar: "#1d162b", card: "#241b35", text: "#f0eaf8", muted: "#a494b8", border: "rgba(255,255,255,0.09)", accent: "#c9a1f0" },
    { id: "petrol-lagoon", label: "Petrol Lagoon", mode: "Dark", bg: "#0c1618", sidebar: "#111e21", card: "#17272b", text: "#e5f3f4", muted: "#82a4a8", border: "rgba(255,255,255,0.09)", accent: "#35d0c0" },
    { id: "ember-hollow", label: "Ember Hollow", mode: "Dark", bg: "#171210", sidebar: "#1f1815", card: "#281f1b", text: "#f4ebe6", muted: "#aa968c", border: "rgba(255,255,255,0.09)", accent: "#f0955c" },
    { id: "nocturne-rose", label: "Nocturne Rose", mode: "Dark", bg: "#191216", sidebar: "#21171d", card: "#2a1d24", text: "#f5eaf0", muted: "#ad90a0", border: "rgba(255,255,255,0.09)", accent: "#f27fa5" },
    { id: "static-noir", label: "Static Noir", mode: "Dark", bg: "#0a0a0a", sidebar: "#121212", card: "#1a1a1a", text: "#f2f2f2", muted: "#8c8c8c", border: "rgba(255,255,255,0.1)", accent: "#ff3b30" }
  ];

  var swatchContainer = document.querySelector(".js-theme-swatches");
  var preview = document.querySelector(".js-theme-preview");
  var previewLabel = document.querySelector(".js-theme-preview-label");

  if (swatchContainer && preview) {
    function getSwatchButtons() {
      return Array.prototype.slice.call(swatchContainer.querySelectorAll(".themes__swatch"));
    }

    function applyPreviewTheme(theme) {
      preview.style.setProperty("--tp-bg", theme.bg);
      preview.style.setProperty("--tp-sidebar", theme.sidebar);
      preview.style.setProperty("--tp-card", theme.card);
      preview.style.setProperty("--tp-text", theme.text);
      preview.style.setProperty("--tp-muted", theme.muted);
      preview.style.setProperty("--tp-border", theme.border);
      preview.style.setProperty("--tp-accent", theme.accent);

      if (previewLabel) {
        previewLabel.textContent = theme.label;
      }

      getSwatchButtons().forEach(function (button) {
        var active = button.getAttribute("data-theme-id") === theme.id;
        button.classList.toggle("is--active", active);
        button.setAttribute("aria-checked", String(active));
        button.tabIndex = active ? 0 : -1;
      });
    }

    function moveSwatchFocus(theme, offset) {
      var buttons = getSwatchButtons();
      var currentIndex = buttons.findIndex(function (button) {
        return button.getAttribute("data-theme-id") === theme.id;
      });
      var next = buttons[(currentIndex + offset + buttons.length) % buttons.length];

      if (next) {
        applyPreviewTheme(APP_THEMES.find(function (item) {
          return item.id === next.getAttribute("data-theme-id");
        }));
        next.focus();
      }
    }

    APP_THEMES.forEach(function (theme) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "themes__swatch";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", "false");
      button.setAttribute("data-theme-id", theme.id);
      button.title = theme.mode;
      button.style.setProperty("--swatch-bg", theme.bg);
      button.style.setProperty("--swatch-sidebar", theme.sidebar);
      button.style.setProperty("--swatch-accent", theme.accent);

      var chip = document.createElement("span");
      chip.className = "themes__swatch-chip";
      chip.setAttribute("aria-hidden", "true");

      var dot = document.createElement("span");
      dot.className = "themes__swatch-dot";
      chip.appendChild(dot);

      var name = document.createElement("span");
      name.className = "themes__swatch-name";
      name.textContent = theme.label;

      button.appendChild(chip);
      button.appendChild(name);

      button.addEventListener("click", function () {
        applyPreviewTheme(theme);
      });

      button.addEventListener("keydown", function (event) {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          moveSwatchFocus(theme, 1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          moveSwatchFocus(theme, -1);
        }
      });

      swatchContainer.appendChild(button);
    });

    applyPreviewTheme(APP_THEMES[1]);
  }

  /* ---------------------------------------------------------------------- */
  /* Footer year                                                             */
  /* ---------------------------------------------------------------------- */

  document.querySelectorAll(".js-footer-year").forEach(function (element) {
    element.textContent = String(new Date().getFullYear());
  });

  /* ---------------------------------------------------------------------- */
  /* Toast and clipboard                                                     */
  /* ---------------------------------------------------------------------- */

  var toast = document.getElementById("toast");
  var toastTimer = 0;

  function showToast(message) {
    if (!toast) {
      return;
    }

    toast.textContent = message;
    toast.classList.add("is--visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is--visible");
    }, 1900);
  }

  function legacyCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    var ok = false;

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

  document.querySelectorAll(".js-copy-install").forEach(function (button) {
    var textElement = button.querySelector(".js-copy-text");

    button.addEventListener("click", function () {
      copyText(INSTALL_COMMAND).then(function (ok) {
        if (!ok) {
          showToast("Copy failed - select and copy manually");
          return;
        }

        button.classList.add("is--copied");

        if (textElement) {
          textElement.textContent = "Copied";
        }

        showToast("Install commands copied to clipboard");

        window.setTimeout(function () {
          button.classList.remove("is--copied");

          if (textElement) {
            textElement.textContent = "Copy";
          }
        }, 1900);
      });
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Command palette                                                         */
  /* ---------------------------------------------------------------------- */

  var palette = document.getElementById("palette");
  var paletteBackdrop = document.getElementById("palette-backdrop");
  var paletteInput = document.getElementById("palette-input");
  var paletteList = document.getElementById("palette-list");
  var commandOpen = document.querySelector(".js-command-open");
  var commandKeys = document.querySelectorAll(".js-command-key");

  if (palette && paletteInput && paletteList && commandOpen) {
    var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

    commandKeys.forEach(function (keyElement) {
      keyElement.textContent = isMac ? "\u2318K" : "Ctrl K";
    });

    function resolve(value) {
      return typeof value === "function" ? value() : value;
    }

    function openUrl(url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }

    function scrollToId(id) {
      var target = document.getElementById(id);

      if (target) {
        target.scrollIntoView();
      }
    }

    var COMMANDS = [
      { group: "Navigate", title: "Overview", hint: "Back to top", keywords: "top hero start home", run: function () { window.scrollTo({ top: 0 }); } },
      { group: "Navigate", title: "Desktop preview", hint: "Inspect all six modules", keywords: "screens preview gallery desktop", run: function () { scrollToId("screenshots"); } },
      { group: "Navigate", title: "Core modules", hint: "Dashboard, Todo, Planner, Notes, Links, Work Log", keywords: "modules features kanban gantt", run: function () { scrollToId("features"); } },
      { group: "Navigate", title: "Themes", hint: "Preview 10 built-in color palettes", keywords: "themes colors merino cobalt forest noir", run: function () { scrollToId("themes"); } },
      { group: "Navigate", title: "Local-first architecture", hint: "SQLite and optional Turso sync", keywords: "privacy offline sqlite turso tombstones", run: function () { scrollToId("local-first"); } },
      { group: "Navigate", title: "Terminal client (TUI)", hint: "OpenTUI and React in your shell", keywords: "tui cli shell pos npm", run: function () { scrollToId("terminal"); } },
      { group: "Navigate", title: "Mobile client", hint: "Flutter app for Android and iOS", keywords: "android ios flutter apk phone", run: function () { scrollToId("mobile"); } },
      { group: "Navigate", title: "Tech stack", hint: "What it's built with", keywords: "tauri react flutter stack tools", run: function () { scrollToId("tech"); } },
      {
        group: "Action",
        title: function () { return root.getAttribute("data-theme") === "dark" ? "Switch site to light mode" : "Switch site to dark mode"; },
        hint: function () { return root.getAttribute("data-theme") === "dark" ? "Currently dark" : "Currently light"; },
        keywords: "theme dark light appearance toggle",
        run: toggleTheme
      },
      { group: "Action", title: "Download for desktop", hint: "macOS, Windows, and Linux", keywords: "install release desktop", run: function () { openUrl(RELEASES_URL); } },
      { group: "Action", title: "View source on GitHub", hint: "github.com/im4aLL/personal-os", keywords: "repo code source", run: function () { openUrl("https://github.com/im4aLL/personal-os"); } },
      {
        group: "Action",
        title: "Copy terminal install command",
        hint: "npm install -g @im4all/personal-os-tui",
        keywords: "clipboard npm pos install terminal",
        run: function () {
          copyText(INSTALL_COMMAND).then(function (ok) {
            showToast(ok ? "Install commands copied to clipboard" : "Copy failed - select and copy manually");
          });
        }
      }
    ];

    var results = [];
    var selectedIndex = 0;
    var lastFocused = null;

    function matchesQuery(command, query) {
      if (!query) {
        return true;
      }

      var haystack = (
        resolve(command.title) + " " +
        resolve(command.hint) + " " +
        (command.keywords || "")
      ).toLowerCase();

      return query.split(/\s+/).every(function (token) {
        return haystack.indexOf(token) !== -1;
      });
    }

    function updateSelection() {
      var items = Array.prototype.slice.call(paletteList.querySelectorAll(".palette__item"));

      if (items.length === 0) {
        paletteInput.setAttribute("aria-activedescendant", "");
        return;
      }

      if (selectedIndex < 0) {
        selectedIndex = items.length - 1;
      }

      if (selectedIndex >= items.length) {
        selectedIndex = 0;
      }

      items.forEach(function (item, index) {
        var active = index === selectedIndex;
        item.classList.toggle("is--active", active);
        item.setAttribute("aria-selected", String(active));

        if (active) {
          paletteInput.setAttribute("aria-activedescendant", item.id);
          item.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function renderPalette(query) {
      var normalized = query.trim().toLowerCase();
      results = COMMANDS.filter(function (command) {
        return matchesQuery(command, normalized);
      });
      selectedIndex = 0;
      paletteList.textContent = "";

      if (results.length === 0) {
        var empty = document.createElement("div");
        empty.className = "palette__empty";
        empty.textContent = 'No commands match "' + query.trim() + '"';
        paletteList.appendChild(empty);
        paletteInput.setAttribute("aria-activedescendant", "");
        return;
      }

      results.forEach(function (command, index) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "palette__item";
        item.id = "palette-option-" + index;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", "false");

        var title = document.createElement("span");
        title.textContent = resolve(command.title);

        var kind = document.createElement("span");
        kind.className = "palette__item-kind";
        kind.textContent = command.group;

        item.appendChild(title);
        item.appendChild(kind);

        item.addEventListener("mousemove", function () {
          if (selectedIndex !== index) {
            selectedIndex = index;
            updateSelection();
          }
        });

        item.addEventListener("click", function () {
          runCommand(command);
        });

        paletteList.appendChild(item);
      });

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
      renderPalette("");
      document.body.style.overflow = "hidden";
      paletteInput.focus();
    }

    function closePalette() {
      if (palette.hidden) {
        return;
      }

      palette.hidden = true;
      document.body.style.overflow = "";

      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
    }

    commandOpen.addEventListener("click", openPalette);

    if (paletteBackdrop) {
      paletteBackdrop.addEventListener("click", closePalette);
    }

    paletteInput.addEventListener("input", function () {
      renderPalette(paletteInput.value);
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

        if (results[selectedIndex]) {
          runCommand(results[selectedIndex]);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        closePalette();
      }
    });

    document.addEventListener("keydown", function (event) {
      var key = event.key.toLowerCase();

      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();

        if (palette.hidden) {
          openPalette();
        } else {
          closePalette();
        }

        return;
      }

      if (event.key === "Escape" && !palette.hidden) {
        closePalette();
      }
    });
  }
})();
