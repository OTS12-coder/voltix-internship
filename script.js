/* ==========================================================================
   VOLTIX INTERNSHIP — script.js
   --------------------------------------------------------------------------
   Vanilla JS only, mirroring the interaction patterns from the main VOLTIX
   site (navbar scroll/mobile menu, scroll-reveal, ripple buttons, back-to-
   top). Includes real backend integration for the internship application.
   ========================================================================== */

(function () {
  'use strict';

  /* 1. Footer year -------------------------------------------------------- */
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* 2. Navbar: blur on scroll + mobile menu -------------------------------- */
  const navbar = document.getElementById('navbar');
  const burgerBtn = document.getElementById('burgerBtn');

  function onScrollNav() {
    if (window.scrollY > 24) navbar.classList.add('is-scrolled');
    else navbar.classList.remove('is-scrolled');
  }
  onScrollNav();
  window.addEventListener('scroll', onScrollNav, { passive: true });

  if (burgerBtn) {
    burgerBtn.addEventListener('click', () => {
      const isOpen = navbar.classList.toggle('mobile-open');
      burgerBtn.classList.toggle('is-open', isOpen);
      burgerBtn.setAttribute('aria-expanded', String(isOpen));
    });

    document.querySelectorAll('#navLinks a').forEach(link => {
      link.addEventListener('click', () => {
        navbar.classList.remove('mobile-open');
        burgerBtn.classList.remove('is-open');
        burgerBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* 3. Scroll reveal via IntersectionObserver ------------------------------ */
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -60px 0px' });

  document.querySelectorAll('[data-reveal]').forEach(el => revealObserver.observe(el));

  /* 4. Back to top ---------------------------------------------------------- */
  const backToTop = document.getElementById('backToTop');
  if (backToTop) {
    window.addEventListener('scroll', () => {
      backToTop.classList.toggle('is-visible', window.scrollY > 600);
    }, { passive: true });
    backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /* 5. Button ripple effect -------------------------------------------------- */
  document.querySelectorAll('.ripple').forEach(btn => {
    btn.addEventListener('click', function (e) {
      const rect = this.getBoundingClientRect();
      const ripple = document.createElement('span');
      const size = Math.max(rect.width, rect.height);
      ripple.className = 'ripple-effect';
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
      ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
      this.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove());
    });
  });

  /* Backend configuration --------------------------------------------------- */
  window.VOLTIX_API_BASE = window.VOLTIX_API_BASE || '';
  const API_BASE = (window.VOLTIX_API_BASE || '').replace(/\/$/, '');

  /* 6. Application state from backend -------------------------------------- */
  async function loadApplicationState() {
    if (!API_BASE) {
      window.showApplicationState('open');
      return;
    }
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(API_BASE + '/api/config/public', { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error('Config fetch failed');
      const data = await res.json();
      const open = data?.data?.config?.applicationsOpen !== false;
      window.showApplicationState(open ? 'open' : 'closed');
    } catch {
      window.showApplicationState('open');
    }
  }

  loadApplicationState();

  /* 7. Internship application form ------------------------------------------ */
  const form = document.getElementById('internshipForm');
  const formOpen = document.getElementById('formOpen');
  const formSuccess = document.getElementById('formSuccess');
  const formClosed = document.getElementById('formClosed');
  const submitBtn = document.getElementById('submitBtn');

  let isSubmitting = false;

  if (form) {

    const fields = {
      fullName:   { el: document.getElementById('fullName'),   error: document.getElementById('fullNameError'),   validate: v => { const t = v.trim(); return t.length >= 2 && t.length <= 60; }, message: 'Please enter your full name (2–60 characters).' },
      email:      { el: document.getElementById('email'),      error: document.getElementById('emailError'),      validate: v => { const t = v.trim(); return t.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t); }, message: 'Please enter a valid email address.' },
      phone:      { el: document.getElementById('phone'),      error: document.getElementById('phoneError'),      validate: v => { const d = v.replace(/\D/g, ''); return d.length >= 7 && d.length <= 15; }, message: 'Please enter a valid phone number (at least 7 digits).' },
      university: { el: document.getElementById('university'), error: document.getElementById('universityError'), validate: v => { const t = v.trim(); return t.length >= 2 && t.length <= 80; }, message: 'Please enter your university name.' },
      faculty:    { el: document.getElementById('faculty'),    error: document.getElementById('facultyError'),    validate: v => { const t = v.trim(); return t.length >= 2 && t.length <= 80; }, message: 'Please enter your faculty or major.' },
      age:        { el: document.getElementById('age'),        error: document.getElementById('ageError'),        validate: v => { const n = parseInt(v, 10); return !isNaN(n) && n >= 18 && n <= 99; }, message: 'You must be 18 or older to apply.' },
      portfolio:  { el: document.getElementById('portfolio'),  error: document.getElementById('portfolioError'),  validate: v => { const t = v.trim(); return t === '' || (t.length <= 200 && /^https?:\/\/.+/.test(t)); }, message: 'Please enter a valid URL starting with http:// or https://.' },
      motivation: { el: document.getElementById('motivation'), error: document.getElementById('motivationError'), validate: v => { const t = v.trim(); return t.length >= 20 && t.length <= 1000; }, message: 'Please write at least 20 characters about your motivation.' },
    };

    function showError(field, message) {
      field.error.textContent = message;
      field.el.setAttribute('aria-invalid', 'true');
      field.el.parentElement.classList.add('is-invalid');
    }

    function clearError(field) {
      field.error.textContent = '';
      field.el.removeAttribute('aria-invalid');
      field.el.parentElement.classList.remove('is-invalid');
    }

    function validateForm() {
      let isValid = true;
      let firstInvalid = null;
      Object.keys(fields).forEach(key => {
        const field = fields[key];
        if (!field.validate(field.el.value)) {
          if (!firstInvalid) firstInvalid = field.el;
          showError(field, field.message);
          isValid = false;
        } else {
          clearError(field);
        }
      });

      const track = form.querySelector('input[name="track"]:checked');
      const trackError = document.getElementById('trackError');
      const trackGroup = document.getElementById('trackSelector');
      if (!track) {
        trackError.textContent = 'Please select a track.';
        if (trackGroup) trackGroup.setAttribute('aria-invalid', 'true');
        if (!firstInvalid) firstInvalid = form.querySelector('input[name="track"]');
        isValid = false;
      } else {
        trackError.textContent = '';
        if (trackGroup) trackGroup.removeAttribute('aria-invalid');
      }

      if (!isValid && firstInvalid) firstInvalid.focus();
      return isValid;
    }

    Object.keys(fields).forEach(key => {
      const field = fields[key];
      field.el.addEventListener('blur', () => {
        if (field.el.value.trim() !== '') {
          if (!field.validate(field.el.value)) showError(field, field.message);
          else clearError(field);
        }
      });
      field.el.addEventListener('input', () => {
        if (field.el.parentElement.classList.contains('is-invalid')) {
          if (field.validate(field.el.value)) clearError(field);
        }
      });
    });

    function getFormData() {
      const checked = form.querySelector('input[name="track"]:checked');
      return {
        fullName: form.fullName.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        university: form.university.value.trim(),
        faculty: form.faculty.value.trim(),
        age: parseInt(form.age.value, 10),
        track: checked ? checked.value : '',
        skillLevel: form.skillLevel.value,
        portfolio: form.portfolio.value.trim(),
        motivation: form.motivation.value.trim(),
      };
    }

    async function submitApplication() {
      if (isSubmitting) return;
      if (!validateForm()) return;

      isSubmitting = true;
      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = 'Submitting...';

      let serverError = null;

      if (API_BASE) {
        try {
          const values = getFormData();

          const tracksRes = await fetch(API_BASE + '/api/tracks', { signal: AbortSignal.timeout(8000) });
          if (!tracksRes.ok) throw new Error('Failed to load tracks.');
          const tracksData = await tracksRes.json();
          const tracks = (tracksData && tracksData.data && tracksData.data.tracks) || [];
          const trackMatch = tracks.find((x) => x.name === values.track);
          if (!trackMatch) throw new Error('Selected track is not available.');

          const body = {
            fullName: values.fullName,
            email: values.email,
            phone: values.phone,
            university: values.university,
            faculty: values.faculty,
            age: values.age,
            trackId: trackMatch.id,
            skillLevel: values.skillLevel || null,
            portfolioUrl: values.portfolio || null,
            motivation: values.motivation,
          };

          const res = await fetch(API_BASE + '/api/applications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(10000),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            const msg = (data && data.error && data.error.message) || 'Submission failed. Please try again.';
            throw new Error(msg);
          }
        } catch (err) {
          serverError = err.message || 'Network error. Please check your connection and try again.';
        }
      }

      clearFormFields();

      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = 'Submit Application';

      if (serverError) {
        showToast(serverError, 'error');
      } else {
        window.showApplicationState('success', true);
        showToast('Application submitted successfully.', 'success');
        showThanksModal();
      }
    }

    if (submitBtn) {
      submitBtn.addEventListener('click', (e) => {
        e.preventDefault();
        submitApplication();
      });
    }

    /* Function to clear form fields */
    function clearFormFields() {
      ['fullName', 'email', 'phone', 'university', 'faculty', 'age', 'portfolio', 'motivation'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      const skill = document.getElementById('skillLevel');
      if (skill) skill.value = '';
      document.querySelectorAll('input[name="track"]').forEach(input => { input.checked = false; });
      Object.keys(fields).forEach(key => clearError(fields[key]));
      const te = document.getElementById('trackError');
      if (te) te.textContent = '';
      const fe = document.getElementById('formError');
      if (fe) { fe.textContent = ''; fe.hidden = true; }
    }

    /* Thanks modal (simple confirmation — no application data is shown) */
    const thanksModal = document.getElementById('thanksModal');
    const modalClose = document.getElementById('modalClose');

    function showThanksModal() {
      if (!thanksModal) return;
      thanksModal.classList.add('is-visible');
      thanksModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }

    function hideThanksModal() {
      if (!thanksModal) return;
      thanksModal.classList.remove('is-visible');
      thanksModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    if (modalClose) {
      modalClose.addEventListener('click', hideThanksModal);
    }

    if (thanksModal) {
      thanksModal.addEventListener('click', (e) => {
        if (e.target === thanksModal) hideThanksModal();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (thanksModal && thanksModal.classList.contains('is-visible')) {
          hideThanksModal();
        }
      }
    });

    /* Track selector keyboard accessibility */
    document.querySelectorAll('.track-option input').forEach(input => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          input.checked = true;
        }
      });
    });
  }

  /* 8. Application state switcher ------------------------------------------ */
  window.showApplicationState = function(state, scroll) {
    if (!formOpen || !formSuccess || !formClosed) return;
    formOpen.classList.add('form-state--hidden');
    formSuccess.classList.add('form-state--hidden');
    formClosed.classList.add('form-state--hidden');

    if (state === 'open') formOpen.classList.remove('form-state--hidden');
    else if (state === 'success') formSuccess.classList.remove('form-state--hidden');
    else if (state === 'closed') formClosed.classList.remove('form-state--hidden');

    if (scroll) {
      const appSection = document.getElementById('application');
      if (appSection) window.scrollTo({ top: appSection.offsetTop - 80, behavior: 'smooth' });
    }
  };

  /* Default state: open (applications are currently open) */
  window.showApplicationState('open');

})();