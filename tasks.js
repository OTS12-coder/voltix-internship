/* ==========================================================================
   VOLTIX INTERNSHIP — tasks.js
   --------------------------------------------------------------------------
   Vanilla JS only. Renders the intern dashboard from the VOLTIX backend API.
   Handles auth check, week navigation, task opening, and submission.

   Requires backend API at window.VOLTIX_API_BASE.
   ========================================================================== */

(function () {
  'use strict';

  const API_BASE = (window.VOLTIX_API_BASE || '').replace(/\/$/, '');
  const AUTH_COOKIE = 'voltix_token';

  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([.$?*|{}()\[\]\\/+^])/g, '\\$1') + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  async function api(path, options = {}) {
    const base = API_BASE || '';
    const url = base ? (base + path) : path;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getCookie(AUTH_COOKIE);
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const res = await fetch(url, { ...options, headers, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || 'Request failed.';
      throw new Error(msg);
    }
    return data.data || data;
  }

  function $(sel, ctx = document) { return ctx.querySelector(sel); }
  function $$(sel, ctx = document) { return Array.from(ctx.querySelectorAll(sel)); }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // `showToast` is provided globally by notifications.js and routes through
  // the shared VOLTIX.toast() system. Kept as a thin wrapper for backward
  // compatibility with existing call sites.
  function showToast(message, type, options) {
    return window.VOLTIX && window.VOLTIX.toast
      ? window.VOLTIX.toast(message, type, options)
      : null;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function formatDate(iso) {
    if (!iso) return 'N/A';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /* ---- Status metadata (label + CSS modifier) --------------------------- */
  const STATUS = {
    available: { label: 'Available', mod: 'available' },
    submitted: { label: 'Submitted', mod: 'submitted' },
    pending:   { label: 'Pending Review', mod: 'pending' },
    completed: { label: 'Completed', mod: 'completed' },
    locked:    { label: 'Locked', mod: 'locked' },
    rejected:  { label: 'Rejected', mod: 'locked' },
  };

  function statusBadge(status) {
    const s = STATUS[status] || STATUS.locked;
    return '<span class="status status--' + s.mod + '">' +
             '<span class="status__dot" aria-hidden="true"></span>' + s.label +
           '</span>';
  }

  /* ---- State ------------------------------------------------------------ */
  let currentIntern = null;
  let allTracks = [];
  let allWeeks = [];
  let allTasks = [];
  let allSubmissions = [];
  let activeWeek = 1;
  let currentTaskId = null;
  let isSubmitting = false;
  let certificateEligible = null;

  /* ---- DOM refs --------------------------------------------------------- */
  const internNameEl = document.getElementById('internName');
  const internTrackEl = document.getElementById('internTrack');
  const progressStatsEl = document.getElementById('progressStats');
  const weekNavEl = document.getElementById('weekNav');
  const tasksGridEl = document.getElementById('tasksGrid');
  const listViewEl = document.getElementById('tasksListView');
  const detailViewEl = document.getElementById('taskDetailView');
  const detailContentEl = document.getElementById('detailContent');

  /* ---- Auth guard ------------------------------------------------------- */
  async function ensureAuth() {
    const token = getCookie(AUTH_COOKIE);
    if (!token) return false;
    try {
      const data = await api('/api/auth/me');
      if (data && data.user && data.user.role === 'intern') {
        currentIntern = data.user;
        return true;
      }
    } catch {
      eraseCookie(AUTH_COOKIE);
    }
    return false;
  }

  function eraseCookie(name) {
    document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;SameSite=Lax';
  }

  /* ---- Data loading ----------------------------------------------------- */
  async function loadData() {
    const [tracksRes, weeksRes, tasksRes, subsRes, progressRes, weeklyRes, certRes] = await Promise.all([
      api('/api/tracks'),
      api('/api/weeks'),
      api('/api/tasks'),
      api('/api/submissions'),
      api('/api/submissions/progress'),
      api('/api/submissions/weekly-progress'),
      api('/api/certificates/eligibility'),
    ]);

    allTracks = (tracksRes && tracksRes.tracks) || [];
    allWeeks = (weeksRes && weeksRes.weeks) || [];
    allTasks = (tasksRes && tasksRes.tasks) || [];
    allSubmissions = (subsRes && subsRes.submissions) || [];
    currentIntern.progress = (progressRes && progressRes.progress) || null;
    currentIntern.weekly_progress = (weeklyRes && weeklyRes.weekly) || [];
    certificateEligible = (certRes && certRes.eligibility) || null;

    if (allWeeks.length > 0) {
      activeWeek = allWeeks[0].week_number;
    }
  }

  /* ---- Render: intern header -------------------------------------------- */
  function renderHeader() {
    if (internNameEl) internNameEl.textContent = currentIntern.full_name || 'Intern';
    const track = allTracks.find((t) => String(t.id) === String(currentIntern.track_id));
    if (internTrackEl) internTrackEl.textContent = track ? track.name : 'Your Track';
  }

  /* ---- Render: progress overview ---------------------------------------- */
  function renderProgress() {
    if (!progressStatsEl) return;
    const p = currentIntern.progress || {};
    const pct = p.completion_percentage || 0;
    const completed = p.completed_tasks || 0;
    const remaining = p.remaining_tasks || 0;
    const currentWeekNum = currentIntern.weekly_progress && currentIntern.weekly_progress.length > 0
      ? currentIntern.weekly_progress[currentIntern.weekly_progress.length - 1].week_number
      : 1;
    const isEligible = certificateEligible && certificateEligible.eligible;
    const certLabel = isEligible ? 'Eligible for Certificate' : 'Not Yet Eligible';
    const certMod = isEligible ? 'completed' : 'locked';
    const certHint = isEligible ? 'All required tasks approved.' : (certificateEligible && certificateEligible.reason ? certificateEligible.reason : 'Complete all required tasks to become eligible.');

    progressStatsEl.innerHTML =
      '<div class="progress-card">' +
        '<span class="progress-card__label">Overall Progress</span>' +
        '<strong class="progress-card__value">' + pct + '%</strong>' +
        '<div class="progress-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
          '<span class="progress-bar__fill" style="width:' + pct + '%"></span>' +
        '</div>' +
        '<span class="progress-card__hint">' + completed + ' of ' + (p.total_tasks || 0) + ' tasks</span>' +
      '</div>' +
      '<div class="progress-card">' +
        '<span class="progress-card__label">Completed Tasks</span>' +
        '<strong class="progress-card__value">' + completed + '</strong>' +
      '</div>' +
      '<div class="progress-card">' +
        '<span class="progress-card__label">Remaining Tasks</span>' +
        '<strong class="progress-card__value">' + remaining + '</strong>' +
      '</div>' +
      '<div class="progress-card">' +
        '<span class="progress-card__label">Current Week</span>' +
        '<strong class="progress-card__value">Week ' + pad(currentWeekNum) + '</strong>' +
      '</div>' +
      '<div class="progress-card">' +
        '<span class="progress-card__label">Certificate Status</span>' +
        '<strong class="progress-card__value" style="font-size:1.4rem;">' + certLabel + '</strong>' +
        '<span class="progress-card__hint">' + escapeHtml(certHint) + '</span>' +
      '</div>';
  }

  /* ---- Render: week navigation ------------------------------------------- */
  function renderWeekNav() {
    if (!weekNavEl) return;
    const weeks = allWeeks.slice().sort((a, b) => a.week_number - b.week_number);
    weekNavEl.innerHTML = weeks.map((w) => {
      const weekTasks = allTasks.filter((t) => t.week_id === w.id);
      const allDone = weekTasks.length > 0 && weekTasks.every((t) => {
        const sub = allSubmissions.find((s) => s.task_id === t.id && s.is_current === 1);
        return sub && sub.status === 'approved';
      });
      const locked = weekTasks.length === 0;
      let marker = '';
      if (locked) marker = '<i class="fa-solid fa-lock" aria-hidden="true"></i>';
      else if (allDone) marker = '<i class="fa-solid fa-check" aria-hidden="true"></i>';
      const cls = 'week-tab' + (w.week_number === activeWeek ? ' is-active' : '');
      return '<button class="' + cls + '" data-week="' + w.week_number + '" type="button">' +
               '<span class="week-tab__label">Week ' + pad(w.week_number) + '</span>' +
               '<span class="week-tab__marker">' + marker + '</span>' +
             '</button>';
    }).join('');
  }

  function getTaskStatus(task) {
    const sub = allSubmissions.find((s) => s.task_id === task.id && s.is_current === 1);
    if (!sub) return task.is_published ? 'available' : 'locked';
    if (sub.status === 'approved') return 'completed';
    if (sub.status === 'rejected') return 'rejected';
    return 'pending';
  }

  /* ---- Render: task list for a week -------------------------------------- */
  function renderTasks(week) {
    if (!tasksGridEl) return;
    const weekTasks = allTasks.filter((t) => {
      const w = allWeeks.find((ww) => ww.id === t.week_id);
      return w && w.week_number === week;
    });

    if (weekTasks.length === 0) {
      tasksGridEl.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:40px 0;">No tasks for this week yet.</p>';
      return;
    }

    tasksGridEl.innerHTML = weekTasks.map((t, i) => {
      const status = getTaskStatus(t);
      const locked = status === 'locked';
      const btn = locked
        ? '<button class="btn btn--ghost btn--sm task-card__btn" disabled aria-disabled="true">' +
            '<i class="fa-solid fa-lock" aria-hidden="true"></i> Locked</button>'
        : '<button class="btn btn--primary btn--sm ripple task-card__btn" data-task-id="' + t.id + '" type="button">View Task</button>';
      return '<article class="task-card reveal" data-reveal style="--d:' + i + '">' +
               '<div class="task-card__top">' +
                 '<span class="task-card__num">Task ' + pad(t.week_number + '-' + (weekTasks.indexOf(t) + 1)) + '</span>' +
                 statusBadge(status) +
               '</div>' +
               '<h3 class="task-card__title">' + escapeHtml(t.title) + '</h3>' +
               '<p class="task-card__desc">' + escapeHtml(t.description) + '</p>' +
               '<div class="task-card__meta">' +
                 '<span><i class="fa-regular fa-calendar" aria-hidden="true"></i> Week ' + pad(week) + '</span>' +
                 '<span><i class="fa-regular fa-clock" aria-hidden="true"></i> Due ' + formatDate(t.deadline) + '</span>' +
               '</div>' +
               btn +
             '</article>';
    }).join('');

    requestAnimationFrame(() => {
      tasksGridEl.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
    });
  }

  /* ---- Open a task (detail view) ----------------------------------------- */
  function openTask(id) {
    const task = allTasks.find((t) => String(t.id) === String(id));
    if (!task || !detailContentEl) return;

    const status = getTaskStatus(task);
    const sub = allSubmissions.find((s) => s.task_id === task.id && s.is_current === 1);
    const canSubmit = status === 'available' || status === 'rejected';
    const hasPending = sub && sub.status === 'pending_review';

    const objectives = (task.instructions || '').split('\n').filter((line) => line.trim()).map((line) => '<li>' + escapeHtml(line) + '</li>').join('');
    const requirements = (task.requirements || '').split('\n').filter((line) => line.trim()).map((line) => '<li>' + escapeHtml(line) + '</li>').join('');

    let submitFormHtml = '';
    if (canSubmit && !hasPending) {
      submitFormHtml =
        '<div class="detail__submit">' +
          '<h4>Submit Your Work</h4>' +
          '<p class="detail__submit-note">Share your work using the links below.</p>' +
          '<div class="detail__form">' +
            '<div class="form__group">' +
              '<label for="githubUrl">GitHub Repository URL</label>' +
              '<input type="url" id="githubUrl" placeholder="https://github.com/username/project" aria-describedby="githubError">' +
              '<span class="form__error" id="githubError" aria-live="polite"></span>' +
            '</div>' +
            '<div class="form__group">' +
              '<label for="demoUrl">Live Demo URL</label>' +
              '<input type="url" id="demoUrl" placeholder="https://your-demo.vercel.app" aria-describedby="demoError">' +
              '<span class="form__error" id="demoError" aria-live="polite"></span>' +
            '</div>' +
            '<div class="form__group">' +
              '<label for="figmaUrl">Figma File URL</label>' +
              '<input type="url" id="figmaUrl" placeholder="https://www.figma.com/file/..." aria-describedby="figmaError">' +
              '<span class="form__error" id="figmaError" aria-live="polite"></span>' +
            '</div>' +
            '<div class="form__group">' +
              '<label for="notes">Notes</label>' +
              '<textarea id="notes" rows="3" placeholder="Any additional context for the reviewer..."></textarea>' +
            '</div>' +
          '</div>' +
          '<button class="btn btn--primary btn--lg ripple" id="submitTaskBtn" type="button">Submit Task</button>' +
          '<p class="form__error" id="submitError" aria-live="polite" style="margin-top:12px;"></p>' +
        '</div>';
    } else if (hasPending) {
      submitFormHtml =
        '<div class="detail__submit">' +
          '<h4>Submission Pending Review</h4>' +
          '<p class="detail__submit-note">Your submission is currently being reviewed. You will be notified once it is evaluated.</p>' +
        '</div>';
    } else if (status === 'completed') {
      submitFormHtml =
        '<div class="detail__submit">' +
          '<h4>Task Completed</h4>' +
          '<p class="detail__submit-note">This task has been approved. Great work!</p>' +
        '</div>';
    } else {
      submitFormHtml =
        '<div class="detail__submit">' +
          '<h4>Task Locked</h4>' +
          '<p class="detail__submit-note">This task is not yet available.</p>' +
        '</div>';
    }

    const week = allWeeks.find((w) => w.id === task.week_id);
    const track = allTracks.find((tr) => String(tr.id) === String(task.track_id));
    const weekNum = week ? week.week_number : '?';

    detailContentEl.innerHTML =
      '<button class="btn btn--ghost btn--sm ripple detail__back" id="backToTasks" type="button">' +
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M5 12l6 6M5 12l6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        ' Back to Tasks' +
      '</button>' +
      '<div class="detail__head">' +
        statusBadge(status) +
        '<h2 class="detail__title">' + escapeHtml(task.title) + '</h2>' +
        '<p class="detail__sub">Week ' + pad(weekNum) + ' &middot; Due ' + formatDate(task.deadline) + ' &middot; ' + escapeHtml(track ? track.name : '') + '</p>' +
      '</div>' +
      '<p class="detail__desc">' + escapeHtml(task.description) + '</p>' +
      '<div class="detail__cols">' +
        '<div class="detail__block">' +
          '<h4>Instructions</h4>' +
          '<ul class="detail__list">' + (objectives || '<li>No specific instructions provided.</li>') + '</ul>' +
        '</div>' +
        '<div class="detail__block">' +
          '<h4>Requirements</h4>' +
          '<ul class="detail__list">' + (requirements || '<li>No specific requirements listed.</li>') + '</ul>' +
        '</div>' +
      '</div>' +
      '<div class="detail__block">' +
        '<h4>Expected Deliverable</h4>' +
        '<p class="detail__text">' + escapeHtml(task.deliverable || 'Not specified.') + '</p>' +
      '</div>' +
      '<div class="detail__block">' +
        '<h4>Deadline</h4>' +
        '<p class="detail__text">' + formatDate(task.deadline) + '</p>' +
      '</div>' +
      submitFormHtml;

    const back = document.getElementById('backToTasks');
    if (back) back.addEventListener('click', closeTask);

    const submitBtn = document.getElementById('submitTaskBtn');
    if (submitBtn && canSubmit && !hasPending) {
      submitBtn.addEventListener('click', async () => {
        if (isSubmitting) return;
        await handleTaskSubmit(task.id);
      });
    }

    listViewEl.classList.add('form-state--hidden');
    detailViewEl.classList.remove('form-state--hidden');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleTaskSubmit(taskId) {
    isSubmitting = true;
    const submitBtn = document.getElementById('submitTaskBtn');
    const submitError = document.getElementById('submitError');
    const githubUrl = document.getElementById('githubUrl').value.trim();
    const demoUrl = document.getElementById('demoUrl').value.trim();
    const figmaUrl = document.getElementById('figmaUrl').value.trim();
    const notes = document.getElementById('notes').value.trim();

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = 'Submitting...';
    }

    try {
      const body = { taskId: Number(taskId) };
      if (githubUrl) body.githubUrl = githubUrl;
      if (demoUrl) body.liveDemoUrl = demoUrl;
      if (figmaUrl) body.figmaUrl = figmaUrl;
      if (notes) body.notes = notes;

      await api('/api/submissions', {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (submitError) submitError.textContent = '';
      closeTask();
      await loadData();
      renderProgress();
      renderWeekNav();
      renderTasks(activeWeek);
      showToast('Task submitted successfully.', 'success');
    } catch (err) {
      if (submitError) submitError.textContent = '';
      showToast(err.message || 'Failed to submit task. Please try again.', 'error');
    } finally {
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.querySelector('span').textContent = 'Submit Task';
      }
    }
  }

  function closeTask() {
    detailViewEl.classList.add('form-state--hidden');
    listViewEl.classList.remove('form-state--hidden');
  }

  /* ---- Event delegation ------------------------------------------------ */
  if (weekNavEl) {
    weekNavEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.week-tab');
      if (!btn) return;
      const w = parseInt(btn.dataset.week, 10);
      activeWeek = w;
      weekNavEl.querySelectorAll('.week-tab').forEach((t) => t.classList.toggle('is-active', parseInt(t.dataset.week, 10) === w));
      if (!detailViewEl.classList.contains('form-state--hidden')) closeTask();
      renderTasks(w);
    });
  }

  if (tasksGridEl) {
    tasksGridEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.task-card__btn[data-task-id]');
      if (!btn) return;
      openTask(btn.dataset.taskId);
    });
  }

  /* ---- Init ------------------------------------------------------------- */
  async function init() {
    const authed = await ensureAuth();
    if (!authed) {
      const token = getCookie(AUTH_COOKIE);
      if (token) {
        window.location.href = 'admin-dashboard.html';
      } else {
        window.location.href = 'intern-login.html';
      }
      return;
    }

    const logoutBtn = document.getElementById('internLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          await api('/api/auth/logout', { method: 'POST' });
        } catch {
          /* ignore logout errors */
        }
        eraseCookie(AUTH_COOKIE);
        window.location.href = 'intern-login.html';
      });
    }

    const changePasswordBtn = document.getElementById('changePasswordBtn');
    const changePasswordModal = document.getElementById('changePasswordModal');
    const changePasswordClose = document.getElementById('changePasswordClose');
    const changePasswordForm = document.getElementById('changePasswordForm');

    if (changePasswordBtn && changePasswordModal) {
      changePasswordBtn.addEventListener('click', () => {
        changePasswordModal.classList.add('is-visible');
        changePasswordModal.setAttribute('aria-hidden', 'false');
      });

      const closeModal = () => {
        changePasswordModal.classList.remove('is-visible');
        changePasswordModal.setAttribute('aria-hidden', 'true');
        changePasswordForm.reset();
        ['currentPasswordError', 'newPasswordError', 'confirmNewPasswordError'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.textContent = '';
        });
      };

      changePasswordClose.addEventListener('click', closeModal);
      changePasswordModal.addEventListener('click', (e) => {
        if (e.target.id === 'changePasswordModal') closeModal();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && changePasswordModal.classList.contains('is-visible')) {
          closeModal();
        }
      });

      changePasswordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const currentPassword = document.getElementById('currentPassword').value;
        const newPassword = document.getElementById('newPassword').value;
        const confirmNewPassword = document.getElementById('confirmNewPassword').value;
        const submitBtn = document.getElementById('changePasswordSubmitBtn');

        document.getElementById('currentPasswordError').textContent = '';
        document.getElementById('newPasswordError').textContent = '';
        document.getElementById('confirmNewPasswordError').textContent = '';

        let hasError = false;
        if (!currentPassword) {
          document.getElementById('currentPasswordError').textContent = 'Current password is required.';
          hasError = true;
        }
        if (newPassword.length < 8) {
          document.getElementById('newPasswordError').textContent = 'New password must be at least 8 characters.';
          hasError = true;
        }
        if (newPassword !== confirmNewPassword) {
          document.getElementById('confirmNewPasswordError').textContent = 'Passwords do not match.';
          hasError = true;
        }
        if (hasError) return;

        submitBtn.disabled = true;
        submitBtn.querySelector('span').textContent = 'Updating...';

        try {
          await api('/api/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword }),
          });
          closeModal();
          showToast('Password changed successfully.', 'success');
        } catch (err) {
          document.getElementById('currentPasswordError').textContent = err.message;
        } finally {
          submitBtn.disabled = false;
          submitBtn.querySelector('span').textContent = 'Update Password';
        }
      });
    }

    try {
      await loadData();
    } catch (err) {
      if (progressStatsEl) {
        progressStatsEl.innerHTML = '<p style="color:#F87171;text-align:center;padding:40px 0;">Failed to load data: ' + escapeHtml(err.message) + '</p>';
      }
      return;
    }

    renderHeader();
    renderProgress();
    renderWeekNav();
    renderTasks(activeWeek);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();