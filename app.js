(() => {
  'use strict';

  const SUFFIX = '| ᵍᵒˡ𓄹ͮᵃⁿᶦ';
  const STORAGE_KEY = 'pitron.golvni.history.v1';
  const MAX_HISTORY = 12;
  const VALID_VIEWS = new Set(['home', 'history', 'guide', 'about']);
  const VIEW_TITLES = {
    home: 'ساخت تگ گلونی',
    history: 'تاریخچه',
    guide: 'راهنمای استفاده',
    about: 'درباره‌ی سازنده'
  };

  const form = document.getElementById('builderForm');
  const usernameInput = document.getElementById('username');
  const inputWrap = document.getElementById('inputWrap');
  const inputError = document.getElementById('inputError');
  const charCount = document.getElementById('charCount');
  const createButton = document.getElementById('createButton');
  const createButtonLabel = createButton.querySelector('.button-label');
  const resultEmpty = document.getElementById('resultEmpty');
  const resultReady = document.getElementById('resultReady');
  const resultName = document.getElementById('resultName');
  const resultTag = document.getElementById('resultTag');
  const copyResultButton = document.getElementById('copyResultButton');
  const historyList = document.getElementById('historyList');
  const historyCount = document.getElementById('historyCount');
  const clearHistoryButton = document.getElementById('clearHistoryButton');
  const clearDialog = document.getElementById('clearDialog');
  const cancelClearButton = document.getElementById('cancelClearButton');
  const confirmClearButton = document.getElementById('confirmClearButton');
  const toast = document.getElementById('toast');
  const toastMessage = document.getElementById('toastMessage');
  const pageElements = [...document.querySelectorAll('[data-page]')];
  const navItems = [...document.querySelectorAll('.nav-item[data-navigate]')];
  const numberFormatter = new Intl.NumberFormat('fa-IR');

  let activeView = 'home';
  let currentTag = '';
  let toastTimer = 0;
  let toastHideTimer = 0;
  let historyItems = loadHistory();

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
    resultEmpty.hidden = false;
  }

  function loadHistory() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item) => item && typeof item.name === 'string' && /^[A-Za-z0-9]{1,30}$/.test(item.name))
        .slice(0, MAX_HISTORY)
        .map((item) => ({
          name: item.name,
          createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now()
        }));
    } catch (_error) {
      return [];
    }
  }

  function persistHistory() {
    try {
      const serialized = historyItems.map(({ name, createdAt }) => ({ name, createdAt }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));
      return true;
    } catch (_error) {
      return false;
    }
  }

  function saveToHistory(name) {
    historyItems = historyItems.filter((item) => item.name.toLowerCase() !== name.toLowerCase());
    historyItems.unshift({ name, createdAt: Date.now() });
    historyItems = historyItems.slice(0, MAX_HISTORY);
    renderHistory();
    return persistHistory();
  }

  function createIcon(symbolName, className = 'icon') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    use.setAttribute('href', `#${symbolName}`);
    svg.appendChild(use);
    return svg;
  }

  function formatDate(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }

  function createEmptyHistory() {
    const empty = document.createElement('div');
    empty.className = 'empty-history';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'empty-history-icon';
    iconWrap.appendChild(createIcon('i-history'));

    const title = document.createElement('h2');
    title.textContent = 'هنوز تگی نساخته‌ای';

    const description = document.createElement('p');
    description.textContent = 'تگ‌هایی که می‌سازی اینجا می‌مانند تا هر وقت خواستی دوباره کپی‌شان کنی.';

    const goHome = document.createElement('button');
    goHome.type = 'button';
    goHome.className = 'button button-primary empty-history-cta';
    goHome.dataset.navigate = 'home';
    goHome.appendChild(createIcon('i-tag'));
    const label = document.createElement('span');
    label.textContent = 'ساخت تگ جدید';
    goHome.appendChild(label);

    empty.append(iconWrap, title, description, goHome);
    return empty;
  }

  function renderHistory() {
    historyList.replaceChildren();
    historyCount.textContent = `${faNumber(historyItems.length)} تگ`;
    clearHistoryButton.hidden = historyItems.length === 0;

    if (historyItems.length === 0) {
      historyList.appendChild(createEmptyHistory());
      return;
    }

    historyItems.forEach((item, index) => {
      const entry = document.createElement('article');
      entry.className = 'history-entry';

      const top = document.createElement('div');
      top.className = 'history-entry-top';

      const name = document.createElement('span');
      name.className = 'history-entry-name';
      name.dir = 'ltr';
      name.textContent = item.name;

      const time = document.createElement('time');
      time.textContent = formatDate(item.createdAt);
      const date = new Date(item.createdAt);
      if (!Number.isNaN(date.getTime())) time.dateTime = date.toISOString();

      top.append(name, time);

      const bottom = document.createElement('div');
      bottom.className = 'history-entry-bottom';

      const tag = document.createElement('p');
      tag.className = 'history-entry-tag';
      tag.dir = 'ltr';
      tag.textContent = makeTag(item.name);

      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.className = 'button history-copy';
      copyButton.setAttribute('aria-label', `کپی تگ ${item.name}`);
      copyButton.title = 'کپی تگ';
      copyButton.appendChild(createIcon('i-copy'));
      copyButton.addEventListener('click', () => {
        const selectedItem = historyItems[index];
        if (selectedItem) copyText(makeTag(selectedItem.name));
      });

      bottom.append(tag, copyButton);
      entry.append(top, bottom);
      historyList.appendChild(entry);
    });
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
    if (view === 'history') renderHistory();

    if (changed && options.scroll !== false) {
      try { window.scrollTo({ top: 0, behavior: preferredScrollBehavior() }); } catch (_error) { window.scrollTo(0, 0); }
      if (options.focusHeading) {
        const heading = document.querySelector(`[data-page="${view}"] h1`);
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          try { heading.focus({ preventScroll: true }); } catch (_error) { heading.focus(); }
        }
      }
    }
  }

  function readViewFromHash() {
    const requested = window.location.hash.replace(/^#/, '');
    return VALID_VIEWS.has(requested) ? requested : 'home';
  }

  function navigate(view) {
    if (!VALID_VIEWS.has(view) || view === activeView) return;
    const previousView = activeView;
    window.history.pushState({ pitronView: view, from: previousView }, '', `#${view}`);
    setActiveView(view, { focusHeading: true });
  }

  function goBack() {
    const state = window.history.state;
    if (state && state.pitronView === activeView && VALID_VIEWS.has(state.from)) {
      window.history.back();
      return;
    }
    if (activeView !== 'home') navigate('home');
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
      resultEmpty.hidden = true;
      resultReady.hidden = false;
      resultReady.classList.remove('result-card');
      void resultReady.offsetWidth;
      resultReady.classList.add('result-card');

      const wasSaved = saveToHistory(name);
      createButton.disabled = false;
      usernameInput.disabled = false;
      createButton.classList.remove('is-loading');
      createButtonLabel.textContent = 'ساخت تگ گلونی';

      if (!wasSaved) {
        showToast('تگ ساخته شد؛ ذخیره‌ی تاریخچه در این مرورگر در دسترس نیست.', 'error');
      }

      const resultBounds = document.getElementById('result-title').getBoundingClientRect();
      if (resultBounds.bottom > window.innerHeight - 95) {
        document.getElementById('result-title').scrollIntoView({ behavior: preferredScrollBehavior(), block: 'nearest' });
      }
    }, 320);
  });

  usernameInput.addEventListener('input', () => {
    charCount.textContent = `${faNumber(usernameInput.value.length)} / ۳۰`;
    if (!inputError.hidden) clearFieldError();
    if (currentTag) clearResult();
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
      return;
    }

    const backButton = event.target.closest('[data-back]');
    if (backButton) goBack();
  });

  window.addEventListener('popstate', () => {
    setActiveView(readViewFromHash(), { focusHeading: true });
  });

  window.addEventListener('hashchange', () => {
    const requestedView = readViewFromHash();
    if (requestedView !== activeView) setActiveView(requestedView, { focusHeading: true });
  });

  clearHistoryButton.addEventListener('click', () => {
    if (historyItems.length === 0) return;
    if (typeof clearDialog.showModal === 'function') clearDialog.showModal();
    else clearDialog.setAttribute('open', '');
  });

  cancelClearButton.addEventListener('click', () => {
    if (typeof clearDialog.close === 'function') clearDialog.close();
    else clearDialog.removeAttribute('open');
  });

  confirmClearButton.addEventListener('click', () => {
    historyItems = [];
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (_error) { /* In-memory history is still cleared. */ }
    renderHistory();
    if (typeof clearDialog.close === 'function') clearDialog.close();
    else clearDialog.removeAttribute('open');
    showToast('تاریخچه پاک شد');
  });

  clearDialog.addEventListener('click', (event) => {
    if (event.target === clearDialog) {
      if (typeof clearDialog.close === 'function') clearDialog.close();
      else clearDialog.removeAttribute('open');
    }
  });

  const initialView = readViewFromHash();
  try {
    window.history.replaceState({ pitronView: initialView, from: null }, '', window.location.href);
  } catch (_error) {
    // The page remains fully usable even if the browser disallows history state changes.
  }
  setActiveView(initialView, { scroll: false });
  charCount.textContent = `${faNumber(usernameInput.value.length)} / ۳۰`;
  renderHistory();
})();
