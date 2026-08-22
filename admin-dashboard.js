/* ==========================================================================
   VOLTIX ADMIN DASHBOARD — script.js
   ========================================================================== */
(function () {
  'use strict';

  const API_BASE = (window.VOLTIX_API_BASE || 'http://localhost:4000').replace(/\/$/, '');
  const AUTH_COOKIE = 'voltix_token';

  /* ======================================================================
     Helpers
     ====================================================================== */
  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([.$?*|{}()\[\]\\/+^])/g, '\\$1') + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function setCookie(name, value, days = 7) {
    const d = new Date();
    d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
    document.cookie = name + '=' + encodeURIComponent(value) + ';expires=' + d.toUTCString() + ';path=/;SameSite=Lax';
  }

  function eraseCookie(name) {
    document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;SameSite=Lax';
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

  /* ======================================================================
     State
     ====================================================================== */
  let currentPage = 'overview';
  let allApplications = [];
  let allInterns = [];
  let allTracks = [];
  let allTasks = [];
  let allSubmissions = [];
  let allWeeks = [];
  let taskAttachments = {};
  let currentTaskId = null;
  let currentSubmissionId = null;
  let deleteTargetTaskId = null;

  function formatDate(iso) {
    if (!iso) return 'N/A';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateTime(iso) {
    if (!iso) return 'N/A';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function formatBytes(bytes) {
    if (bytes == null) return 'N/A';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function getFileIcon(type) {
    if (!type) return '<i class="fa-solid fa-file" aria-hidden="true"></i>';
    if (type.startsWith('image/')) return '<i class="fa-solid fa-file-image" aria-hidden="true"></i>';
    if (type.startsWith('video/')) return '<i class="fa-solid fa-file-video" aria-hidden="true"></i>';
    if (type.includes('pdf')) return '<i class="fa-solid fa-file-pdf" aria-hidden="true"></i>';
    if (type.includes('zip') || type.includes('rar') || type.includes('7z') || type.includes('tar')) return '<i class="fa-solid fa-file-zipper" aria-hidden="true"></i>';
    return '<i class="fa-solid fa-file" aria-hidden="true"></i>';
  }

  /* ======================================================================
      Notifications
      ----------------------------------------------------------------------
      `showToast()` is provided globally by notifications.js and routes
      through the shared VOLTIX.toast() system (toasts at top-right with
      type-aware auto-dismiss). Kept as a thin wrapper for backward
      compatibility with existing call sites.
      ====================================================================== */
  function showToast(message, type, options) {
    return window.VOLTIX && window.VOLTIX.toast
      ? window.VOLTIX.toast(message, type, options)
      : null;
  }

  function listAttachments(fileReferenceJson) {
    let parsed = {};
    try { parsed = JSON.parse(fileReferenceJson || '{}'); } catch { /* ignore */ }
    if (!Array.isArray(parsed.attachments)) return [];
    return parsed.attachments.map((a) => ({
      name: a.name,
      size: a.size,
      type: a.type,
      reference: a.reference,
    }));
  }

  function validateFile(file) {
    if (!file) return { valid: false, error: 'No file provided.' };
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) return { valid: false, error: 'File exceeds 50 MB limit.' };
    return { valid: true };
  }

  async function registerAttachment(file) {
    const validation = validateFile(file);
    if (!validation.valid) throw new Error(validation.error);
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      reference: 'pending://' + Date.now() + '-' + file.name,
    };
  }

  /* ======================================================================
     Auth
     ====================================================================== */
  function isAdminPage() {
    return document.getElementById('adminSidebar') !== null;
  }

  async function ensureAuth() {
    const token = getCookie(AUTH_COOKIE);
    if (!token) return false;
    try {
      const data = await api('/api/auth/me');
      if (data && data.user && data.user.role === 'admin') {
        const adminNameEl = $('#adminName');
        if (adminNameEl) adminNameEl.textContent = data.user.full_name || data.user.email || 'Admin';
        return true;
      }
    } catch {
      eraseCookie(AUTH_COOKIE);
    }
    return false;
  }

  async function ensureInternAuth() {
    const token = getCookie(AUTH_COOKIE);
    if (!token) return false;
    try {
      const data = await api('/api/auth/me');
      if (data && data.user && data.user.role === 'intern') {
        return true;
      }
    } catch {
      eraseCookie(AUTH_COOKIE);
    }
    return false;
  }

  async function handleLogin(e) {
    e.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    const btn = $('#loginBtn');
    const emailErr = $('#emailError');
    const passErr = $('#passwordError');

    emailErr.textContent = '';
    passErr.textContent = '';
    btn.disabled = true;
    btn.querySelector('span').textContent = 'Signing in...';

    try {
      const res = await fetch((API_BASE || '') + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data && data.error && data.error.message) || 'Invalid credentials.';
        throw new Error(msg);
      }
      const token = getCookie(AUTH_COOKIE);
      if (!token) throw new Error('No session token received.');
      const role = (data && data.user && data.user.role) || 'admin';
      if (role === 'admin') {
        window.location.href = 'admin-dashboard.html';
      } else {
        window.location.href = 'tasks.html';
      }
    } catch (err) {
      emailErr.textContent = err.message;
      btn.disabled = false;
      btn.querySelector('span').textContent = 'Sign In';
    }
  }

  async function handleLogout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
    eraseCookie(AUTH_COOKIE);
    window.location.href = 'admin-login.html';
  }

  /* ======================================================================
     Tasks
     ====================================================================== */
  async function loadTasks() {
    const wrap = $('#tasksTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#tasksTable');

    loading.hidden = true;
    empty.hidden = true;
    error.hidden = true;
    table.hidden = true;
    loading.hidden = false;

    try {
      const data = await api('/api/tasks');
      allTasks = data.tasks || [];
      renderTaskFilters();
      filterTasks();
    } catch (err) {
      loading.hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  function renderTaskFilters() {
    const trackSel = $('#taskTrackFilter');
    const currentTrack = trackSel.value;
    trackSel.innerHTML = '<option value="">All Tracks</option>' +
      allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    trackSel.value = currentTrack;

    const weekSel = $('#taskWeekFilter');
    const currentWeek = weekSel.value;
    const trackId = trackSel.value;
    let weeks = allWeeks;
    if (trackId) {
      weeks = allWeeks.filter((w) => String(w.track_id) === String(trackId));
    }
    weekSel.innerHTML = '<option value="">All Weeks</option>' +
      weeks.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml('Week ' + w.week_number + ': ' + w.title)}</option>`).join('');
    weekSel.value = currentWeek;
  }

  function filterTasks() {
    const trackId = $('#taskTrackFilter').value;
    const weekId = $('#taskWeekFilter').value;
    const status = $('#taskStatusFilter').value;
    const search = ($('#taskSearch').value || '').trim().toLowerCase();

    let list = allTasks.slice();
    if (trackId) list = list.filter((t) => String(t.track_id) === String(trackId));
    if (weekId) list = list.filter((t) => String(t.week_id) === String(weekId));
    if (status === 'published') list = list.filter((t) => t.is_published);
    if (status === 'unpublished') list = list.filter((t) => !t.is_published);
    if (search) list = list.filter((t) => (t.title || '').toLowerCase().includes(search));

    const wrap = $('#tasksTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#tasksTable');

    loading.hidden = true;
    error.hidden = true;
    empty.hidden = true;

    if (list.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = search ? 'No tasks match your search.' : 'No tasks found.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;

    const trackName = (id) => {
      const t = allTracks.find((x) => String(x.id) === String(id));
      return t ? t.name : ('Track ' + id);
    };

    $('#tasksTableBody').innerHTML = list.map((t) => {
      const statusBadge = t.is_published
        ? '<span class="admin-badge admin-badge--published"><span class="admin-badge__dot" aria-hidden="true"></span>Published</span>'
        : '<span class="admin-badge admin-badge--unpublished"><span class="admin-badge__dot" aria-hidden="true"></span>Unpublished</span>';
      return `<tr>
        <td class="text-white">${escapeHtml(t.title)}</td>
        <td>${escapeHtml(trackName(t.track_id))}</td>
        <td>${escapeHtml('Week ' + (t.week_number || '?'))}</td>
        <td>${escapeHtml(formatDate(t.deadline))}</td>
        <td>${statusBadge}</td>
        <td>${escapeHtml(String(t.submission_count || 0))}</td>
        <td>
          <div class="admin-table__actions">
            <button class="btn btn--ghost btn--sm" data-action="view-task" data-id="${t.id}" type="button">View</button>
            <button class="btn btn--ghost btn--sm" data-action="edit-task" data-id="${t.id}" type="button">Edit</button>
            <button class="btn btn--ghost btn--sm" data-action="delete-task" data-id="${t.id}" type="button">Delete</button>
            <button class="btn btn--primary btn--sm" data-action="toggle-publish" data-id="${t.id}" data-published="${t.is_published ? '1' : '0'}" type="button">${t.is_published ? 'Unpublish' : 'Publish'}</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function viewTaskDetail(id) {
    try {
      const data = await api('/api/tasks/' + id);
      const t = data.task;
      const track = allTracks.find((tr) => String(tr.id) === String(t.track_id));
      const modal = $('#taskDetailModal');
      const body = $('#taskDetailModalBody');

      const attachments = listAttachments(t.file_reference);
      const attachmentsHtml = attachments.length > 0
        ? attachments.map((a, i) => `
            <div class="admin-upload__preview">
              <div class="admin-upload__preview-icon">${getFileIcon(a.type)}</div>
              <div class="admin-upload__preview-info">
                <div class="admin-upload__preview-name">${escapeHtml(a.name)}</div>
                <div class="admin-upload__preview-meta">${formatBytes(a.size)} · ${escapeHtml(a.type || 'unknown')}</div>
              </div>
            </div>
          `).join('')
        : '<p style="color:var(--text-muted);font-size:0.88rem;">No attachments.</p>';

      body.innerHTML = `
        <div class="modal__section">
          <h4>Task Information</h4>
          <div class="modal__grid">
            <div class="modal__field modal__field--full"><label>Title</label><div class="value">${escapeHtml(t.title)}</div></div>
            <div class="modal__field"><label>Track</label><div class="value">${escapeHtml(track ? track.name : 'Track ' + t.track_id)}</div></div>
            <div class="modal__field"><label>Week</label><div class="value">${escapeHtml('Week ' + (t.week_number || '?'))}</div></div>
            <div class="modal__field"><label>Deadline</label><div class="value">${escapeHtml(formatDate(t.deadline))}</div></div>
            <div class="modal__field"><label>Status</label><div class="value"><span class="admin-badge ${t.is_published ? 'admin-badge--published' : 'admin-badge--unpublished'}"><span class="admin-badge__dot" aria-hidden="true"></span>${t.is_published ? 'Published' : 'Unpublished'}</span></div></div>
            <div class="modal__field"><label>Type</label><div class="value">${t.is_required ? 'Required' : 'Optional'}</div></div>
          </div>
        </div>
        <div class="modal__section">
          <h4>Description</h4>
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.7;">${escapeHtml(t.description)}</p>
        </div>
        ${t.instructions ? `
        <div class="modal__section">
          <h4>Instructions</h4>
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.7;white-space:pre-wrap;">${escapeHtml(t.instructions)}</p>
        </div>` : ''}
        ${t.requirements ? `
        <div class="modal__section">
          <h4>Requirements</h4>
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.7;white-space:pre-wrap;">${escapeHtml(t.requirements)}</p>
        </div>` : ''}
        ${t.deliverable ? `
        <div class="modal__section">
          <h4>Expected Deliverable</h4>
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.7;">${escapeHtml(t.deliverable)}</p>
        </div>` : ''}
        <div class="modal__section">
          <h4>Attachments</h4>
          ${attachmentsHtml}
        </div>
        <div class="modal__actions">
          <button class="btn btn--ghost btn--lg" id="taskDetailClose">Close</button>
          <button class="btn btn--primary btn--lg" data-action="edit-task-from-detail" data-id="${t.id}" type="button">Edit Task</button>
        </div>
      `;

      modal.classList.add('is-visible');
      modal.setAttribute('aria-hidden', 'false');

      $('#taskDetailClose').addEventListener('click', () => {
        modal.classList.remove('is-visible');
        modal.setAttribute('aria-hidden', 'true');
      });
    } catch (err) {
      showToast('Failed to load task: ' + err.message, 'error');
    }
  }

  function openTaskModal(mode, taskId) {
    currentTaskId = taskId || null;
    const modal = $('#taskModal');
    const title = $('#taskModalTitle');
    const body = $('#taskModalBody');
    const isEdit = mode === 'edit';

    title.textContent = isEdit ? 'Edit Task' : 'Create Task';
    body.innerHTML = '';

    const trackOptions = allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    const weekOptions = '<option value="">Select a track first</option>';

    const form = document.createElement('form');
    form.className = 'admin-form';
    form.noValidate = true;
    form.innerHTML = `
      <div class="admin-form__row">
        <div class="admin-form__group">
          <label for="taskTitle">Task Title <span class="required">*</span></label>
          <input type="text" id="taskTitle" class="admin-form__input" required maxlength="200" placeholder="e.g. Build a responsive landing page">
          <span class="admin-form__error" id="taskTitleError"></span>
        </div>
        <div class="admin-form__group">
          <label for="taskDeadline">Deadline <span class="required">*</span></label>
          <input type="date" id="taskDeadline" class="admin-form__input" required>
          <span class="admin-form__error" id="taskDeadlineError"></span>
        </div>
      </div>
      <div class="admin-form__row">
        <div class="admin-form__group">
          <label for="taskTrack">Track <span class="required">*</span></label>
          <select id="taskTrack" class="admin-form__select" required>
            <option value="">Select track</option>
            ${trackOptions}
          </select>
          <span class="admin-form__error" id="taskTrackError"></span>
        </div>
        <div class="admin-form__group">
          <label for="taskWeek">Week <span class="required">*</span></label>
          <select id="taskWeek" class="admin-form__select" required>
            ${weekOptions}
          </select>
          <span class="admin-form__error" id="taskWeekError"></span>
        </div>
      </div>
      <div class="admin-form__group admin-form__group--full">
        <label for="taskDescription">Short Description <span class="required">*</span></label>
        <textarea id="taskDescription" class="admin-form__textarea" rows="2" required maxlength="500" placeholder="One-line summary shown in the task list..."></textarea>
        <span class="admin-form__error" id="taskDescriptionError"></span>
      </div>
      <div class="admin-form__group admin-form__group--full">
        <label for="taskInstructions">Full Instructions</label>
        <textarea id="taskInstructions" class="admin-form__textarea" rows="4" placeholder="Step-by-step guidance for the intern..."></textarea>
      </div>
      <div class="admin-form__group admin-form__group--full">
        <label for="taskRequirements">Requirements</label>
        <textarea id="taskRequirements" class="admin-form__textarea" rows="3" placeholder="What the intern needs to meet to complete this task..."></textarea>
      </div>
      <div class="admin-form__group admin-form__group--full">
        <label for="taskDeliverable">Expected Deliverable</label>
        <textarea id="taskDeliverable" class="admin-form__textarea" rows="2" placeholder="What the intern should submit..."></textarea>
      </div>
      <div class="admin-form__row">
        <div class="admin-form__group">
          <label for="taskStatus">Publication Status</label>
          <select id="taskStatus" class="admin-form__select">
            <option value="1">Published</option>
            <option value="0">Unpublished</option>
          </select>
        </div>
        <div class="admin-form__group">
          <label for="taskRequired">Task Type</label>
          <select id="taskRequired" class="admin-form__select">
            <option value="1">Required</option>
            <option value="0">Optional</option>
          </select>
        </div>
      </div>
      <div class="admin-form__group admin-form__group--full">
        <label>Attachments</label>
        <div class="admin-upload" id="taskUploadZone">
          <input type="file" id="taskFileInput" class="admin-upload__input" multiple accept=".pdf,.zip,.png,.jpg,.jpeg,.gif,.svg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv">
          <div class="admin-upload__icon"><i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i></div>
          <div class="admin-upload__text">Click or drag files here to attach</div>
          <div class="admin-upload__hint">PDF, ZIP, Images, Docs up to 50 MB each</div>
        </div>
        <div id="taskAttachmentPreview"></div>
      </div>
      <div class="admin-form__actions">
        <button type="button" class="btn btn--ghost btn--lg" id="taskModalCancel">Cancel</button>
        <button type="submit" class="btn btn--primary btn--lg">${isEdit ? 'Save Changes' : 'Create Task'}</button>
      </div>
    `;

    body.appendChild(form);
    modal.classList.add('is-visible');
    modal.setAttribute('aria-hidden', 'false');

    if (isEdit && currentTaskId) {
      const task = allTasks.find((t) => String(t.id) === String(currentTaskId));
      if (task) {
        $('#taskTitle').value = task.title || '';
        $('#taskDeadline').value = task.deadline || '';
        $('#taskTrack').value = task.track_id || '';
        updateTaskWeeks(task.track_id);
        $('#taskWeek').value = task.week_id || '';
        $('#taskDescription').value = task.description || '';
        $('#taskInstructions').value = task.instructions || '';
        $('#taskRequirements').value = task.requirements || '';
        $('#taskDeliverable').value = task.deliverable || '';
        $('#taskStatus').value = task.is_published ? '1' : '0';
        $('#taskRequired').value = task.is_required ? '1' : '0';
        taskAttachments[currentTaskId] = task.file_reference ? { attachments: Array.isArray(task.file_reference.attachments) ? task.file_reference.attachments : [] } : { attachments: [] };
      }
    } else {
      taskAttachments[currentTaskId] = { attachments: [] };
    }

    renderAttachmentPreview();

    $('#taskTrack').addEventListener('change', function () {
      updateTaskWeeks(this.value);
    });

    $('#taskFileInput').addEventListener('change', handleTaskFileSelect);

    const uploadZone = $('#taskUploadZone');
    if (uploadZone) {
      uploadZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadZone.classList.add('is-dragover');
      });
      uploadZone.addEventListener('dragleave', () => {
        uploadZone.classList.remove('is-dragover');
      });
      uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadZone.classList.remove('is-dragover');
        const files = Array.from(e.dataTransfer.files);
        addTaskFiles(files);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await submitTaskForm(isEdit);
    });

    $('#taskModalCancel').addEventListener('click', closeTaskModal);
  }

  function updateTaskWeeks(trackId) {
    const weekSel = $('#taskWeek');
    if (!trackId) {
      weekSel.innerHTML = '<option value="">Select a track first</option>';
      return;
    }
    const weeks = allWeeks.filter((w) => String(w.track_id) === String(trackId));
    weekSel.innerHTML = '<option value="">Select week</option>' +
      weeks.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml('Week ' + w.week_number + ': ' + w.title)}</option>`).join('');
  }

  function handleTaskFileSelect(e) {
    const files = Array.from(e.target.files);
    addTaskFiles(files);
    e.target.value = '';
  }

  async function addTaskFiles(files) {
    if (!files.length) return;
    const current = taskAttachments[currentTaskId] || { attachments: [] };
    let pending = current.attachments || [];

    for (const file of files) {
      try {
        const attachment = await registerAttachment(file);
        pending.push(attachment);
      } catch (err) {
        showToast(err.message, 'error');
      }
    }

    taskAttachments[currentTaskId] = { attachments: pending };
    renderAttachmentPreview();
  }

  function removeTaskAttachment(index) {
    const current = taskAttachments[currentTaskId] || { attachments: [] };
    const attachments = current.attachments || [];
    attachments.splice(index, 1);
    taskAttachments[currentTaskId] = { attachments };
    renderAttachmentPreview();
  }

  function renderAttachmentPreview() {
    const container = $('#taskAttachmentPreview');
    if (!container) return;
    const current = taskAttachments[currentTaskId] || { attachments: [] };
    const attachments = current.attachments || [];

    if (!attachments.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = attachments.map((a, i) => `
      <div class="admin-upload__preview">
        <div class="admin-upload__preview-icon">${getFileIcon(a.type)}</div>
        <div class="admin-upload__preview-info">
          <div class="admin-upload__preview-name">${escapeHtml(a.name)}</div>
          <div class="admin-upload__preview-meta">${formatBytes(a.size)} ${a.reference && a.reference.startsWith('pending://') ? '· pending upload' : ''}</div>
        </div>
        <button type="button" class="admin-upload__remove" data-attachment-index="${i}" aria-label="Remove attachment">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
    `).join('');

    container.querySelectorAll('.admin-upload__remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.attachmentIndex, 10);
        removeTaskAttachment(idx);
      });
    });
  }

  async function submitTaskForm(isEdit) {
    const title = $('#taskTitle').value.trim();
    const deadline = $('#taskDeadline').value.trim();
    const trackId = $('#taskTrack').value;
    const weekId = $('#taskWeek').value;
    const description = $('#taskDescription').value.trim();
    const instructions = $('#taskInstructions').value.trim();
    const requirements = $('#taskRequirements').value.trim();
    const deliverable = $('#taskDeliverable').value.trim();
    const isPublished = $('#taskStatus').value === '1';
    const isRequired = $('#taskRequired').value === '1';

    $('#taskTitleError').textContent = '';
    $('#taskDeadlineError').textContent = '';
    $('#taskTrackError').textContent = '';
    $('#taskWeekError').textContent = '';
    $('#taskDescriptionError').textContent = '';

    let hasError = false;
    if (!title || title.length < 2) {
      $('#taskTitleError').textContent = 'Title must be at least 2 characters.';
      hasError = true;
    }
    if (!deadline) {
      $('#taskDeadlineError').textContent = 'Deadline is required.';
      hasError = true;
    }
    if (!trackId) {
      $('#taskTrackError').textContent = 'Track is required.';
      hasError = true;
    }
    if (!weekId) {
      $('#taskWeekError').textContent = 'Week is required.';
      hasError = true;
    }
    if (!description || description.length < 5) {
      $('#taskDescriptionError').textContent = 'Description must be at least 5 characters.';
      hasError = true;
    }
    if (hasError) return;

    try {
      const attachments = taskAttachments[currentTaskId] || { attachments: [] };
      const fileReference = {
        attachments: attachments.attachments.map((a) => ({
          name: a.name,
          size: a.size,
          type: a.type,
          reference: a.reference,
        })),
      };

      if (isEdit && currentTaskId) {
        await api('/api/tasks/' + currentTaskId, {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            deadline,
            description,
            instructions,
            requirements,
            deliverable,
            isPublished,
            isRequired,
            fileReference,
          }),
        });
        showToast('Task updated successfully.', 'success');
      } else {
        await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            trackId,
            weekId,
            title,
            deadline,
            description,
            instructions,
            requirements,
            deliverable,
            isPublished,
            isRequired,
            fileReference,
          }),
        });
        showToast('Task created successfully.', 'success');
      }

      closeTaskModal();
      loadTasks();
      loadOverview();
    } catch (err) {
      showToast('Failed to save task: ' + err.message, 'error');
    }
  }

  function closeTaskModal() {
    const modal = $('#taskModal');
    modal.classList.remove('is-visible');
    modal.setAttribute('aria-hidden', 'true');
    currentTaskId = null;
  }

  function confirmDeleteTask(id) {
    const task = allTasks.find((t) => String(t.id) === String(id));
    const taskTitle = task ? task.title : 'this task';

    VOLTIX.confirm({
      title: 'Delete this task?',
      message: 'Delete "' + taskTitle + '". This action cannot be undone.',
      note: 'If this task has submissions, they may be affected depending on the backend deletion rules.',
      confirmText: 'Delete Task',
      cancelText: 'Cancel',
      destructive: true,
    }).then((confirmed) => {
      if (!confirmed) return;
      deleteTargetTaskId = id;
      deleteTaskConfirmed();
    });
  }

  async function deleteTaskConfirmed() {
    if (!deleteTargetTaskId) return;
    try {
      await api('/api/tasks/' + deleteTargetTaskId, { method: 'DELETE' });
      showToast('Task deleted successfully.', 'success');
      loadTasks();
      loadOverview();
    } catch (err) {
      showToast('Failed to delete task: ' + err.message, 'error');
    } finally {
      deleteTargetTaskId = null;
    }
  }

  async function toggleTaskPublish(id, currentPublished) {
    const action = currentPublished === '1' ? 'unpublish' : 'publish';
    try {
      await api('/api/tasks/' + id + '/' + action, { method: 'PATCH' });
      const msg = currentPublished === '1' ? 'Task unpublished.' : 'Task published.';
      showToast(msg, 'success');
      loadTasks();
      loadOverview();
    } catch (err) {
      showToast('Failed to update task: ' + err.message, 'error');
    }
  }

  /* ======================================================================
     Submissions
     ====================================================================== */
  async function loadSubmissions() {
    const wrap = $('#submissionsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#submissionsTable');

    loading.hidden = true;
    empty.hidden = true;
    error.hidden = true;
    table.hidden = true;
    loading.hidden = false;

    try {
      const data = await api('/api/submissions');
      allSubmissions = data.submissions || [];
      renderSubmissionFilters();
      filterSubmissions();
    } catch (err) {
      loading.hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  function renderSubmissionFilters() {
    const trackSel = $('#subTrackFilter');
    const currentTrack = trackSel.value;
    trackSel.innerHTML = '<option value="">All Tracks</option>' +
      allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    trackSel.value = currentTrack;

    const weekSel = $('#subWeekFilter');
    const currentWeek = weekSel.value;
    const trackId = trackSel.value;
    let weeks = allWeeks;
    if (trackId) {
      weeks = allWeeks.filter((w) => String(w.track_id) === String(trackId));
    }
    weekSel.innerHTML = '<option value="">All Weeks</option>' +
      weeks.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml('Week ' + w.week_number + ': ' + w.title)}</option>`).join('');
    weekSel.value = currentWeek;

    const taskSel = $('#subTaskFilter');
    const currentTask = taskSel.value;
    taskSel.innerHTML = '<option value="">All Tasks</option>' +
      allTasks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`).join('');
    taskSel.value = currentTask;
  }

  function filterSubmissions() {
    const trackId = $('#subTrackFilter').value;
    const weekId = $('#subWeekFilter').value;
    const taskId = $('#subTaskFilter').value;
    const status = $('#subStatusFilter').value;
    const search = ($('#subSearch').value || '').trim().toLowerCase();

    let list = allSubmissions.slice();
    if (trackId) list = list.filter((s) => String(s.track_id) === String(trackId));
    if (weekId) list = list.filter((s) => String(s.week_id) === String(weekId));
    if (taskId) list = list.filter((s) => String(s.task_id) === String(taskId));
    if (status) list = list.filter((s) => s.status === status);
    if (search) list = list.filter((s) => (s.intern_name || '').toLowerCase().includes(search));

    const wrap = $('#submissionsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#submissionsTable');

    loading.hidden = true;
    error.hidden = true;
    empty.hidden = true;

    if (list.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = search ? 'No submissions match your search.' : 'No submissions found.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;

    const trackName = (id) => {
      const t = allTracks.find((x) => String(x.id) === String(id));
      return t ? t.name : ('Track ' + id);
    };

    $('#submissionsTableBody').innerHTML = list.map((s) => {
      const statusClass = s.status === 'approved' ? 'completed' : s.status === 'rejected' ? 'locked' : 'pending';
      const statusLabel = s.status === 'pending_review' ? 'Pending Review' : s.status.charAt(0).toUpperCase() + s.status.slice(1);
      return `<tr>
        <td class="text-white">${escapeHtml(s.intern_name)}</td>
        <td>${escapeHtml(trackName(s.track_id))}</td>
        <td>${escapeHtml(s.task_title)}</td>
        <td>${escapeHtml('Week ' + (s.week_number || '?'))}</td>
        <td>${escapeHtml(formatDateTime(s.submitted_at))}</td>
        <td><span class="status status--${statusClass}"><span class="status__dot" aria-hidden="true"></span>${escapeHtml(statusLabel)}</span></td>
        <td>
          <div class="admin-table__actions">
            <button class="btn btn--primary btn--sm" data-action="review-submission" data-id="${s.id}" type="button">Review</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function viewSubmissionReview(id) {
    currentSubmissionId = id;
    try {
      const data = await api('/api/submissions/' + id);
      const s = data.submission;
      const modal = $('#submissionReviewModal');
      const body = $('#submissionReviewModalBody');

      const track = allTracks.find((tr) => String(tr.id) === String(s.track_id));
      const task = allTasks.find((t) => String(t.id) === String(s.task_id));

      const attachments = listAttachments(s.file_reference);
      const attachmentsHtml = attachments.length > 0
        ? attachments.map((a) => `
            <div class="admin-upload__preview">
              <div class="admin-upload__preview-icon">${getFileIcon(a.type)}</div>
              <div class="admin-upload__preview-info">
                <div class="admin-upload__preview-name">${escapeHtml(a.name)}</div>
                <div class="admin-upload__preview-meta">${formatBytes(a.size)} · ${escapeHtml(a.type || 'unknown')}</div>
              </div>
            </div>
          `).join('')
        : '<p style="color:var(--text-muted);font-size:0.88rem;">No attachments.</p>';

      body.innerHTML = `
        <div class="admin-review">
          <div class="admin-review__section">
            <h4>Intern</h4>
            <div class="admin-review__field"><label>Name</label><div class="value">${escapeHtml(s.intern_name)}</div></div>
            <div class="admin-review__field"><label>Email</label><div class="value">${escapeHtml(s.intern_email)}</div></div>
            <div class="admin-review__field"><label>Track</label><div class="value">${escapeHtml(track ? track.name : 'Track ' + s.track_id)}</div></div>
          </div>
          <div class="admin-review__section">
            <h4>Task</h4>
            <div class="admin-review__field"><label>Title</label><div class="value">${escapeHtml(s.task_title)}</div></div>
            <div class="admin-review__field"><label>Week</label><div class="value">${escapeHtml('Week ' + (s.week_number || '?'))}</div></div>
            <div class="admin-review__field"><label>Submitted</label><div class="value">${escapeHtml(formatDateTime(s.submitted_at))}</div></div>
          </div>
          <div class="admin-review__section">
            <h4>Submission</h4>
            <div class="admin-review__field"><label>GitHub</label><div class="value">${s.github_url ? '<a href="' + escapeHtml(s.github_url) + '" target="_blank" rel="noopener">' + escapeHtml(s.github_url) + '</a>' : 'Not provided'}</div></div>
            <div class="admin-review__field"><label>Live Demo</label><div class="value">${s.live_demo_url ? '<a href="' + escapeHtml(s.live_demo_url) + '" target="_blank" rel="noopener">' + escapeHtml(s.live_demo_url) + '</a>' : 'Not provided'}</div></div>
            <div class="admin-review__field"><label>Figma</label><div class="value">${s.figma_url ? '<a href="' + escapeHtml(s.figma_url) + '" target="_blank" rel="noopener">' + escapeHtml(s.figma_url) + '</a>' : 'Not provided'}</div></div>
            <div class="admin-review__field"><label>Files</label><div class="value">${attachmentsHtml}</div></div>
            <div class="admin-review__field"><label>Notes</label><div class="value" style="white-space:pre-wrap;">${escapeHtml(s.notes || 'No notes provided.')}</div></div>
          </div>
          ${s.review_notes ? `
          <div class="admin-review__section">
            <h4>Previous Review</h4>
            <div class="admin-review__field"><label>Notes</label><div class="value" style="white-space:pre-wrap;">${escapeHtml(s.review_notes)}</div></div>
            <div class="admin-review__field"><label>Reviewed At</label><div class="value">${escapeHtml(formatDateTime(s.reviewed_at))}</div></div>
          </div>` : ''}
          <div class="admin-review__section">
            <h4>Review Action</h4>
            <div class="admin-form__group">
              <label for="reviewNotes">Review Notes</label>
              <textarea id="reviewNotes" class="admin-form__textarea" rows="3" placeholder="Add feedback for the intern..."></textarea>
            </div>
            <div class="admin-review__actions">
              <button class="btn btn--ghost btn--lg" id="reviewClose">Close</button>
              <button class="btn btn--primary btn--lg" id="reviewReject" style="background:linear-gradient(135deg,#F87171,#EF4444);box-shadow:0 8px 30px rgba(248,113,113,0.35);">Reject</button>
              <button class="btn btn--primary btn--lg" id="reviewApprove">Approve</button>
            </div>
          </div>
        </div>
      `;

      modal.classList.add('is-visible');
      modal.setAttribute('aria-hidden', 'false');

      $('#reviewClose').addEventListener('click', () => {
        modal.classList.remove('is-visible');
        modal.setAttribute('aria-hidden', 'true');
        currentSubmissionId = null;
      });

      $('#reviewApprove').addEventListener('click', async () => {
        const reviewNotes = $('#reviewNotes').value.trim();
        try {
          await api('/api/submissions/' + id + '/review', {
            method: 'PATCH',
            body: JSON.stringify({ status: 'approved', reviewNotes }),
          });
          showToast('Submission approved successfully.', 'success');
          modal.classList.remove('is-visible');
          modal.setAttribute('aria-hidden', 'true');
          currentSubmissionId = null;
          loadSubmissions();
          loadOverview();
        } catch (err) {
          showToast('Failed to approve submission: ' + err.message, 'error');
        }
      });

      $('#reviewReject').addEventListener('click', async () => {
        const confirmed = await VOLTIX.confirm({
          title: 'Reject this submission?',
          message: 'The intern will be notified that their submission was rejected and may resubmit if allowed.',
          confirmText: 'Reject Submission',
          cancelText: 'Cancel',
          destructive: true,
        });
        if (!confirmed) return;
        const reviewNotes = $('#reviewNotes').value.trim();
        try {
          await api('/api/submissions/' + id + '/review', {
            method: 'PATCH',
            body: JSON.stringify({ status: 'rejected', reviewNotes }),
          });
          showToast('Submission rejected.', 'success');
          modal.classList.remove('is-visible');
          modal.setAttribute('aria-hidden', 'true');
          currentSubmissionId = null;
          loadSubmissions();
          loadOverview();
        } catch (err) {
          showToast('Failed to reject submission: ' + err.message, 'error');
        }
      });
    } catch (err) {
      showToast('Failed to load submission: ' + err.message, 'error');
    }
  }

  /* ======================================================================
      Certificates
      ====================================================================== */
  let allCertificates = [];

  async function loadCertificates() {
    const wrap = $('#certificatesTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#certificatesTable');

    loading.hidden = true;
    empty.hidden = true;
    error.hidden = true;
    table.hidden = true;
    loading.hidden = false;

    try {
      const data = await api('/api/certificates/admin-list');
      allCertificates = data.interns || [];
      renderCertificateFilters();
      filterCertificates();
    } catch (err) {
      loading.hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  function renderCertificateFilters() {
    const trackSel = $('#certTrackFilter');
    const current = trackSel.value;
    trackSel.innerHTML = '<option value="">All Tracks</option>' +
      allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    trackSel.value = current;
  }

  function filterCertificates() {
    const trackId = $('#certTrackFilter').value;
    const status = $('#certStatusFilter').value;
    const search = ($('#certSearch').value || '').trim().toLowerCase();

    let list = allCertificates.slice();
    if (trackId) list = list.filter((u) => String(u.track_id) === String(trackId));
    if (status === 'eligible') list = list.filter((u) => u.certificate_status === 'eligible');
    if (status === 'issued') list = list.filter((u) => u.certificate_status === 'issued');
    if (status === 'not_eligible') list = list.filter((u) => u.certificate_status === 'not_eligible');
    if (search) list = list.filter((u) => (u.full_name || '').toLowerCase().includes(search) || (u.email || '').toLowerCase().includes(search));

    const wrap = $('#certificatesTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#certificatesTable');

    loading.hidden = true;
    error.hidden = true;
    empty.hidden = true;

    if (list.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = search ? 'No certificates match your search.' : 'No certificates found.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;

    const trackName = (id) => {
      const t = allTracks.find((x) => String(x.id) === String(id));
      return t ? t.name : ('Track ' + id);
    };

    const statusBadge = (status) => {
      if (status === 'issued') return '<span class="status status--completed"><span class="status__dot" aria-hidden="true"></span>Issued</span>';
      if (status === 'eligible') return '<span class="status status--available"><span class="status__dot" aria-hidden="true"></span>Eligible</span>';
      return '<span class="status status--locked"><span class="status__dot" aria-hidden="true"></span>Not Eligible</span>';
    };

    $('#certificatesTableBody').innerHTML = list.map((u) => {
      const pct = u.progress ? u.progress.completion_percentage : 0;
      const actions = [];
      if (u.certificate_status === 'eligible') {
        actions.push(`<button class="btn btn--primary btn--sm" data-action="issue-certificate" data-id="${u.id}" data-track="${u.track_id}" type="button">Generate Certificate</button>`);
      } else if (u.certificate_status === 'issued') {
        actions.push(`<button class="btn btn--ghost btn--sm" data-action="view-certificate" data-id="${u.certificate_id}" type="button">View</button>`);
      }
      return `<tr>
        <td class="text-white">${escapeHtml(u.full_name)}</td>
        <td>${escapeHtml(trackName(u.track_id))}</td>
        <td>${pct}%</td>
        <td>${statusBadge(u.certificate_status)}</td>
        <td>${u.certificate_id ? escapeHtml(u.certificate_id) : '<span style="color:var(--text-dim)">—</span>'}</td>
        <td>${u.issued_at ? escapeHtml(formatDateTime(u.issued_at)) : '<span style="color:var(--text-dim)">—</span>'}</td>
        <td>
          <div class="admin-table__actions">
            ${actions.join('')}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function issueCertificate(internId, trackId) {
    try {
      const data = await api('/api/certificates/issue', {
        method: 'POST',
        body: JSON.stringify({ internId: Number(internId), trackId: Number(trackId) }),
      });
      const cert = data && data.certificate;
      showToast('Certificate issued successfully.', 'success');
      await loadCertificates();
      if (cert) {
        await viewCertificate(cert.certificate_id);
      }
    } catch (err) {
      showToast('Failed to issue certificate: ' + err.message, 'error');
    }
  }

  async function viewCertificate(certificateId) {
    try {
      const data = await api('/api/certificates/verify/' + encodeURIComponent(certificateId));
      const cert = data.certificate;
      const modal = $('#certificateModal');
      const body = $('#certificateModalBody');

      const verificationUrl = (window.location.origin + window.location.pathname.replace(/\/[^\/]*$/, '/') + 'verify.html?id=' + encodeURIComponent(certificateId)).replace(/\\/g, '/');

      body.innerHTML = `
        <div class="certificate-preview" id="certificatePreview">
          <div class="certificate-preview__inner">
            <div class="certificate-preview__header">
              <img src="assets/logo.png" alt="VOLTIX logo" class="certificate-preview__logo">
              <div class="certificate-preview__brand">
                <h2>VOLTIX</h2>
                <span>Internship Program 2026</span>
              </div>
            </div>
            <div class="certificate-preview__divider"></div>
            <div class="certificate-preview__body">
              <p class="certificate-preview__intro">This is to certify that</p>
              <h1 class="certificate-preview__name">${escapeHtml(cert.intern_name)}</h1>
              <p class="certificate-preview__text">Has successfully completed the</p>
              <p class="certificate-preview__program">VOLTIX Internship Program 2026</p>
              <p class="certificate-preview__track">Track: <strong>${escapeHtml(cert.track_name)}</strong></p>
              <p class="certificate-preview__statement">
                The intern has demonstrated commitment, completed all required tasks, and met the standards of the program.
              </p>
            </div>
            <div class="certificate-preview__footer">
              <div class="certificate-preview__id">
                <span>Certificate ID</span>
                <strong>${escapeHtml(cert.certificate_id)}</strong>
              </div>
              <div class="certificate-preview__date">
                <span>Issue Date</span>
                <strong>${escapeHtml(formatDateTime(cert.issued_at))}</strong>
              </div>
              <div class="certificate-preview__qr" id="certificateQr"></div>
              <div class="certificate-preview__signature">
                <div class="certificate-preview__sig-line"></div>
                <span>Authorized Signature</span>
              </div>
            </div>
          </div>
        </div>
        <div class="modal__actions">
          <button class="btn btn--ghost btn--lg" id="certCloseBtn">Close</button>
          <button class="btn btn--primary btn--lg" id="certPrintBtn">Print / Save as PDF</button>
        </div>
      `;

      modal.classList.add('is-visible');
      modal.setAttribute('aria-hidden', 'false');

      $('#certCloseBtn').addEventListener('click', () => {
        modal.classList.remove('is-visible');
        modal.setAttribute('aria-hidden', 'true');
      });

      $('#certPrintBtn').addEventListener('click', () => {
        window.print();
      });

      if (typeof QRCode !== 'undefined') {
        try {
          QRCode.toCanvas(document.createElement('canvas'), verificationUrl, { width: 120, margin: 1 }, function (error, canvas) {
            if (!error) {
              const qrContainer = document.getElementById('certificateQr');
              if (qrContainer) {
                qrContainer.innerHTML = '';
                qrContainer.appendChild(canvas);
              }
            }
          });
        } catch {
          const qrContainer = document.getElementById('certificateQr');
          if (qrContainer) {
            qrContainer.innerHTML = '<span style="font-size:0.8rem;color:var(--text-dim)">QR: ' + escapeHtml(verificationUrl) + '</span>';
          }
        }
      }
    } catch (err) {
      showToast('Failed to load certificate: ' + err.message, 'error');
    }
  }

  /* ======================================================================
      Navigation
      ====================================================================== */
  function showPage(page) {
    currentPage = page;
    $$('.admin-page').forEach((el) => el.classList.remove('is-active'));
    const target = $('#page-' + page);
    if (target) target.classList.add('is-active');

    $$('.admin-nav-item[data-page]').forEach((el) => el.classList.toggle('is-active', el.dataset.page === page));

    const titles = {
      overview: 'Overview',
      applications: 'Applications',
      interns: 'Interns',
      tasks: 'Tasks',
      submissions: 'Submissions',
      certificates: 'Certificates',
    };
    $('#pageTitle').textContent = titles[page] || 'Dashboard';

    if (page === 'overview') loadOverview();
    if (page === 'applications') loadApplications();
    if (page === 'interns') loadInterns();
    if (page === 'tasks') loadTasks();
    if (page === 'submissions') loadSubmissions();
    if (page === 'certificates') loadCertificates();
  }

  /* ======================================================================
     Overview
     ====================================================================== */
  async function loadOverview() {
    const cards = $$('#overviewStats .admin-stat-card');
    cards.forEach((c) => {
      c.dataset.state = 'loading';
      c.querySelector('.admin-stat-card__value').textContent = '--';
    });

    try {
      const data = await api('/api/admin/stats');
      const s = data.stats || {};
      const map = [
        ['Total Applications', s.total_applications],
        ['Pending Applications', s.pending_applications],
        ['Accepted Interns', s.accepted_applications],
        ['Active Interns', s.active_interns],
        ['Completed Interns', s.completed_interns],
        ['Total Tasks', s.total_tasks],
        ['Pending Submissions', s.pending_reviews],
        ['Certificate Eligible', s.certificate_eligible_interns],
      ];
      cards.forEach((c, i) => {
        const val = map[i] ? map[i][1] : '--';
        c.dataset.state = 'success';
        c.querySelector('.admin-stat-card__value').textContent = val != null ? val : '0';
      });
    } catch (err) {
      cards.forEach((c) => {
        c.dataset.state = 'error';
        c.querySelector('.admin-stat-card__value').textContent = '!';
      });
    }
  }

  /* ======================================================================
     Applications
     ====================================================================== */
  async function loadApplications() {
    const wrap = $('#applicationsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#applicationsTable');

    loading.hidden = true;
    empty.hidden = true;
    error.hidden = true;
    table.hidden = true;

    loading.hidden = false;

    try {
      const data = await api('/api/applications');
      allApplications = data.applications || [];
      renderApplicationFilters();
      filterApplications();
    } catch (err) {
      loading.hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  function renderApplicationFilters() {
    const trackSel = $('#appTrackFilter');
    const current = trackSel.value;
    trackSel.innerHTML = '<option value="">All Tracks</option>' +
      allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    trackSel.value = current;
  }

  function filterApplications() {
    const trackId = $('#appTrackFilter').value;
    const status = $('#appStatusFilter').value;
    const search = ($('#appSearch').value || '').trim().toLowerCase();

    let list = allApplications.slice();
    if (trackId) list = list.filter((a) => String(a.track_id) === String(trackId));
    if (status) list = list.filter((a) => a.status === status);
    if (search) list = list.filter((a) => (a.full_name || '').toLowerCase().includes(search) || (a.email || '').toLowerCase().includes(search));

    const wrap = $('#applicationsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#applicationsTable');

    loading.hidden = true;
    error.hidden = true;
    empty.hidden = true;

    if (list.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = search ? 'No applications match your search.' : 'No applications yet.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;

    const trackName = (id) => {
      const t = allTracks.find((x) => String(x.id) === String(id));
      return t ? t.name : ('Track ' + id);
    };

    $('#applicationsTableBody').innerHTML = list.map((a) => {
      const date = a.submitted_at ? a.submitted_at.split('T')[0] : '';
      const statusClass = a.status === 'accepted' ? 'completed' : a.status === 'rejected' ? 'locked' : 'pending';
      return `<tr>
        <td class="text-white">${escapeHtml(a.full_name)}</td>
        <td>${escapeHtml(a.email)}</td>
        <td>${escapeHtml(a.university)}</td>
        <td>${escapeHtml(trackName(a.track_id))}</td>
        <td>${escapeHtml(a.age)}</td>
        <td>${escapeHtml(date)}</td>
        <td><span class="status status--${statusClass}"><span class="status__dot" aria-hidden="true"></span>${escapeHtml(a.status)}</span></td>
        <td>
          <div class="admin-table__actions">
            <button class="btn btn--ghost btn--sm" data-action="view-application" data-id="${a.id}" type="button">View</button>
            <button class="btn btn--primary btn--sm" data-action="accept-application" data-id="${a.id}" type="button">Accept</button>
            <button class="btn btn--ghost btn--sm" data-action="reject-application" data-id="${a.id}" type="button">Reject</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function viewApplication(id) {
    try {
      const data = await api('/api/applications/' + id);
      const a = data.application;
      const track = allTracks.find((t) => String(t.id) === String(a.track_id));
      const modal = $('#applicationModal');
      const body = $('#applicationModalBody');

      body.innerHTML = `
        <div class="modal__section">
          <h4>Personal Information</h4>
          <div class="modal__grid">
            <div class="modal__field"><label>Full Name</label><div class="value">${escapeHtml(a.full_name)}</div></div>
            <div class="modal__field"><label>Email</label><div class="value">${escapeHtml(a.email)}</div></div>
            <div class="modal__field"><label>Phone</label><div class="value">${escapeHtml(a.phone)}</div></div>
            <div class="modal__field"><label>Age</label><div class="value">${escapeHtml(a.age)}</div></div>
            <div class="modal__field"><label>University</label><div class="value">${escapeHtml(a.university)}</div></div>
            <div class="modal__field"><label>Faculty / Major</label><div class="value">${escapeHtml(a.faculty)}</div></div>
            <div class="modal__field"><label>Track</label><div class="value">${escapeHtml(track ? track.name : 'Track ' + a.track_id)}</div></div>
            <div class="modal__field"><label>Skill Level</label><div class="value">${escapeHtml(a.skill_level || 'N/A')}</div></div>
            <div class="modal__field modal__field--full"><label>Portfolio</label><div class="value"><a href="${escapeHtml(a.portfolio_url || '#')}" target="_blank" rel="noopener">${escapeHtml(a.portfolio_url || 'N/A')}</a></div></div>
            <div class="modal__field modal__field--full"><label>Motivation</label><div class="value value--muted">${escapeHtml(a.motivation)}</div></div>
          </div>
        </div>
        <div class="modal__section">
          <h4>Application Status</h4>
          <div class="modal__grid">
            <div class="modal__field"><label>Status</label><div class="value"><span class="status status--${a.status === 'accepted' ? 'completed' : a.status === 'rejected' ? 'locked' : 'pending'}"><span class="status__dot" aria-hidden="true"></span>${escapeHtml(a.status)}</span></div></div>
            <div class="modal__field"><label>Submitted</label><div class="value">${escapeHtml((a.submitted_at || '').split('T')[0])}</div></div>
          </div>
          ${a.status === 'accepted' ? '<div class="modal__actions" style="margin-top:16px;"><button class="btn btn--ghost btn--sm" data-action="resend-acceptance-email" data-id="' + a.id + '" type="button">Resend Acceptance Email</button></div>' : ''}
        </div>
      `;

      modal.classList.add('is-visible');
      modal.setAttribute('aria-hidden', 'false');
    } catch (err) {
      showToast('Failed to load application: ' + err.message, 'error');
    }
  }

  async function updateApplicationStatus(id, status) {
    if (status === 'rejected') {
      const confirmed = await VOLTIX.confirm({
        title: 'Reject this application?',
        message: 'The applicant will be marked as rejected and notified by email.',
        confirmText: 'Reject Application',
        cancelText: 'Cancel',
        destructive: true,
      });
      if (!confirmed) return;
    }
    try {
      const res = await api('/api/applications/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadApplications();
      const warning = res && res.warning;
      if (warning) {
        showToast(warning, 'error');
      } else if (status === 'accepted') {
        showToast('Application accepted. Intern account created.', 'success');
      } else {
        showToast('Application ' + status + ' successfully.', 'success');
      }
    } catch (err) {
      showToast('Failed to update status: ' + err.message, 'error');
    }
  }

  async function resendAcceptanceEmail(id) {
    try {
      const res = await api('/api/applications/' + id + '/resend-email', {
        method: 'POST',
      });
      const warning = res && res.warning;
      if (warning) {
        showToast(warning, 'error');
      } else if (res && res.emailSent) {
        showToast('Acceptance email resent successfully.', 'success');
      } else {
        showToast('Failed to resend acceptance email.', 'error');
      }
    } catch (err) {
      showToast('Failed to resend email: ' + err.message, 'error');
    }
  }

  /* ======================================================================
     Interns
     ====================================================================== */
  async function loadInterns() {
    const wrap = $('#internsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#internsTable');

    loading.hidden = true;
    empty.hidden = true;
    error.hidden = true;
    table.hidden = true;
    loading.hidden = false;

    try {
      const data = await api('/api/admin/interns');
      allInterns = data.interns || [];
      renderInternFilters();
      filterInterns();
    } catch (err) {
      loading.hidden = true;
      error.textContent = err.message;
      error.hidden = false;
    }
  }

  function renderInternFilters() {
    const trackSel = $('#internTrackFilter');
    const current = trackSel.value;
    trackSel.innerHTML = '<option value="">All Tracks</option>' +
      allTracks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    trackSel.value = current;
  }

  function filterInterns() {
    const trackId = $('#internTrackFilter').value;
    const status = $('#internStatusFilter').value;
    const search = ($('#internSearch').value || '').trim().toLowerCase();

    let list = allInterns.slice();
    if (trackId) list = list.filter((u) => String(u.track_id) === String(trackId));
    if (status === 'eligible') list = list.filter((u) => u.certificate_eligible);
    if (status === 'in_progress') list = list.filter((u) => !u.certificate_eligible);
    if (search) list = list.filter((u) => (u.full_name || '').toLowerCase().includes(search) || (u.email || '').toLowerCase().includes(search));

    const wrap = $('#internsTableWrap');
    const loading = $(`.admin-loading[data-state="loading"]`, wrap);
    const empty = $(`.admin-empty[data-state="empty"]`, wrap);
    const error = $(`.admin-error[data-state="error"]`, wrap);
    const table = $('#internsTable');

    loading.hidden = true;
    error.hidden = true;
    empty.hidden = true;

    if (list.length === 0) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = search ? 'No interns match your search.' : 'No interns found.';
      return;
    }

    empty.hidden = true;
    table.hidden = false;

    const trackName = (id) => {
      const t = allTracks.find((x) => String(x.id) === String(id));
      return t ? t.name : ('Track ' + id);
    };

    $('#internsTableBody').innerHTML = list.map((u) => {
      const pct = u.progress ? u.progress.completion_percentage : 0;
      const completed = u.progress ? u.progress.completed_tasks : 0;
      const remaining = u.progress ? u.progress.remaining_tasks : 0;
      const cert = u.certificate_eligible ? 'Eligible' : 'Not yet';
      const certClass = u.certificate_eligible ? 'completed' : 'locked';
      return `<tr>
        <td class="text-white">${escapeHtml(u.full_name)}</td>
        <td>${escapeHtml(u.email)}</td>
        <td>${escapeHtml(trackName(u.track_id))}</td>
        <td>
          <div class="admin-progress-mini">
            <div class="admin-progress-mini__bar"><span class="admin-progress-mini__fill" style="width:${pct}%"></span></div>
            <span class="admin-progress-mini__text">${pct}%</span>
          </div>
        </td>
        <td>${completed}</td>
        <td>${remaining}</td>
        <td><span class="status status--${certClass}"><span class="status__dot" aria-hidden="true"></span>${cert}</span></td>
        <td>
          <div class="admin-table__actions">
            <button class="btn btn--ghost btn--sm" data-action="view-intern" data-id="${u.id}" type="button">View</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  async function viewIntern(id) {
    try {
      const data = await api('/api/admin/interns/' + id);
      const u = data.intern;
      const track = allTracks.find((t) => String(t.id) === String(u.track_id));
      const modal = $('#internModal');
      const body = $('#internModalBody');
      const pct = u.progress ? u.progress.completion_percentage : 0;

      const weeklyHtml = (u.weekly_progress || []).map((w) => {
        const wPct = w.total_tasks > 0 ? Math.round((w.completed_tasks / w.total_tasks) * 100) : 0;
        return `<div class="admin-week-card">
          <div class="admin-week-card__title">Week ${escapeHtml(String(w.week_number).padStart(2, '0'))}</div>
          <div class="admin-week-card__bar"><span class="admin-week-card__fill" style="width:${wPct}%"></span></div>
          <div class="admin-week-card__meta">${w.completed_tasks} / ${w.total_tasks} tasks</div>
        </div>`;
      }).join('');

      body.innerHTML = `
        <div class="modal__section">
          <h4>Personal Information</h4>
          <div class="modal__grid">
            <div class="modal__field"><label>Full Name</label><div class="value">${escapeHtml(u.full_name)}</div></div>
            <div class="modal__field"><label>Email</label><div class="value">${escapeHtml(u.email)}</div></div>
            <div class="modal__field"><label>Track</label><div class="value">${escapeHtml(track ? track.name : 'N/A')}</div></div>
            <div class="modal__field"><label>Joined</label><div class="value">${escapeHtml((u.created_at || '').split('T')[0])}</div></div>
          </div>
        </div>
        <div class="modal__section">
          <h4>Internship Progress</h4>
          <div class="modal__grid">
            <div class="modal__field"><label>Overall Completion</label><div class="value">${pct}%</div></div>
            <div class="modal__field"><label>Completed Tasks</label><div class="value">${u.progress ? u.progress.completed_tasks : 0}</div></div>
            <div class="modal__field"><label>Remaining Tasks</label><div class="value">${u.progress ? u.progress.remaining_tasks : 0}</div></div>
            <div class="modal__field"><label>Pending Reviews</label><div class="value">${u.progress ? u.progress.pending_reviews : 0}</div></div>
            <div class="modal__field"><label>Rejected Submissions</label><div class="value">${u.progress ? u.progress.rejected_tasks : 0}</div></div>
            <div class="modal__field"><label>Certificate Eligibility</label><div class="value"><span class="status status--${u.certificate_eligible ? 'completed' : 'locked'}"><span class="status__dot" aria-hidden="true"></span>${u.certificate_eligible ? 'Eligible' : 'Not yet'}</span></div></div>
          </div>
        </div>
        <div class="modal__section">
          <h4>Weekly Progress</h4>
          <div class="admin-week-grid">${weeklyHtml || '<p style="color:var(--text-muted)">No weekly data available.</p>'}</div>
        </div>
      `;

      modal.classList.add('is-visible');
      modal.setAttribute('aria-hidden', 'false');
    } catch (err) {
      showToast('Failed to load intern: ' + err.message, 'error');
    }
  }

  /* ======================================================================
     Event wiring
     ====================================================================== */
  function wireEvents() {
    /* Login */
    const loginForm = $('#adminLoginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', handleLogin);
    }

    /* Logout */
    const logoutBtn = $('#logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', handleLogout);
    }

    /* Sidebar nav */
    $$('.admin-nav-item[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => showPage(btn.dataset.page));
    });

    /* Sidebar burger (mobile) */
    const burger = $('#sidebarBurger');
    const sidebar = $('#adminSidebar');
    if (burger && sidebar) {
      burger.addEventListener('click', () => {
        const isOpen = sidebar.classList.toggle('is-open');
        burger.classList.toggle('is-open', isOpen);
        burger.setAttribute('aria-expanded', String(isOpen));
      });
    }

    /* Application filters */
    $('#appTrackFilter')?.addEventListener('change', filterApplications);
    $('#appStatusFilter')?.addEventListener('change', filterApplications);
    $('#appSearch')?.addEventListener('input', filterApplications);

    /* Intern filters */
    $('#internTrackFilter')?.addEventListener('change', filterInterns);
    $('#internStatusFilter')?.addEventListener('change', filterInterns);
    $('#internSearch')?.addEventListener('input', filterInterns);

    /* Application actions (delegated) */
    $('#applicationsTableBody')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      if (action === 'view-application') return viewApplication(id);
      if (action === 'accept-application') return updateApplicationStatus(id, 'accepted');
      if (action === 'reject-application') return updateApplicationStatus(id, 'rejected');
    });

    /* Application modal actions (delegated) */
    $('#applicationModalBody')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action="resend-acceptance-email"]');
      if (!btn) return;
      await resendAcceptanceEmail(btn.dataset.id);
    });

    /* Intern actions (delegated) */
    $('#internsTableBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action="view-intern"]');
      if (!btn) return;
      viewIntern(btn.dataset.id);
    });

    /* Task filters */
    $('#taskTrackFilter')?.addEventListener('change', filterTasks);
    $('#taskWeekFilter')?.addEventListener('change', filterTasks);
    $('#taskStatusFilter')?.addEventListener('change', filterTasks);
    $('#taskSearch')?.addEventListener('input', filterTasks);

    /* Submission filters */
    $('#subTrackFilter')?.addEventListener('change', filterSubmissions);
    $('#subWeekFilter')?.addEventListener('change', filterSubmissions);
    $('#subTaskFilter')?.addEventListener('change', filterSubmissions);
    $('#subStatusFilter')?.addEventListener('change', filterSubmissions);
    $('#subSearch')?.addEventListener('input', filterSubmissions);

    /* Task actions (delegated) */
    $('#tasksTableBody')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      if (action === 'view-task') return viewTaskDetail(id);
      if (action === 'edit-task') return openTaskModal('edit', id);
      if (action === 'delete-task') return confirmDeleteTask(id);
      if (action === 'toggle-publish') return toggleTaskPublish(id, btn.dataset.published);
    });

    /* Submission actions (delegated) */
    $('#submissionsTableBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action="review-submission"]');
      if (!btn) return;
      viewSubmissionReview(btn.dataset.id);
    });

    /* Certificate filters */
    $('#certTrackFilter')?.addEventListener('change', filterCertificates);
    $('#certStatusFilter')?.addEventListener('change', filterCertificates);
    $('#certSearch')?.addEventListener('input', filterCertificates);

    /* Certificate actions (delegated) */
    $('#certificatesTableBody')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'issue-certificate') return issueCertificate(btn.dataset.id, btn.dataset.track);
      if (action === 'view-certificate') return viewCertificate(btn.dataset.id);
    });

    /* Create task button */
    $('#createTaskBtn')?.addEventListener('click', () => openTaskModal('create'));

    /* Modal close buttons */
    $('#taskModalClose')?.addEventListener('click', closeTaskModal);
    $('#taskDetailModalClose')?.addEventListener('click', () => {
      $('#taskDetailModal').classList.remove('is-visible');
      $('#taskDetailModal').setAttribute('aria-hidden', 'true');
    });
    $('#subReviewModalClose')?.addEventListener('click', () => {
      $('#submissionReviewModal').classList.remove('is-visible');
      $('#submissionReviewModal').setAttribute('aria-hidden', 'true');
      currentSubmissionId = null;
    });
    $('#certModalClose')?.addEventListener('click', () => {
      $('#certificateModal').classList.remove('is-visible');
      $('#certificateModal').setAttribute('aria-hidden', 'true');
    });

    /* Close modals on overlay click */
    ['taskModal', 'taskDetailModal', 'submissionReviewModal', 'applicationModal', 'internModal', 'certificateModal'].forEach((id) => {
      $(`#${id}`)?.addEventListener('click', (e) => {
        if (e.target.id === id) {
          $(`#${id}`).classList.remove('is-visible');
          $(`#${id}`).setAttribute('aria-hidden', 'true');
          if (id === 'taskModal') { currentTaskId = null; }
          if (id === 'submissionReviewModal') { currentSubmissionId = null; }
        }
      });
    });

    /* Escape closes modals */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['taskModal', 'taskDetailModal', 'submissionReviewModal', 'applicationModal', 'internModal', 'certificateModal'].forEach((id) => {
          const m = $(`#${id}`);
          if (m && m.classList.contains('is-visible')) {
            m.classList.remove('is-visible');
            m.setAttribute('aria-hidden', 'true');
            if (id === 'taskModal') { currentTaskId = null; }
            if (id === 'submissionReviewModal') { currentSubmissionId = null; }
          }
        });
      }
    });
  }

  /* ======================================================================
     Init
     ====================================================================== */
  async function init() {
    wireEvents();

    if (isAdminPage()) {
      const token = getCookie(AUTH_COOKIE);
      if (!token) {
        window.location.href = 'admin-login.html';
        return;
      }

      const authed = await ensureAuth();
      if (!authed) {
        window.location.href = 'tasks.html';
        return;
      }

      try {
        const [tracksData, weeksData] = await Promise.all([
          api('/api/tracks'),
          api('/api/weeks'),
        ]);
        allTracks = tracksData.tracks || [];
        allWeeks = weeksData.weeks || [];
      } catch {
        allTracks = [];
        allWeeks = [];
      }
      showPage('overview');
      return;
    }

    if ($('#internLoginForm')) {
      ensureInternAuth().then((authed) => {
        if (authed) window.location.href = 'tasks.html';
      });
      $('#internLoginForm').addEventListener('submit', handleLogin);
      return;
    }

    if ($('#adminLoginForm')) {
      ensureAuth().then((authed) => {
        if (authed) window.location.href = 'admin-dashboard.html';
      });
      $('#adminLoginForm').addEventListener('submit', handleLogin);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
