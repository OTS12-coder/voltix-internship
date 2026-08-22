/* ==========================================================================
   VOLTIX INTERNSHIP — Unified Notification System (notifications.js)
   --------------------------------------------------------------------------
   A single, dependency-free notification/feedback system shared across the
   entire application (public website, intern platform and admin dashboard).

   Exposes a global `VOLTIX` namespace:
     VOLTIX.toast(message, type, options)   // -> { element, close }
     VOLTIX.success(message, options)
     VOLTIX.error(message, options)
     VOLTIX.warning(message, options)
     VOLTIX.info(message, options)
     VOLTIX.confirm(options)                // -> Promise<boolean>
     VOLTIX.dismissAll()

   A backward-compatible global `showToast(message, type)` alias is also
   exposed so existing call sites keep working unchanged.

   Matches the VOLTIX design tokens defined in style.css. Vanilla JS only.
   ========================================================================== */
(function () {
  'use strict';

  /* ----------------------------- Config ---------------------------------- */
  var DURATIONS = { success: 3500, info: 4000, warning: 5000, error: 5500 };
  var MAX_STACK = 6;
  var REDUCED = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Ensures only one confirmation modal is ever open at a time.
  var activeConfirm = null;

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ----------------------------- Icons ----------------------------------- */
  // Inline SVGs (no Font Awesome dependency) keeping the VOLTIX outline style.
  var ICONS = {
    success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M15 9l-6 6M9 9l6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warning: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="15" r="1" fill="currentColor"/></svg>',
    info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><line x1="12" y1="16" x2="12" y2="12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="16" r="1" fill="currentColor"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* --------------------------- Toast logic ------------------------------- */
  var toastContainer = null;

  function getContainer() {
    if (!toastContainer || !toastContainer.isConnected) {
      toastContainer = document.createElement('div');
      toastContainer.className = 'voltix-toast-container';
      toastContainer.setAttribute('role', 'region');
      toastContainer.setAttribute('aria-label', 'Notifications');
      document.body.appendChild(toastContainer);
    }
    return toastContainer;
  }

  function createToast(message, type, options) {
    options = options || {};
    var t = (type === 'success' || type === 'error' || type === 'warning') ? type : 'info';
    var duration = options.duration != null ? options.duration : DURATIONS[t];

    var container = getContainer();

    // Respect a maximum number of toasts; dismiss the oldest if exceeded.
    var existing = container.querySelectorAll('.voltix-toast');
    if (existing.length >= MAX_STACK) {
      var oldest = existing[0];
      if (oldest && oldest._dismiss) oldest._dismiss();
    }

    var el = document.createElement('div');
    el.className = 'voltix-toast voltix-toast--' + t;
    el.setAttribute('data-type', t);
    el.setAttribute('role', t === 'error' ? 'alert' : 'status');
    el.setAttribute('tabindex', '-1');

    var icon = document.createElement('span');
    icon.className = 'voltix-toast__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = ICONS[t];

    var content = document.createElement('span');
    content.className = 'voltix-toast__content';
    content.innerHTML = escapeHtml(message);

    var close = document.createElement('button');
    close.className = 'voltix-toast__close';
    close.setAttribute('type', 'button');
    close.setAttribute('aria-label', 'Dismiss notification');
    close.innerHTML = ICONS.close;

    el.appendChild(icon);
    el.appendChild(content);
    el.appendChild(close);

    function dismiss() {
      if (el._removed) return;
      el._removed = true;
      if (el._timer) clearTimeout(el._timer);
      if (el._removeTimer) clearTimeout(el._removeTimer);
      el.classList.remove('is-showing');
      if (REDUCED) {
        // Transitions are disabled, so transitionend never fires — remove now.
        removeNode();
      } else {
        // Fallback in case transitionend does not fire (e.g. not painted).
        el._removeTimer = setTimeout(removeNode, 600);
      }
    }

    function removeNode() {
      if (el._removeTimer) clearTimeout(el._removeTimer);
      if (el.parentNode) el.parentNode.removeChild(el);
    }

    el.addEventListener('transitionend', function (e) {
      if (e.target !== el) return;
      if (!el._removed) return;
      removeNode();
    });

    close.addEventListener('click', dismiss);
    // Also allow dismissing via the close button's Enter/Space (native button).
    el._timer = setTimeout(dismiss, duration);
    el._dismiss = dismiss;

    container.appendChild(el);
    // Trigger enter animation in the next frame for a reliable transition.
    var show = function () { el.classList.add('is-showing'); };
    if (REDUCED) { show(); } else { requestAnimationFrame(show); }

    return { element: el, close: dismiss };
  }

  function dismissAll() {
    var container = getContainer();
    var toasts = container.querySelectorAll('.voltix-toast');
    toasts.forEach(function (t) { if (t._dismiss) t._dismiss(); });
  }

  /* ----------------------- Confirmation modal ---------------------------- */
  // Returns a Promise<boolean>. Creates a centered, accessible modal at runtime.
  function confirm(options) {
    options = options || {};
    return new Promise(function (resolve) {
      // Dismiss any previously-open confirmation before showing a new one.
      if (activeConfirm) {
        activeConfirm.close(false);
      }

      var previouslyFocused = document.activeElement || document.body;
      var previouslyOverflow = document.body.style.overflow;

      var overlay = document.createElement('div');
      overlay.className = 'voltix-confirm-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'voltixConfirmTitle');
      if (options.message) overlay.setAttribute('aria-describedby', 'voltixConfirmMessage');
      overlay.id = 'voltixConfirmOverlay';

      var title = escapeHtml(options.title || 'Are you sure?');
      var message = options.message ? escapeHtml(options.message) : '';
      var note = options.note ? escapeHtml(options.note) : '';
      var confirmText = escapeHtml(options.confirmText || 'Confirm');
      var cancelText = escapeHtml(options.cancelText || 'Cancel');
      var destructive = options.destructive ? ' is-destructive' : '';

      overlay.innerHTML =
        '<div class="voltix-confirm-modal' + destructive + '">' +
          '<button type="button" class="voltix-confirm__close" aria-label="Cancel">' + ICONS.close + '</button>' +
          '<div class="voltix-confirm__icon">' + (options.icon ? options.icon : ICONS.warning) + '</div>' +
          '<h3 id="voltixConfirmTitle" class="voltix-confirm__title">' + title + '</h3>' +
          (message ? '<p id="voltixConfirmMessage" class="voltix-confirm__message">' + message + '</p>' : '') +
          (note ? '<p class="voltix-confirm__note">' + note + '</p>' : '') +
          '<div class="voltix-confirm__actions">' +
            '<button type="button" class="btn btn--ghost btn--lg voltix-confirm__cancel">' + cancelText + '</button>' +
            '<button type="button" class="btn' + (options.destructive ? ' btn--destructive' : ' btn--primary') + ' btn--lg voltix-confirm__confirm">' + confirmText + '</button>' +
          '</div>' +
        '</div>';

      var closeBtn = overlay.querySelector('.voltix-confirm__close');
      var cancelBtn = overlay.querySelector('.voltix-confirm__cancel');
      var confirmBtn = overlay.querySelector('.voltix-confirm__confirm');

      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';

      if (!REDUCED) {
        requestAnimationFrame(function () { overlay.classList.add('is-visible'); });
      } else {
        overlay.classList.add('is-visible');
      }

      confirmBtn.focus();

      function focusableElements() {
        return overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      }

      function trapTab(e) {
        if (e.key !== 'Tab') return;
        var focusables = Array.prototype.slice.call(focusableElements());
        if (focusables.length === 0) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }

      function onKey(e) {
        if (e.key === 'Escape') close(false);
      }

      document.addEventListener('keydown', trapTab);
      document.addEventListener('keydown', onKey);

      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false);
      });
      closeBtn.addEventListener('click', function () { close(false); });
      cancelBtn.addEventListener('click', function () { close(false); });
      confirmBtn.addEventListener('click', function () { close(true); });

      function close(result) {
        document.removeEventListener('keydown', trapTab);
        document.removeEventListener('keydown', onKey);
        overlay.classList.remove('is-visible');
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.body.style.overflow = previouslyOverflow;
        if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
        activeConfirm = null;
        resolve(result);
      }

      activeConfirm = { close: close, overlay: overlay };
    });
  }

  /* ----------------------------- Public API ------------------------------ */
  window.VOLTIX = {
    toast: createToast,
    success: function (m, o) { return createToast(m, 'success', o); },
    error: function (m, o) { return createToast(m, 'error', o); },
    warning: function (m, o) { return createToast(m, 'warning', o); },
    info: function (m, o) { return createToast(m, 'info', o); },
    confirm: confirm,
    dismissAll: dismissAll
  };

  // Backward-compatible alias used by the existing admin/intern call sites.
  window.showToast = function (message, type, options) { return createToast(message, type, options); };
  window.hideToast = dismissAll;

  // Pre-create the toast container when the DOM is ready so the first toast
  // never renders before the document is interactive.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', getContainer);
  } else {
    getContainer();
  }
})();
