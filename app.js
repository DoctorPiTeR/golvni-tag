(() => {
  'use strict';

  const SUFFIX = '| ᵍᵒˡ𓄹ͮᵃⁿᶦ';
  const VALID_VIEWS = new Set(['home', 'about']);
  const VIEW_TITLES = {
    home: 'ساخت تگ گلونی',
    about: 'درباره‌ی سازنده'
  };

  const form = document.getElementById('builderForm');
  const usernameInput = document.getElementById('username');
  const inputWrap = document.getElementById('inputWrap');
  const inputError = document.getElementById('inputError');
  const charCount = document.getElementById('charCount');
  const createButton = document.getElementById('createButton');
  const createButtonLabel = createButton.querySelector('.button-label');
  const resultReady = document.getElementById('resultReady');
  const resultName = document.getElementById('resultName');
  const resultTag = document.getElementById('resultTag');
  const copyResultButton = document.getElementById('copyResultButton');
  const livePreview = document.getElementById('livePreview');
  const liveTag = document.getElementById('liveTag');
  const toast = document.getElementById('toast');
  const toastMessage = document.getElementById('toastMessage');
  const pageElements = [...document.querySelectorAll('[data-page]')];
  const navItems = [...document.querySelectorAll('.nav-item[data-navigate]')];
  const numberFormatter = new Intl.NumberFormat('fa-IR');

  let activeView = 'home';
  let currentTag = '';
  let toastTimer = 0;
  let toastHideTimer = 0;

  function faNumber(value) {
    return numberFormatter.format(value);
  }

  function preferredScrollBehavior() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    } catch (_error) {
      return 'smooth';
    }
  }

  function validateName(value) {
    if (value.length === 0 || value.trim().length === 0) {
      return { error: 'لطفاً نام خود را وارد کن.' };
    }
    if (value.length > 30) {
      return { error: 'طول نام نباید بیشتر از ۳۰ کاراکتر باشد.' };
    }
    if (!/^[A-Za-z0-9]+$/.test(value)) {
      return { error: 'فقط حروف انگلیسی و عدد مجاز است؛ فاصله و نشانه‌ها را حذف کن.' };
    }
    return { name: value };
  }

  function styleName(name) {
    let output = '';
    for (const character of name) {
      const code = character.codePointAt(0);
      if (code >= 65 && code <= 90) {
        output += String.fromCodePoint(0x1D63C + (code - 65));
      } else if (code >= 97 && code <= 122) {
        output += String.fromCodePoint(0x1D656 + (code - 97));
      } else if (code >= 48 && code <= 57) {
        output += String.fromCodePoint(0x1D7EC + (code - 48));
      } else {
        output += character;
      }
    }
    return output;
  }

  function makeTag(name) {
    return `${styleName(name)} ${SUFFIX}`;
  }

  function setFieldError(message) {
    inputError.textContent = message;
    inputError.hidden = false;
    inputWrap.classList.add('has-error');
    usernameInput.setAttribute('aria-invalid', 'true');
  }

  function clearFieldError() {
    inputError.textContent = '';
    inputError.hidden = true;
    inputWrap.classList.remove('has-error');
    usernameInput.setAttribute('aria-invalid', 'false');
  }

  function clearResult() {
    currentTag = '';
    resultTag.textContent = '';
    resultName.textContent = '';
    resultReady.hidden = true;
  }

  function updateLivePreview() {
    const value = usernameInput.value;
    if (value.length > 0 && /^[A-Za-z0-9]+$/.test(value) && value.length <= 30) {
      liveTag.textContent = makeTag(value);
      livePreview.dataset.empty = 'false';
    } else {
      liveTag.textContent = value.length > 0 ? 'فقط حروف انگلیسی و عدد' : 'نامت اینجا ظاهر می‌شود';
      livePreview.dataset.empty = 'true';
    }
  }

  function showToast(message, kind = 'success') {
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);
    toast.classList.remove('is-visible', 'is-hiding', 'is-error');
    toast.classList.toggle('is-error', kind === 'error');
    toastMessage.textContent = message;
    toast.hidden = false;
    void toast.offsetWidth;
    toast.classList.add('is-visible');

    toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
      toast.classList.add('is-hiding');
      toastHideTimer = window.setTimeout(() => {
        toast.hidden = true;
        toast.classList.remove('is-hiding', 'is-error');
      }, 240);
    }, 2500);
  }

  function fallbackCopy(text) {
    if (typeof document.execCommand !== 'function') return false;
    const activeElement = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.setAttribute('aria-hidden', 'true');
    textarea.dir = 'ltr';
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.width = '1px';
    textarea.style.height = '1px';
    textarea.style.padding = '0';
    textarea.style.opacity = '0';
    let didCopy = false;
    try {
      document.body.appendChild(textarea);
      try { textarea.focus({ preventScroll: true }); } catch (_error) { textarea.focus(); }
      textarea.select();
      if (typeof textarea.setSelectionRange === 'function') {
        textarea.setSelectionRange(0, textarea.value.length);
      }
      didCopy = document.execCommand('copy');
    } catch (_error) {
      didCopy = false;
    } finally {
      textarea.remove();
      if (activeElement && typeof activeElement.focus === 'function') {
        try { activeElement.focus({ preventScroll: true }); } catch (_error) { /* Ignore focus restoration errors. */ }
      }
    }
    return didCopy;
  }

  async function copyText(text) {
    if (typeof text !== 'string' || text.length === 0) return;
    let copied = false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_error) {
        copied = fallbackCopy(text);
      }
    } else {
      copied = fallbackCopy(text);
    }

    if (copied) {
      showToast('تگ با موفقیت کپی شد');
    } else {
      showToast('کپی انجام نشد؛ متن تگ را انتخاب و دستی کپی کن.', 'error');
    }
  }

  function setActiveView(view, options = {}) {
    if (!VALID_VIEWS.has(view)) view = 'home';
    const changed = activeView !== view;
    activeView = view;

    pageElements.forEach((page) => {
      const isCurrent = page.dataset.page === view;
      page.classList.remove('is-entering');
      page.hidden = !isCurrent;
      if (isCurrent && changed && options.animate !== false) {
        void page.offsetWidth;
        page.classList.add('is-entering');
      }
    });

    navItems.forEach((item) => {
      const isCurrent = item.dataset.navigate === view;
      item.classList.toggle('is-active', isCurrent);
      if (isCurrent) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });

    document.title = `PITRON | ${VIEW_TITLES[view]}`;

    if (changed && options.scroll !== false) {
      try { window.scrollTo({ top: 0, behavior: preferredScrollBehavior() }); } catch (_error) { window.scrollTo(0, 0); }
    }
  }

  function readViewFromHash() {
    const requested = window.location.hash.replace(/^#/, '');
    return VALID_VIEWS.has(requested) ? requested : 'home';
  }

  function navigate(view) {
    if (!VALID_VIEWS.has(view) || view === activeView) return;
    window.history.pushState({ pitronView: view, from: activeView }, '', `#${view}`);
    setActiveView(view, {});
  }

  function buildAnimatedBackground() {
    const GOLVNI_GLYPHS = ['ᵍ', 'ᵒ', 'ˡ', '𓄹', 'ͮ', 'ᵃ', 'ⁿ', 'ᶦ', '#', '@', '*', '✳', '❖', 'G', 'P', 'T', 'N', 'Ø', '∆'];
    const CODE_GLYPHS = ['</>', '{}', '()', ';', '#', '=>', '&&', '||', '++', '01', 'fn', 'let', 'const', '/*', '*/', '==', '!=', '[]', '<>', '=>', '::', '~/'];
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function fill(container, glyphs, count) {
      if (!container || prefersReduced) return;
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < count; i += 1) {
        const span = document.createElement('span');
        span.className = container.id === 'bgCode' ? 'bg-code' : 'bg-glyph';
        span.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
        const x = Math.random() * 100;
        const size = 12 + Math.random() * 34;
        const duration = 9 + Math.random() * 13;
        const delay = Math.random() * duration;
        const opacity = 0.05 + Math.random() * 0.09;
        const rotation = (Math.random() * 44 - 22).toFixed(1) + 'deg';
        span.style.setProperty('--x', x.toFixed(2) + '%');
        span.style.setProperty('--size', size.toFixed(1) + 'px');
        span.style.setProperty('--dur', duration.toFixed(2) + 's');
        span.style.setProperty('--delay', '-' + delay.toFixed(2) + 's');
        span.style.setProperty('--op', opacity.toFixed(3));
        span.style.setProperty('--rot', rotation);
        fragment.appendChild(span);
      }
      container.appendChild(fragment);
    }

    fill(document.getElementById('bgGolvni'), GOLVNI_GLYPHS, 20);
    fill(document.getElementById('bgCode'), CODE_GLYPHS, 26);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearFieldError();

    const validation = validateName(usernameInput.value);
    if (validation.error) {
      setFieldError(validation.error);
      usernameInput.focus();
      return;
    }

    const name = validation.name;
    const tag = makeTag(name);
    createButton.disabled = true;
    usernameInput.disabled = true;
    createButton.classList.add('is-loading');
    createButtonLabel.textContent = 'در حال ساخت...';

    window.setTimeout(() => {
      currentTag = tag;
      resultName.textContent = name;
      resultTag.textContent = tag;
      resultReady.hidden = false;
      resultReady.classList.remove('play');
      void resultReady.offsetWidth;
      resultReady.classList.add('play');

      createButton.disabled = false;
      usernameInput.disabled = false;
      createButton.classList.remove('is-loading');
      createButtonLabel.textContent = 'ساخت تگ گلونی';

      const resultBounds = document.getElementById('result-title');
      if (resultBounds) {
        const bounds = resultBounds.getBoundingClientRect();
        if (bounds.bottom > window.innerHeight - 95) {
          resultBounds.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'nearest' });
        }
      } else {
        resultReady.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'nearest' });
      }
    }, 320);
  });

  usernameInput.addEventListener('input', () => {
    charCount.textContent = `${faNumber(usernameInput.value.length)} / ۳۰`;
    if (!inputError.hidden) clearFieldError();
    if (currentTag) clearResult();
    updateLivePreview();
  });

  copyResultButton.addEventListener('click', () => {
    if (currentTag) copyText(currentTag);
  });

  document.addEventListener('click', (event) => {
    const navigationLink = event.target.closest('[data-navigate]');
    if (navigationLink) {
      const view = navigationLink.dataset.navigate;
      if (VALID_VIEWS.has(view)) {
        event.preventDefault();
        navigate(view);
      }
    }
  });

  window.addEventListener('popstate', () => {
    setActiveView(readViewFromHash(), {});
  });

  window.addEventListener('hashchange', () => {
    const requestedView = readViewFromHash();
    if (requestedView !== activeView) setActiveView(requestedView, {});
  });

  const initialView = readViewFromHash();
  try {
    window.history.replaceState({ pitronView: initialView, from: null }, '', window.location.href);
  } catch (_error) {
    // The page remains fully usable even if the browser disallows history state changes.
  }
  setActiveView(initialView, { scroll: false });
  charCount.textContent = `${faNumber(usernameInput.value.length)} / ۳۰`;
  updateLivePreview();
  buildAnimatedBackground();
})();
