/* =========================================================
   VNmessenger UI toolkit  (js/ui.js)

   Loaded BEFORE app.js / upgrade.js. Replaces every native
   browser dialog the app used to rely on:

     confirm()          ->  VNUI.confirm({...})   (Promise<boolean>)
     prompt("choose")   ->  VNUI.sheet({...})     (bottom sheet)
     emoji prompt()     ->  VNUI.emojiPanel(...)  (real picker)

   plus one shared floating-layer helper, VNUI.popover(), used by
   the reaction picker, the "more" menu and the emoji panel.

   Why a body-level popover instead of an absolutely positioned
   child of the message bubble: every .message-row gets
   `content-visibility:auto` once a chat has settled, which implies
   paint containment -- anything that overflows the row's own box
   (like a reaction picker opening above a one-line message) is
   silently clipped. A fixed-position layer on <body> can't be
   clipped, and is clamped to the viewport so it can never run off
   an edge either.
========================================================= */

(function (global) {
  "use strict";

  const VNUI = (global.VNUI = global.VNUI || {});

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  const prefersReducedMotion = () =>
    !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* -------------------------------------------------------
     Shared overlay plumbing (used by confirm + sheet)
  ------------------------------------------------------- */

  let overlayStack = 0;

  function lockScroll(on) {
    overlayStack = Math.max(0, overlayStack + (on ? 1 : -1));
    document.documentElement.classList.toggle("vn-overlay-open", overlayStack > 0);
  }

  function focusables(root) {
    return Array.from(
      root.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((n) => n.offsetParent !== null || n === document.activeElement);
  }

  /**
   * Mounts `card` inside a fresh full-screen overlay and animates it in.
   * Returns { close(value) }. `onClosed(value)` fires after the exit
   * animation, once. Escape / backdrop tap call close(dismissValue).
   */
  function mountOverlay(card, { mode, dismissValue, onClosed, initialFocus }) {
    const previouslyFocused = document.activeElement;

    // Any open popover would sit under the overlay; close it first.
    VNUI.closePopover();

    const overlay = el("div", "vn-overlay vn-overlay-" + mode);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    lockScroll(true);

    let closed = false;

    const finish = (value) => {
      overlay.remove();
      lockScroll(false);
      if (previouslyFocused && previouslyFocused.focus) {
        try {
          previouslyFocused.focus({ preventScroll: true });
        } catch (_) {}
      }
      if (onClosed) onClosed(value);
    };

    const close = (value) => {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.classList.remove("show");
      overlay.classList.add("leaving");

      if (prefersReducedMotion()) {
        finish(value);
        return;
      }

      let done = false;
      const once = () => {
        if (done) return;
        done = true;
        finish(value);
      };
      card.addEventListener("transitionend", once, { once: true });
      setTimeout(once, 260); // safety net if transitionend never fires
    };

    function onKey(e) {
      if (e.key === "Escape") {
        // Swallow it so app.js's generic "Escape closes .modal" handler
        // (and the selection-mode handler) don't also react to it.
        e.preventDefault();
        e.stopImmediatePropagation();
        close(dismissValue);
        return;
      }
      if (e.key === "Tab") {
        const nodes = focusables(card);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey, true);

    overlay.addEventListener("pointerdown", (e) => {
      if (e.target === overlay) {
        e.preventDefault();
        close(dismissValue);
      }
    });

    // Two frames so the initial (hidden) styles are committed and the
    // transition actually runs.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        overlay.classList.add("show");
        const target = initialFocus ? initialFocus() : null;
        if (target && target.focus) {
          try {
            target.focus({ preventScroll: true });
          } catch (_) {}
        }
      })
    );

    return { close, overlay };
  }

  /* -------------------------------------------------------
     confirm()
  ------------------------------------------------------- */

  let activeConfirm = null;

  const CONFIRM_ICONS = {
    danger:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  /**
   * Styled replacement for window.confirm().
   *   await VNUI.confirm({
   *     title: "Unsend message?",
   *     message: "It will be removed for everyone.",
   *     confirmText: "Unsend",
   *     danger: true,
   *   })  ->  true | false
   */
  VNUI.confirm = function (opts) {
    opts = opts || {};

    // Only one confirm at a time: a newer one supersedes (cancels) the older.
    if (activeConfirm) activeConfirm.close(false);

    return new Promise((resolve) => {
      const card = el("div", "vn-dialog-card");
      card.setAttribute("role", "alertdialog");
      card.setAttribute("aria-modal", "true");

      const titleId = "vnDlgTitle" + Date.now();
      const msgId = "vnDlgMsg" + Date.now();
      card.setAttribute("aria-labelledby", titleId);

      const icon = el("div", "vn-dialog-icon" + (opts.danger ? " danger" : ""));
      icon.innerHTML = opts.danger ? CONFIRM_ICONS.danger : CONFIRM_ICONS.info;
      card.appendChild(icon);

      const title = el("h2", "vn-dialog-title", opts.title || "Are you sure?");
      title.id = titleId;
      card.appendChild(title);

      if (opts.message) {
        const msg = el("p", "vn-dialog-message", opts.message);
        msg.id = msgId;
        card.setAttribute("aria-describedby", msgId);
        card.appendChild(msg);
      }

      const actions = el("div", "vn-dialog-actions");
      const cancelBtn = el("button", "vn-btn vn-btn-ghost", opts.cancelText || "Cancel");
      cancelBtn.type = "button";
      const okBtn = el(
        "button",
        "vn-btn " + (opts.danger ? "vn-btn-danger" : "vn-btn-primary"),
        opts.confirmText || "OK"
      );
      okBtn.type = "button";
      if (!opts.hideCancel) actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      card.appendChild(actions);

      const handle = mountOverlay(card, {
        mode: "dialog",
        dismissValue: false,
        // Destructive actions default focus to Cancel so a stray Enter
        // key can't confirm them.
        initialFocus: () => (opts.danger ? cancelBtn : okBtn),
        onClosed: (value) => {
          if (activeConfirm === api) activeConfirm = null;
          resolve(!!value);
        },
      });

      const api = { close: handle.close };
      activeConfirm = api;

      cancelBtn.onclick = () => handle.close(false);
      okBtn.onclick = () => handle.close(true);
    });
  };

  /**
   * Text-entry dialog (replaces the browser prompt() box).
   *   await VNUI.prompt({ title, message?, value?, placeholder?, confirmText?, maxLength? })
   *   -> string (may be empty) | null if cancelled
   */
  VNUI.prompt = function (opts) {
    opts = opts || {};
    if (activeConfirm) activeConfirm.close(false);
    return new Promise((resolve) => {
      const card = el("div", "vn-dialog-card");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      const titleId = "vnDlgTitle" + Date.now();
      card.setAttribute("aria-labelledby", titleId);
      const title = el("h2", "vn-dialog-title", opts.title || "Enter a value");
      title.id = titleId;
      card.appendChild(title);
      if (opts.message) card.appendChild(el("p", "vn-dialog-message", opts.message));
      const input = el("input", "vn-dialog-input");
      input.type = "text";
      input.value = opts.value || "";
      input.placeholder = opts.placeholder || "";
      input.maxLength = opts.maxLength || 80;
      input.setAttribute("aria-labelledby", titleId);
      input.autocomplete = "off";
      card.appendChild(input);
      const actions = el("div", "vn-dialog-actions");
      const cancelBtn = el("button", "vn-btn vn-btn-ghost", opts.cancelText || "Cancel");
      cancelBtn.type = "button";
      const okBtn = el("button", "vn-btn vn-btn-primary", opts.confirmText || "OK");
      okBtn.type = "button";
      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      card.appendChild(actions);
      const handle = mountOverlay(card, {
        mode: "dialog",
        dismissValue: null,
        initialFocus: () => input,
        onClosed: (value) => {
          if (activeConfirm === api) activeConfirm = null;
          resolve(typeof value === "string" ? value : null);
        },
      });
      const api = { close: handle.close };
      activeConfirm = api;
      cancelBtn.onclick = () => handle.close(null);
      okBtn.onclick = () => handle.close(input.value.trim());
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); handle.close(input.value.trim()); }
      });
    });
  };

  /* -------------------------------------------------------
     Bottom sheet
  ------------------------------------------------------- */

  /**
   * Generic bottom sheet. Either pass `items` (simple list of choices)
   * or a `render(body, done)` callback for custom content.
   *   items: [{ label, sub?, value, danger? }]
   * Resolves with the chosen item's value, or with `null` if dismissed.
   */
  VNUI.sheet = function (opts) {
    opts = opts || {};

    return new Promise((resolve) => {
      const card = el("div", "vn-sheet-card");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");

      card.appendChild(el("div", "vn-sheet-grabber"));

      if (opts.title) {
        const header = el("div", "vn-sheet-header");
        header.appendChild(el("div", "vn-sheet-title", opts.title));
        const closeBtn = el("button", "close", "×");
        closeBtn.type = "button";
        closeBtn.setAttribute("aria-label", "Close");
        closeBtn.onclick = () => handle.close(null);
        header.appendChild(closeBtn);
        card.appendChild(header);
      }

      const body = el("div", "vn-sheet-body");
      card.appendChild(body);

      let handle;
      const done = (value) => handle.close(value === undefined ? null : value);

      if (typeof opts.render === "function") {
        opts.render(body, done);
      } else {
        for (const item of opts.items || []) {
          const btn = el("button", "vn-sheet-item" + (item.danger ? " danger" : ""));
          btn.type = "button";
          btn.appendChild(el("span", "vn-sheet-item-label", item.label));
          if (item.sub) btn.appendChild(el("span", "vn-sheet-item-sub", item.sub));
          btn.onclick = () => done(item.value);
          body.appendChild(btn);
        }
      }

      handle = mountOverlay(card, {
        mode: "sheet",
        dismissValue: null,
        onClosed: (value) => resolve(value === undefined ? null : value),
      });
    });
  };

  /* -------------------------------------------------------
     Popover (fixed layer on <body>, clamped to the viewport)
  ------------------------------------------------------- */

  let activePopover = null;

  function viewportSize() {
    const vv = global.visualViewport;
    return {
      w: document.documentElement.clientWidth || global.innerWidth,
      h: (vv && vv.height) || global.innerHeight,
    };
  }

  /**
   * Opens `content` in a floating layer next to `anchor`.
   *   opts.key        string id (VNUI.isPopoverOpen(key))
   *   opts.placement  "top" | "bottom"   (auto-flips if there's no room)
   *   opts.align      "start" | "center" | "end"
   *   opts.ignore     elements whose pointerdown must NOT dismiss the popover
   *                   (normally the anchor itself, so its own click can toggle)
   *   opts.onClose    called exactly once when the popover goes away
   * Only one popover exists at a time.
   */
  VNUI.popover = function (anchor, content, opts) {
    opts = opts || {};
    VNUI.closePopover();

    const layer = el("div", "vn-popover" + (opts.className ? " " + opts.className : ""));
    layer.appendChild(content);
    document.body.appendChild(layer);

    const ignore = [layer].concat(opts.ignore || []);
    let closed = false;

    function place() {
      if (!anchor.isConnected) {
        close();
        return;
      }
      const a = anchor.getBoundingClientRect();
      const { w: vw, h: vh } = viewportSize();
      const w = layer.offsetWidth;
      const h = layer.offsetHeight;
      const M = 8;
      const gap = 8;

      let placement = opts.placement || "top";
      const above = a.top - M;
      const below = vh - a.bottom - M;
      if (placement === "top" && h + gap > above && below > above) placement = "bottom";
      else if (placement === "bottom" && h + gap > below && above > below) placement = "top";

      let top = placement === "top" ? a.top - h - gap : a.bottom + gap;
      top = clamp(top, M, Math.max(M, vh - h - M));

      const align = opts.align || "center";
      let left =
        align === "end" ? a.right - w : align === "start" ? a.left : a.left + a.width / 2 - w / 2;
      left = clamp(left, M, Math.max(M, vw - w - M));

      layer.style.left = left + "px";
      layer.style.top = top + "px";
      layer.style.transformOrigin =
        clamp(a.left + a.width / 2 - left, 0, w) + "px " + (placement === "top" ? "100%" : "0%");
      layer.dataset.placement = placement;
    }

    function onPointerDown(e) {
      if (ignore.some((n) => n && n.contains(e.target))) return;
      close();
    }
    function onKey(e) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        close();
      }
    }
    function onScroll(e) {
      // Only scrolling of whatever the anchor lives in should dismiss it.
      // The popover scrolling internally (emoji panel), or an unrelated
      // container settling (the message list while the composer grows),
      // must not.
      const t = e.target;
      if (layer.contains(t)) return;
      if (t === document || (t.contains && t.contains(anchor))) close();
    }
    function onResize() {
      place();
    }

    function close() {
      if (closed) return;
      closed = true;
      if (activePopover === handle) activePopover = null;

      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("scroll", onScroll, true);
      global.removeEventListener("resize", onResize);
      if (global.visualViewport) global.visualViewport.removeEventListener("resize", onResize);

      layer.classList.remove("show");
      layer.classList.add("leaving");
      const remove = () => layer.remove();
      if (prefersReducedMotion()) remove();
      else setTimeout(remove, 140);

      if (opts.onClose) opts.onClose();
    }

    const handle = { key: opts.key || null, close, reposition: place, layer };
    activePopover = handle;

    place();

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("scroll", onScroll, true);
    global.addEventListener("resize", onResize);
    if (global.visualViewport) global.visualViewport.addEventListener("resize", onResize);

    requestAnimationFrame(() => layer.classList.add("show"));

    return handle;
  }

  VNUI.closePopover = function () {
    if (activePopover) activePopover.close();
  };

  VNUI.repositionPopover = function () {
    if (activePopover) activePopover.reposition();
  };

  VNUI.isPopoverOpen = function (key) {
    return !!(activePopover && (key == null || activePopover.key === key));
  };

  /* -------------------------------------------------------
     Emoji panel (composer)
  ------------------------------------------------------- */

  const EMOJI_GROUPS = [
    {
      label: "Smileys",
      icon: "😀",
      emoji:
        "😀 😃 😄 😁 😆 😅 😂 🤣 🙂 😊 😇 🥰 😍 🤩 😘 😋 😜 🤪 😎 🤓 🥳 😏 😒 😔 😢 😭 😤 😡 🥺 😱 😴 🤔 🤗 🙄 😬 🤯 😳 🥵 🥶 😷".split(
          " "
        ),
    },
    {
      label: "Gestures",
      icon: "👍",
      emoji:
        "👍 👎 👏 🙌 🙏 🤝 💪 👌 ✌️ 🤞 🤟 🤘 👋 🤙 👊 ✊ ☝️ 👉 👈 👆 👇 ✍️ 🫶 🤌".split(" "),
    },
    {
      label: "Hearts",
      icon: "❤️",
      emoji: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 ✨ 🔥 💯 ⭐ 🌟 🎉".split(" "),
    },
    {
      label: "Things",
      icon: "🎁",
      emoji:
        "🎁 🎈 🎂 🍕 🍔 🍟 🍿 🍩 ☕ 🍺 ⚽ 🏀 🎮 🎧 🎵 📱 💻 📷 📚 ✏️ 💡 🚀 ✈️ 🚗 🏠 🌈 ☀️ 🌙 ⚡ 🌸".split(
          " "
        ),
    },
  ];

  /**
   * Opens the emoji panel above `anchor` (the composer's emoji button).
   * `onPick(emoji)` is called for each tap; the panel stays open so
   * several emoji can be added in a row.
   */
  VNUI.emojiPanel = function (anchor, onPick) {
    if (VNUI.isPopoverOpen("emoji")) {
      VNUI.closePopover();
      return;
    }

    const panel = el("div", "emoji-panel");

    const tabs = el("div", "emoji-tabs");
    const scroller = el("div", "emoji-scroll");
    const sections = [];

    EMOJI_GROUPS.forEach((group, index) => {
      const tab = el("button", "emoji-tab", group.icon);
      tab.type = "button";
      tab.setAttribute("aria-label", group.label);
      tab.onclick = () => {
        scroller.scrollTo({
          top: sections[index].offsetTop,
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
      };
      tabs.appendChild(tab);

      const section = el("div", "emoji-section");
      section.appendChild(el("div", "emoji-section-title", group.label));
      const grid = el("div", "emoji-grid");
      for (const e of group.emoji) {
        const btn = el("button", "emoji-cell", e);
        btn.type = "button";
        btn.setAttribute("aria-label", e);
        grid.appendChild(btn);
      }
      section.appendChild(grid);
      scroller.appendChild(section);
      sections.push(section);
    });

    // One delegated handler; mousedown is prevented so tapping an emoji
    // never steals focus from the message box (no keyboard flicker).
    panel.addEventListener("mousedown", (e) => {
      if (e.target.closest(".emoji-cell, .emoji-tab")) e.preventDefault();
    });
    scroller.addEventListener("click", (e) => {
      const cell = e.target.closest(".emoji-cell");
      if (cell && onPick) onPick(cell.textContent);
    });

    panel.appendChild(tabs);
    panel.appendChild(scroller);

    VNUI.popover(anchor, panel, {
      key: "emoji",
      placement: "top",
      align: "end",
      ignore: [anchor],
      className: "vn-popover-emoji",
    });
  };

  /**
   * Inserts `text` at the caret of a <textarea>/<input> (instead of always
   * appending at the end) and fires an `input` event so auto-resize and
   * draft saving keep working.
   */
  VNUI.insertAtCaret = function (field, text) {
    const start = field.selectionStart != null ? field.selectionStart : field.value.length;
    const end = field.selectionEnd != null ? field.selectionEnd : field.value.length;
    const max = field.maxLength > 0 ? field.maxLength : Infinity;

    const next = field.value.slice(0, start) + text + field.value.slice(end);
    if (next.length > max) return;

    field.value = next;
    const caret = start + text.length;
    try {
      field.setSelectionRange(caret, caret);
    } catch (_) {}
    field.dispatchEvent(new Event("input", { bubbles: true }));

    // The composer may have grown a line, which moves the emoji button.
    VNUI.repositionPopover();
  };

  /* v145: one-line async replacements for the browser's confirm()/prompt()/alert(): same words, in-app dialog (never a browser box). */
  function split(m) { m = String(m == null ? '' : m); var i = m.indexOf('\n'), q = m.indexOf('? '); if (i > 0 && i < 70) return [m.slice(0, i), m.slice(i).trim()]; if (q > 4 && q < 70 && q < m.length - 2) return [m.slice(0, q + 1), m.slice(q + 2)]; return [m.length < 60 ? m : 'Please confirm', m.length < 60 ? '' : m]; }
  global.vnConfirm = function (m, o) { var t = split(m); return VNUI.confirm(Object.assign({ title: t[0], message: t[1], confirmText: 'Continue' }, o || {})); };
  global.vnPrompt = function (m, v, o) { var t = split(m); return VNUI.prompt(Object.assign({ title: t[0], message: t[1], value: v == null ? '' : String(v), confirmText: 'Save', maxLength: 500 }, o || {})); };
  global.vnAlert = function (m) { var t = split(m); return VNUI.confirm({ title: t[0], message: t[1], confirmText: 'OK', hideCancel: true, cancelText: '' }); };
  /* v152 safety net: a stray alert() can never show the browser/WebView box. confirm()/prompt() cannot be made synchronous, so the
     tests (tests/v152-no-native-dialogs.test.js) fail the build if any code calls them; use vnConfirm()/vnPrompt() with await. */
  try { global.alert = function (m) { return global.vnAlert(m); }; } catch (_) {}
})(typeof window !== "undefined" ? window : globalThis);
