const api = window.angelina;
const CHARACTER_STICKERS = ['坐坐', '拍照', '探险', '海边', '潜水', '看书', '纸飞机', '购物', '送货', '骑行'];
const UI_STICKERS = [
  { asset: 'ui:3', label: '沃尔珀徽章1' },
  { asset: 'ui:4', label: '沃尔珀徽章2' },
  { asset: 'ui:5', label: '汽车徽章' },
  { asset: 'ui:6', label: '兔子徽章' },
  { asset: 'ui:7', label: '信封徽章' },
  { asset: 'ui:9-1', label: '直到大地标题' },
  { asset: 'ui:16', label: '蓝色兔子' },
  { asset: 'ui:17', label: '橙色兔子' },
  { asset: 'ui:18', label: '兔子与花' },
  { asset: 'ui:20', label: '黄色涂鸦' },
  { asset: 'ui:22', label: '彩色星星' },
  { asset: 'ui:23', label: '酸橙星星' },
  { asset: 'ui:24', label: '绿色花朵' },
  { asset: 'ui:25', label: '粉色花朵' },
  { asset: 'ui:26', label: '黄色花朵' },
  { asset: 'ui:27', label: '白色星星' }
];
const YEAR_STICKERS = ['骑行', '纸飞机', '拍照', '探险', '看书', '海边'];
const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const COLORS = ['#1f6fbd', '#e96560', '#efb13c', '#53a978', '#8b67b2', '#e47ca4'];

const state = {
  years: [], tags: [], customFonts: [], selectedTag: null, currentYear: null, currentMonth: new Date().getMonth(),
  currentDate: null, yearNotes: [], stickers: [], selectedSticker: null, dirty: false,
  editing: false, stickerMode: false, currentFavorite: false, currentHasContent: false, saveTimer: null, currentView: 'home', editorReturnView: 'yearOverview',
  pendingYearCover: '', pendingYearTitleImage: '',
  memos: [], memoFilter: 'all', memoQuery: '',
  preferences: { theme: 'blue', appFont: 'interfaceHandwritten', autoSave: true, compactCalendar: false, fontSize: 16, lineHeight: 31, collapsedSidebar: false }
};
// 新增：保存并发锁，防止重复写入
let isSaving = false;
let noteLinkRange = null;
let selectedInlineImage = null;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const pad = value => String(value).padStart(2, '0');
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const stripHtml = html => { const el = document.createElement('div'); el.innerHTML = html || ''; return el.textContent.trim(); };
const stickerSrc = name => name.startsWith('ui:')
  ? `../Angelina/UI素材/${name.slice(3)}.png`
  : `../Angelina/PNG/${name}.png`;
const stickerLabel = asset => UI_STICKERS.find(item => item.asset === asset)?.label || asset;
const allStickerAssets = () => [
  ...CHARACTER_STICKERS,
  ...UI_STICKERS.map(item => item.asset)
];

// 优化lucide：销毁重建，避免图标重复堆积
let lucideInstance; // 全局存储lucide实例

function refreshIcons() {
  if (typeof lucide !== 'undefined') {
    // 先判断实例存在且拥有销毁方法，再执行销毁
    if (lucideInstance && typeof lucideInstance.destroy === 'function') {
      lucideInstance.destroy();
    }
    // 重新创建图标实例并保存
    lucideInstance = lucide.createIcons();
  }
}

const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

let viewLeaveTimer = null;
let viewEnterTimer = null;
let themeTransitionTimer = null;

function setButtonLoading(button, loading) {
  if (!button) return;
  button.classList.toggle('is-loading', loading);
  button.disabled = loading;
  button.setAttribute('aria-busy', String(Boolean(loading)));
}

function showToast(message, tone = 'info', duration = 2600) {
  const region = $('#toastRegion');
  if (!region || !message) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${tone}`;
  toast.textContent = message;
  region.append(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  const dismiss = () => {
    if (toast.dataset.closing) return;
    toast.dataset.closing = '1';
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), prefersReducedMotion() ? 0 : 180);
  };
  toast.addEventListener('click', dismiss);
  setTimeout(dismiss, duration);
}

function openDialog(dialog, focusTarget = null) {
  if (!dialog) return;
  dialog._returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  clearTimeout(dialog._closeTimer);
  dialog.classList.remove('is-closing');
  if (!dialog.open) dialog.showModal();
  if (focusTarget) requestAnimationFrame(() => focusTarget.focus());
}

function closeDialog(dialog, onClosed = null) {
  if (!dialog) return;
  if (!dialog.open) { onClosed?.(); return; }
  const finish = () => {
    clearTimeout(dialog._closeTimer);
    dialog.classList.remove('is-closing');
    if (dialog.open) dialog.close();
    const prev = dialog._returnFocus;
    dialog._returnFocus = null;
    if (prev && prev.isConnected) requestAnimationFrame(() => prev.focus());
    onClosed?.();
  };
  if (prefersReducedMotion()) {
    finish();
    return;
  }
  if (dialog.classList.contains('is-closing')) return;
  dialog.classList.add('is-closing');
  dialog._closeTimer = setTimeout(finish, 145);
}

function closeMoreActionsMenu(restoreFocus = false) {
  const menu = $('#moreActionsMenu');
  const button = $('#moreActionsButton');
  if (!menu) return;
  const wasOpen = menu.classList.contains('active');
  menu.classList.remove('active');
  button?.setAttribute('aria-expanded', 'false');
  if (restoreFocus && wasOpen) button?.focus();
}

function openMoreActionsMenu() {
  const menu = $('#moreActionsMenu');
  const button = $('#moreActionsButton');
  if (!menu || !button) return;
  const rect = button.getBoundingClientRect();
  if (menu.parentElement !== document.body) document.body.append(menu);
  menu.classList.add('portal-menu');
  menu.style.top = `${Math.round(rect.bottom + 6)}px`;
  menu.style.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
  menu.style.left = 'auto';
  menu.style.transform = '';
  requestAnimationFrame(() => {
    menu.classList.add('active');
    button.setAttribute('aria-expanded', 'true');
  });
}

function showView(name) {
  closeMoreActionsMenu();
  const nextView = $(`#${name}View`);
  const prevView = $('.view.active');
  state.currentView = name;
  api.setCurrentView?.(name);
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === name));

  clearTimeout(viewLeaveTimer);
  clearTimeout(viewEnterTimer);
  $$('.view.view-leaving, .view.view-entering').forEach(v => v.classList.remove('view-leaving', 'view-entering'));

  if (!nextView || prevView === nextView || prefersReducedMotion()) {
    $$('.view').forEach(view => view.classList.toggle('active', view === nextView));
    refreshIcons();
    return;
  }

  $$('.view').forEach(view => {
    if (view !== nextView) view.classList.remove('active');
  });
  if (prevView) prevView.classList.add('view-leaving');
  nextView.classList.add('active', 'view-entering');

  viewLeaveTimer = setTimeout(() => {
    prevView?.classList.remove('view-leaving');
  }, 130);
  viewEnterTimer = setTimeout(() => {
    nextView.classList.remove('view-entering');
  }, 300);
  refreshIcons();
}

function confirmAction({ title, message, confirmLabel = '确定', danger = true, kicker = 'PLEASE CONFIRM' }) {
  return new Promise(resolve => {
    const dialog = $('#confirmDialog');
    const accept = $('#confirmAcceptButton');
    const cancelBtn = $('#confirmCancelButton');
    const closeBtn = $('#confirmCloseButton');
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      cleanup();
      closeDialog(dialog, () => resolve(result));
    };
    const cancel = () => finish(false);
    const approve = () => finish(true);
    const onCancelEvent = event => { event.preventDefault(); cancel(); };
    const onBackdropClick = event => { if (event.target === dialog) cancel(); };
    const cleanup = () => {
      accept.removeEventListener('click', approve);
      cancelBtn.removeEventListener('click', cancel);
      closeBtn.removeEventListener('click', cancel);
      dialog.removeEventListener('cancel', onCancelEvent);
      dialog.removeEventListener('click', onBackdropClick);
    };
    $('#confirmKicker').textContent = kicker;
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    accept.textContent = confirmLabel;
    accept.classList.toggle('is-danger', danger);
    accept.addEventListener('click', approve);
    cancelBtn.addEventListener('click', cancel);
    closeBtn.addEventListener('click', cancel);
    dialog.addEventListener('cancel', onCancelEvent);
    dialog.addEventListener('click', onBackdropClick);
    openDialog(dialog, danger ? cancelBtn : accept);
    refreshIcons();
  });
}

async function init() {
  try {
    loadPreferences();
    bindEvents();
    api.onTrayNavigate?.(async view => {
      await saveCurrentNote();
      if (view === 'today') {
        const now = new Date();
        state.currentYear = now.getFullYear();
        await openEditor(dateKey(now), 'yearOverview');
      } else if (view === 'editor' && state.currentDate) {
        showView('editor');
      } else if (view === 'year' && state.currentYear) {
        await openYear(state.currentYear);
      } else if (view === 'yearOverview' && state.currentYear) {
        await openYearOverview(state.currentYear);
      } else if (view === 'yearCover' && state.currentYear) {
        showView('yearCover');
      } else if (view === 'search') {
        showView('search');
        $('#searchInput').focus();
      } else if (view === 'favorites') {
        showView('favorites');
        await loadFavorites();
      } else if (view === 'memos') {
        showView('memos');
        await loadMemos();
      } else if (view === 'stats') {
        await loadYears();
        showView('stats');
        await loadStats();
      } else if (view === 'trash') {
        showView('trash');
        await loadTrash();
      } else if (view === 'settings') {
        showView('settings');
      } else {
        await loadYears();
        showView('home');
      }
    });
    $('#appVersion').textContent = `v${await api.getAppVersion()}`;
    state.customFonts = await api.listCustomFonts();
    await registerCustomFonts();
    populateCustomFontOptions();
    if (state.preferences.appFont === 'fajardose') {
      const migratedFont = state.customFonts.find(font => /miss\s*fajardose/i.test(font.name));
      if (migratedFont) {
        state.preferences.appFont = `custom:${migratedFont.id}`;
        localStorage.setItem('angelina-preferences', JSON.stringify(state.preferences));
      }
    }
    applyPreferences();
    const thisYear = new Date().getFullYear();
    await api.ensureYears([thisYear]);
    state.tags = await api.listTags();
    renderTagFilters();
    renderStickerLibrary();
    await loadYears();
    refreshIcons();
  } catch (err) {
    console.error('应用初始化失败', err);
    alert('程序启动异常：' + err.message);
    document.body.innerHTML = `<main style="padding:40px;font-family:sans-serif"><h1>应用启动失败</h1><pre>${escapeHtml(err.stack)}</pre></main>`;
  }
}

function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem('angelina-preferences') || '{}');
    state.preferences = { ...state.preferences, ...saved };
    if (!saved.interfaceHandwrittenDefaultV1) {
      state.preferences.appFont = 'interfaceHandwritten';
      state.preferences.interfaceHandwrittenDefaultV1 = true;
      localStorage.setItem('angelina-preferences', JSON.stringify(state.preferences));
    }
  } catch (error) {
    console.warn('Unable to read preferences', error);
  }
  applyPreferences();
}

function savePreferences() {
  localStorage.setItem('angelina-preferences', JSON.stringify(state.preferences));
  applyPreferences();
}

function applyPreferences() {
  const root = document.documentElement;
  const fonts = {
    interfaceHandwritten: '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    mixed: '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    system: '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    serif: 'Georgia, "Times New Roman", "Noto Serif SC", "Source Han Serif SC", "Songti SC", SimSun, serif',
    rounded: '"Arial Rounded MT Bold", "Segoe UI Variable Text", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
    handwritten: '"Segoe Print", "Comic Sans MS", KaiTi, STKaiti, cursive',
    monospace: 'Consolas, "Cascadia Mono", "Microsoft YaHei UI", "Microsoft YaHei", monospace'
  };
  root.dataset.theme = state.preferences.theme;
  root.dataset.font = state.preferences.appFont;
  const customFont = state.customFonts.find(font => `custom:${font.id}` === state.preferences.appFont);
  root.style.setProperty('--app-font', customFont ? `"${customFont.family}", "Microsoft YaHei", sans-serif` : (fonts[state.preferences.appFont] || fonts.mixed));
  root.style.setProperty('--note-font-size', `${state.preferences.fontSize / 16}rem`);
  root.style.setProperty('--note-line-height', `${state.preferences.lineHeight / 16}rem`);
  $('.app-shell').classList.toggle('sidebar-collapsed', state.preferences.collapsedSidebar);
  $('.app-shell').classList.toggle('compact-calendar', state.preferences.compactCalendar);
  $('#autoSaveSetting').checked = state.preferences.autoSave;
  $('#compactCalendarSetting').checked = state.preferences.compactCalendar;
  $('#fontSizeSetting').value = state.preferences.fontSize;
  $('#lineHeightSetting').value = state.preferences.lineHeight;
  $('#fontSizeValue').textContent = `${state.preferences.fontSize} px`;
  $('#lineHeightValue').textContent = `${state.preferences.lineHeight} px`;
  $('#collapsedSidebarSetting').checked = state.preferences.collapsedSidebar;
  $('#appFontSetting').value = state.preferences.appFont;
  $$('#themeSetting [data-theme]').forEach(button => button.classList.toggle('active', button.dataset.theme === state.preferences.theme));
  $('#sidebarCollapse').innerHTML = state.preferences.collapsedSidebar
    ? '<i data-lucide="panel-left-open"></i>'
    : '<i data-lucide="panel-left-close"></i>';
  $('#sidebarCollapse').title = state.preferences.collapsedSidebar ? '展开侧栏' : '收起侧栏';
  $('#sidebarCollapse').setAttribute('aria-label', $('#sidebarCollapse').title);
  refreshIcons();
}

async function registerCustomFonts() {
  await Promise.all(state.customFonts.map(async font => {
    font.family = `Angelina Custom ${font.id}`;
    try {
      const face = new FontFace(font.family, `url("${font.dataUrl}")`);
      await face.load();
      document.fonts.add(face);
    } catch (error) {
      console.warn(`Unable to load字体 ${font.fileName}`, error);
      alert(`字体 ${font.name} 加载失败，将跳过该字体`);
    }
  }));
}

function populateCustomFontOptions() {
  ['#appFontSetting', '#fontSelect'].forEach(selector => {
    const select = $(selector);
    select.querySelectorAll('option[data-custom-font]').forEach(option => option.remove());
    state.customFonts.filter(font => !/^medieval\s*sharp$/i.test(font.name)).forEach(font => {
      const option = document.createElement('option');
      option.value = `custom:${font.id}`;
      option.textContent = font.name;
      option.dataset.customFont = 'true';
      select.append(option);
    });
  });
}

async function loadYears() {
  state.years = await api.listYears();
  renderYears();
}

function renderYears() {
  $('#yearGrid').innerHTML = state.years.map((year, index) => `
    <button class="year-card" data-year="${year.year}">
      <span class="tape"></span>
      <div><span class="index">VOLUME ${pad(index + 1)}</span><h2>${escapeHtml(year.title || year.year)}</h2><p>${escapeHtml(year.subtitle || '我的年度手帐')}</p></div>
      <img src="${stickerSrc(YEAR_STICKERS[index % YEAR_STICKERS.length])}" alt="">
      <footer><i data-lucide="book-open"></i><span>${year.note_count} 篇记录</span><i data-lucide="arrow-up-right"></i></footer>
    </button>`).join('');
  $$('.year-card').forEach(card => card.addEventListener('click', () => openYearCover(Number(card.dataset.year))));
  refreshIcons();
}

function openYearCover(year) {
  state.currentYear = year;
  const settings = state.years.find(item => item.year === year) || {
    year, title: String(year), subtitle: '我的年度手帐'
  };
  $('#coverYearNumber').textContent = year;
  $('#coverYearTitle').textContent = settings.title || String(year);
  $('#coverYearSubtitle').textContent = settings.subtitle || '我的年度手帐';
  const surface = $('#yearCoverSurface');
  surface.classList.toggle('custom-cover', Boolean(settings.cover_image));
  surface.style.backgroundImage = settings.cover_image ? `url("${settings.cover_image}")` : '';
  $('#coverTitleArt').src = settings.cover_title_image || '../Angelina/UI素材/9-1.png';
  showView('yearCover');
}

async function openYearOverview(year, changeView = true) {
  state.currentYear = year;
  state.yearNotes = await api.getYearNotes(year, state.selectedTag);
  const settings = state.years.find(item => item.year === year) || {
    year, title: String(year), subtitle: '我的年度手帐'
  };
  $('#overviewKicker').textContent = `${year} · YEAR IN REVIEW`;
  $('#overviewYearTitle').textContent = settings.title;
  $('#overviewYearSubtitle').textContent = settings.subtitle;
  $('#overviewWrittenDays').textContent = state.yearNotes.length;
  renderOverviewMonths();
  renderOverviewTags();
  renderJournalStream();
  if (changeView) showView('yearOverview');
}

function renderOverviewMonths() {
  const counts = Array(12).fill(0);
  state.yearNotes.forEach(note => { counts[Number(note.note_date.slice(5, 7)) - 1] += 1; });
  $('#overviewMonthFilters').innerHTML = MONTHS.map((month, index) => `
    <button class="overview-month" data-month="${index}">
      <span>${pad(index + 1)}</span><strong>${month}</strong><small>${counts[index]} 篇</small>
    </button>`).join('');
  $$('.overview-month').forEach(button => button.addEventListener('click', async () => {
    state.currentMonth = Number(button.dataset.month);
    await openYear(state.currentYear);
  }));
}

function renderOverviewTags() {
  $('#overviewTagFilters').innerHTML = `
    <button class="overview-tag ${state.selectedTag ? '' : 'active'}" data-tag="">全部</button>
    ${state.tags.map(tag => `<button class="overview-tag ${state.selectedTag === tag.id ? 'active' : ''}" data-tag="${tag.id}"><i class="tag-color" style="background:${tag.color}"></i>${escapeHtml(tag.name)}</button>`).join('')}`;
  $$('#overviewTagFilters [data-tag]').forEach(button => button.addEventListener('click', () => selectTag(button.dataset.tag)));
}

function renderJournalStream() {
  $('#journalResultCount').textContent = `${state.yearNotes.length} 篇日志`;
  if (!state.yearNotes.length) {
    $('#journalStream').innerHTML = `<div class="journal-empty"><i data-lucide="notebook-pen"></i><strong>这一年还没有符合条件的日志</strong><p>从月份日历中选择一天开始记录。</p></div>`;
    refreshIcons();
    return;
  }
  $('#journalStream').innerHTML = [...state.yearNotes].reverse().map(note => {
    const date = new Date(`${note.note_date}T12:00:00`);
    const excerpt = stripHtml(note.content) || '这一天留下了一则记录。';
    const tags = note.tags ? note.tags.split(', ').filter(Boolean) : [];
    return `<button class="journal-entry" data-date="${note.note_date}">
      <time><strong>${pad(date.getDate())}</strong><span>${pad(date.getMonth() + 1)}月</span><small>${WEEKDAYS[date.getDay()]}</small></time>
      <span class="journal-body"><strong>${escapeHtml(note.title || `${date.getMonth() + 1}月${date.getDate()}日`)}</strong><span>${escapeHtml(excerpt)}</span><small>${tags.map(tag => `<i>${escapeHtml(tag)}</i>`).join('')}</small></span>
      <i class="journal-arrow" data-lucide="arrow-up-right"></i>
    </button>`;
  }).join('');
  $$('.journal-entry').forEach(entry => entry.addEventListener('click', () => openEditor(entry.dataset.date, 'yearOverview')));
  refreshIcons();
}

function renderArchiveResults(containerSelector, notes, emptyMessage) {
  const container = $(containerSelector);
  if (!notes.length) {
    container.innerHTML = `<div class="journal-empty"><i data-lucide="book-open"></i><strong>${escapeHtml(emptyMessage)}</strong></div>`;
    refreshIcons();
    return;
  }
  container.innerHTML = notes.map(note => {
    const date = new Date(`${note.note_date}T12:00:00`);
    const excerpt = stripHtml(note.content) || '这一天留下了一则记录。';
    const tags = note.tags ? note.tags.split(', ').filter(Boolean) : [];
    return `<button class="journal-entry" data-date="${note.note_date}">
      <time><strong>${pad(date.getDate())}</strong><span>${pad(date.getMonth() + 1)}月</span><small>${date.getFullYear()} · ${WEEKDAYS[date.getDay()]}</small></time>
      <span class="journal-body"><strong>${escapeHtml(note.title || `${date.getMonth() + 1}月${date.getDate()}日`)}</strong><span>${escapeHtml(excerpt)}</span><small>${tags.map(tag => `<i>${escapeHtml(tag)}</i>`).join('')}</small></span>
      <i class="journal-arrow" data-lucide="${note.is_favorite ? 'star' : 'arrow-up-right'}"${note.is_favorite ? ' fill="currentColor"' : ''}></i>
    </button>`;
  }).join('');
  container.querySelectorAll('.journal-entry').forEach(entry => entry.addEventListener('click', () => {
    state.currentYear = Number(entry.dataset.date.slice(0, 4));
    openEditor(entry.dataset.date, state.currentView);
  }));
  refreshIcons();
}

async function runSearch() {
  const query = $('#searchInput').value.trim();
  if (!query) {
    $('#searchResultCount').textContent = '输入关键词开始搜索';
    $('#searchResults').innerHTML = '';
    return;
  }
  const notes = await api.searchNotes(query);
  $('#searchResultCount').textContent = `${notes.length} 篇日志`;
  renderArchiveResults('#searchResults', notes, '没有找到匹配的日志');
}

async function loadFavorites() {
  const notes = await api.listFavoriteNotes();
  $('#favoriteResultCount').textContent = `${notes.length} 篇收藏`;
  renderArchiveResults('#favoriteResults', notes, '还没有收藏日志');
}

// ── 备忘录 ────────────────────────────────────────────────────────────────
function formatMemoTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return sameDay ? `今天 ${time}` : `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${time}`;
}

function renderMemos() {
  const query = state.memoQuery.trim().toLowerCase();
  const visible = state.memos.filter(memo => {
    if (state.memoFilter === 'active' && memo.done) return false;
    if (state.memoFilter === 'done' && !memo.done) return false;
    if (query && !`${memo.title} ${memo.content}`.toLowerCase().includes(query)) return false;
    return true;
  });
  $('#memoResultCount').textContent = `${visible.length} 条备忘`;
  $$('.memo-filter').forEach(button => button.classList.toggle('active', button.dataset.filter === state.memoFilter));
  const container = $('#memoList');
  if (!visible.length) {
    const emptyTitle = query ? '没有匹配的备忘' : state.memoFilter === 'done' ? '还没有已完成的备忘' : '备忘清单是空的';
    const emptyHint = query ? '换个关键词试试，或清空搜索。' : '点右上角「新建备忘」，记下第一件想留住的事。';
    container.innerHTML = `<div class="memo-empty"><i data-lucide="clipboard-list"></i><strong>${escapeHtml(emptyTitle)}</strong><p>${escapeHtml(emptyHint)}</p></div>`;
    refreshIcons();
    return;
  }
  container.innerHTML = visible.map(memo => {
    const body = memo.content.trim();
    const longTerm = Boolean(memo.long_term);
    return `<article class="memo-card${memo.done ? ' is-done' : ''}${memo.pinned ? ' is-pinned' : ''}${longTerm ? ' is-long-term' : ''}" data-id="${memo.id}">
      <div class="memo-card-top">
        ${longTerm ? '<span class="memo-long-term-badge" title="长期备忘">长期</span>' : `<button class="memo-check-button" data-action="toggle-done" title="${memo.done ? '标记为未完成' : '标记为已完成'}" aria-label="切换完成状态"><i data-lucide="check"></i></button>`}
        <h3 class="memo-card-title">${escapeHtml(memo.title || '未命名备忘')}</h3>
      </div>
      <p class="memo-card-body${body ? '' : ' memo-card-empty-body'}">${escapeHtml(body || '（暂无内容）')}</p>
      <div class="memo-card-footer">
        <span class="memo-card-time">${escapeHtml(formatMemoTime(memo.updated_at))}</span>
        <span class="memo-card-actions">
          <button class="icon-button memo-pin${memo.pinned ? ' active' : ''}" data-action="toggle-pin" title="${memo.pinned ? '取消置顶' : '置顶'}" aria-label="切换置顶"><i data-lucide="pin"></i></button>
          <button class="icon-button" data-action="edit" title="编辑" aria-label="编辑"><i data-lucide="pencil"></i></button>
          <button class="icon-button" data-action="delete" title="删除" aria-label="删除"><i data-lucide="trash-2"></i></button>
        </span>
      </div>
    </article>`;
  }).join('');
  container.querySelectorAll('.memo-card').forEach(card => {
    const id = Number(card.dataset.id);
    card.querySelectorAll('[data-action]').forEach(button => {
      button.addEventListener('click', async event => {
        event.stopPropagation();
        await handleMemoAction(button.dataset.action, id);
      });
    });
  });
  refreshIcons();
}

async function loadMemos() {
  state.memos = await api.listMemos();
  renderMemos();
}

async function handleMemoAction(action, id) {
  const memo = state.memos.find(item => item.id === id);
  if (!memo) return;
  if (action === 'toggle-done' || action === 'toggle-pin') {
    const field = action === 'toggle-done' ? 'done' : 'pinned';
    await api.toggleMemo(id, field);
    await loadMemos();
  } else if (action === 'edit') {
    openMemoDialog(memo);
  } else if (action === 'delete') {
    const ok = await confirmAction({
      title: '删除这条备忘？',
      message: `「${memo.title || '未命名备忘'}」将被永久删除，此操作无法撤销。`,
      confirmLabel: '删除', kicker: 'DELETE MEMO'
    });
    if (!ok) return;
    await api.deleteMemo(id);
    await loadMemos();
  }
}

function syncLongTermOptions() {
  const longTerm = $('#memoLongTermInput').checked;
  const doneInput = $('#memoDoneInput');
  doneInput.disabled = longTerm;
  if (longTerm) doneInput.checked = false;
  doneInput.closest('label').classList.toggle('is-disabled', longTerm);
}

function openMemoDialog(memo = null) {
  $('#memoForm').reset();
  $('#memoId').value = memo ? String(memo.id) : '';
  $('#memoTitleInput').value = memo ? memo.title : '';
  $('#memoContentInput').value = memo ? memo.content : '';
  $('#memoLongTermInput').checked = memo ? Boolean(memo.long_term) : false;
  $('#memoDoneInput').checked = memo ? Boolean(memo.done) : false;
  $('#memoPinnedInput').checked = memo ? Boolean(memo.pinned) : false;
  syncLongTermOptions();
  $('#memoDialogTitle').textContent = memo ? '编辑备忘' : '新建备忘';
  openDialog($('#memoDialog'), $('#memoTitleInput'));
  refreshIcons();
}

async function saveMemoFromDialog(event) {
  event.preventDefault();
  const id = $('#memoId').value;
  const longTerm = $('#memoLongTermInput').checked;
  const payload = {
    title: $('#memoTitleInput').value.trim(),
    content: $('#memoContentInput').value,
    longTerm,
    done: longTerm ? false : $('#memoDoneInput').checked,
    pinned: $('#memoPinnedInput').checked
  };
  if (!payload.title && !payload.content.trim()) {
    closeDialog($('#memoDialog'));
    return;
  }
  if (id) payload.id = Number(id);
  await api.saveMemo(payload);
  closeDialog($('#memoDialog'));
  await loadMemos();
}

function daysRemaining(deletedAt) {
  const elapsed = Date.now() - new Date(`${deletedAt}Z`).getTime();
  return Math.max(0, 30 - Math.floor(elapsed / 86400000));
}

async function loadTrash() {
  const notes = await api.listTrashNotes();
  $('#trashResultCount').textContent = `${notes.length} 篇日志`;
  const container = $('#trashResults');
  if (!notes.length) {
    container.innerHTML = '<div class="journal-empty"><i data-lucide="trash-2"></i><strong>回收站是空的</strong><p>删除的日志会在这里保留 30 天。</p></div>';
    refreshIcons();
    return;
  }
  container.innerHTML = notes.map(note => {
    const date = new Date(`${note.note_date}T12:00:00`);
    const excerpt = stripHtml(note.content) || '这一天留下了一则记录。';
    return `<article class="journal-entry trash-entry" data-date="${note.note_date}">
      <time><strong>${pad(date.getDate())}</strong><span>${pad(date.getMonth() + 1)}月</span><small>${date.getFullYear()}</small></time>
      <span class="journal-body"><strong>${escapeHtml(note.title || `${date.getMonth() + 1}月${date.getDate()}日`)}</strong><span>${escapeHtml(excerpt)}</span><small>还会保留 ${daysRemaining(note.deleted_at)} 天</small></span>
      <span class="trash-actions"><button class="icon-button restore-note" title="恢复日志" aria-label="恢复日志"><i data-lucide="rotate-ccw"></i></button><button class="icon-button purge-note" title="永久删除" aria-label="永久删除"><i data-lucide="trash-2"></i></button></span>
    </article>`;
  }).join('');
  $$('.restore-note').forEach(button => button.addEventListener('click', async event => {
    const date = event.currentTarget.closest('[data-date]').dataset.date;
    await api.restoreNote(date);
    await loadTrash();
  }));
  $$('.purge-note').forEach(button => button.addEventListener('click', async event => {
    const date = event.currentTarget.closest('[data-date]').dataset.date;
    if (!await confirmAction({ title: '永久删除日志？', message: '永久删除后无法恢复日志、标签关联和贴纸。', confirmLabel: '永久删除' })) return;
    await api.purgeNote(date);
    await loadTrash();
  }));
  refreshIcons();
}

async function selectTag(value) {
  state.selectedTag = value ? Number(value) : null;
  renderTagFilters();
  if (!state.currentYear) return;
  if (state.currentView === 'yearOverview') await openYearOverview(state.currentYear, false);
  if (state.currentView === 'year') await openYear(state.currentYear, false);
}

function renderTagFilters() {
  const container = $('#tagFilters');
  if (!container) return;
  container.innerHTML = `<button class="tag-filter ${state.selectedTag ? '' : 'active'}" data-tag=""><span class="tag-color" style="background:#fff"></span>全部</button>` +
    state.tags.map(tag => `<button class="tag-filter ${state.selectedTag === tag.id ? 'active' : ''}" data-tag="${tag.id}"><span class="tag-color" style="background:${tag.color}"></span>${escapeHtml(tag.name)}</button>`).join('');
  $$('.tag-filter').forEach(button => button.addEventListener('click', async () => {
    await selectTag(button.dataset.tag);
  }));
}

async function openYear(year, changeView = true) {
  state.currentYear = year;
  state.yearNotes = await api.getYearNotes(year, state.selectedTag);
  const settings = state.years.find(item => item.year === year) || { year, title: String(year), subtitle: '' };
  $('#yearKicker').textContent = `${year} · ANNUAL NOTES`;
  $('#yearTitle').textContent = settings.title;
  $('#yearSubtitle').textContent = settings.subtitle;
  $('#writtenDays').textContent = state.yearNotes.length;
  renderMonthTabs();
  renderCalendar();
  if (changeView) showView('year');
}

function renderMonthTabs() {
  $('#monthTabs').innerHTML = MONTHS.map((month, index) => `<button class="month-tab ${state.currentMonth === index ? 'active' : ''}" data-month="${index}">${index + 1}月</button>`).join('');
  $$('.month-tab').forEach(tab => tab.addEventListener('click', () => {
    state.currentMonth = Number(tab.dataset.month);
    renderMonthTabs();
    renderCalendar();
  }));
}

function renderCalendar() {
  const year = state.currentYear;
  const month = state.currentMonth;
  const firstDay = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const noteMap = new Map(state.yearNotes.map(note => [note.note_date, note]));
  const today = dateKey(new Date());
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push('<div class="day-cell empty"></div>');
  for (let day = 1; day <= days; day++) {
    const key = `${year}-${pad(month + 1)}-${pad(day)}`;
    const note = noteMap.get(key);
    const moodIcon = note ? ({ sunny: '☀', cloudy: '☁', rainy: '☂', windy: '≋', snowy: '❄', stormy: 'ϟ', happy: '☺', calm: '◌', excited: '✦', inspired: '✧', loved: '♥', sleepy: '☾', tired: '◒', anxious: '◒', sad: '◔', angry: '✹' }[note.mood] || '•') : '';
    cells.push(`<button class="day-cell ${note ? 'has-entry' : ''} ${note?.is_favorite ? 'is-favorite' : ''} ${today === key ? 'is-today' : ''}" data-date="${key}">
      <span class="day-number">${day}</span>
      ${note ? `<span class="day-indicators"><i>${moodIcon}</i>${note.is_favorite ? '<i data-lucide="star"></i>' : ''}</span><span class="day-preview">${escapeHtml(note.title || stripHtml(note.content) || '这一天有一则记录')}</span><span class="day-tags">${escapeHtml(note.tags || '')}</span>` : ''}
    </button>`);
  }
  while (cells.length % 7) cells.push('<div class="day-cell empty"></div>');
  $('#calendar').innerHTML = `<div class="calendar-weekdays">${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map(day => `<div>${day}</div>`).join('')}</div><div class="calendar-grid">${cells.join('')}</div>`;
  $$('.day-cell[data-date]').forEach(cell => cell.addEventListener('click', () => openEditor(cell.dataset.date)));
  refreshIcons();
}

function textWordCount(value) {
  const text = stripHtml(value).replace(/\s+/g, ' ').trim();
  if (!text) return 0;
  return (text.match(/[\u3400-\u9fff]/g) || []).length + (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
}

function longestStreak(notes) {
  let longest = 0, current = 0, previous = null;
  notes.forEach(note => { const date = new Date(`${note.note_date}T12:00:00`); current = previous && (date - previous) === 86400000 ? current + 1 : 1; longest = Math.max(longest, current); previous = date; });
  return longest;
}

async function loadStats(year = state.currentYear || new Date().getFullYear()) {
  const data = await api.getYearStats(year);
  $('#statsYearSelect').innerHTML = state.years.map(item => `<option value="${item.year}" ${Number(item.year) === Number(year) ? 'selected' : ''}>${item.year}</option>`).join('');
  const words = data.notes.reduce((sum, note) => sum + textWordCount(`${note.title} ${note.content}`), 0);
  $('#statsDescription').textContent = `${year} 年，共 ${data.notes.length} 篇可回看的日志。`;
  $('#statsSummary').innerHTML = `<article><strong>${words.toLocaleString()}</strong><span>年度字数</span></article><article><strong>${longestStreak(data.notes)}</strong><span>最长连续记录</span></article><article><strong>${data.notes.length}</strong><span>记录天数</span></article>`;
  const moodLabels = { sunny: '晴朗', cloudy: '多云', rainy: '下雨', windy: '刮风', snowy: '下雪', stormy: '雷雨', happy: '开心', calm: '平静', excited: '兴奋', inspired: '有灵感', loved: '喜欢', sleepy: '困倦', tired: '疲惫', anxious: '焦虑', sad: '难过', angry: '生气' };
  const bars = (items, color) => items.length ? items.map(item => `<div class="stats-bar"><span>${escapeHtml(item.name || moodLabels[item.mood] || item.mood)}</span><i><b style="width:${Math.max(8, item.count / Math.max(...items.map(entry => entry.count)) * 100)}%;background:${item.color || color}"></b></i><em>${item.count}</em></div>`).join('') : '<p class="stats-empty">这一年还没有数据。</p>';
  $('#statsTags').innerHTML = bars(data.tags, 'var(--blue)');
  $('#statsMoods').innerHTML = bars(data.moods, 'var(--coral)');
}

async function openEditor(date, returnView = state.currentView) {
  if (state.dirty) await saveCurrentNote();
  state.editorReturnView = ['year', 'search', 'favorites', 'trash', 'stats'].includes(returnView) ? returnView : 'yearOverview';
  state.currentDate = date;
  state.stickerMode = false;
  const note = await api.getNote(date);
  state.stickers = note.stickers.map(item => ({ ...item }));
  state.selectedSticker = null;
  const parsed = new Date(`${date}T12:00:00`);
  $('#editorYear').textContent = `${parsed.getFullYear()} · DAILY NOTE`;
  $('#editorDate').textContent = `${MONTHS[parsed.getMonth()]} ${parsed.getDate()}日`;
  $('#weekdayLabel').textContent = `${WEEKDAYS[parsed.getDay()]} / ${date}`;
  $('#noteTitle').value = note.title;
  $('#noteContent').innerHTML = note.content;
  trimTrailingEmptyBlocks();
  $('#moodSelect').value = note.mood;
  state.currentFavorite = Boolean(note.is_favorite);
  renderNoteTags(note.tags.map(tag => tag.id));
  renderPlacedStickers();
  showView('editor');
  setDirty(false);
  const hasContent = Boolean(
    note.title.trim() || stripHtml(note.content) || note.tags.length || note.stickers.length
  );
  state.currentHasContent = hasContent;
  updateFavoriteButton();
  setEditorMode(!hasContent);
  if (!state.editing) enhanceNoteLinks();
}

function enhanceNoteLinks() {
  const content = $('#noteContent');
  if (!content) return;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const replacements = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest('a, script, style')) continue;
    if (/\[\[([^\]\n]+)\]\]/.test(node.nodeValue)) replacements.push(node);
  }
  replacements.forEach(node => {
    const fragment = document.createDocumentFragment();
    const pieces = node.nodeValue.split(/(\[\[[^\]\n]+\]\])/g);
    pieces.forEach(piece => {
      const match = piece.match(/^\[\[([^\]\n]+)\]\]$/);
      if (!match) fragment.append(piece);
      else {
        const link = document.createElement('button');
        link.type = 'button'; link.className = 'note-link'; link.dataset.title = match[1].trim(); link.textContent = match[1].trim();
        fragment.append(link);
      }
    });
    node.replaceWith(fragment);
  });
  $$('.note-link').forEach(link => link.addEventListener('click', async event => {
    if (state.editing) return;
    event.preventDefault();
    const note = await api.getNoteByTitle(link.dataset.title);
    if (!note) { link.classList.add('missing'); return; }
    state.currentYear = Number(note.note_date.slice(0, 4));
    await openEditor(note.note_date, 'yearOverview');
  }));
}

function trimTrailingEmptyBlocks() {
  const content = $('#noteContent');
  if (!content) return;
  const isEmpty = node => {
    if (node.nodeType === Node.TEXT_NODE) return !node.nodeValue.replace(/\u00a0/g, ' ').trim();
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    if (node.matches('img, video, iframe, table, hr')) return false;
    return !node.textContent.replace(/\u00a0/g, ' ').trim() && !node.querySelector('img, video, iframe, table, hr');
  };
  while (content.lastChild && isEmpty(content.lastChild)) content.lastChild.remove();
  // Browsers often leave several terminal <br> nodes after rich-text editing.
  while (content.lastElementChild?.tagName === 'BR') content.lastElementChild.remove();
}

function updateFavoriteButton() {
  const button = $('#favoriteNoteButton');
  button.disabled = !state.currentHasContent;
  button.classList.toggle('active', state.currentFavorite);
  button.title = state.currentFavorite ? '取消收藏' : '收藏这篇日志';
  button.setAttribute('aria-label', button.title);
  button.innerHTML = `<i data-lucide="star"${state.currentFavorite ? ' fill="currentColor"' : ''}></i>`;
  refreshIcons();
}

async function openRandomNote(favoritesOnly = false) {
  const note = await api.getRandomNote(favoritesOnly);
  if (!note) {
    showToast(favoritesOnly ? '还没有收藏的日志。' : '还没有可以随机阅读的日志。', 'info');
    return;
  }
  state.currentYear = Number(note.note_date.slice(0, 4));
  await openEditor(note.note_date, 'yearOverview');
}

function setEditorMode(editing) {
  state.editing = editing;
  if (editing) restoreNoteLinkTokens();
  if (!editing) state.stickerMode = false;
  $('#editorView').classList.toggle('reading', !editing);
  $('#editorView').classList.toggle('editing', editing);
  $('#noteTitle').readOnly = !editing;
  $('#noteContent').contentEditable = editing ? 'true' : 'false';
  $('#moodSelect').disabled = !editing;
  $('#editNoteButton').hidden = editing;
  $('#saveButton').hidden = !editing;
  $('#editorSaveHint').hidden = !editing;
  $('#editorView').classList.toggle('no-note-title', !editing && !$('#noteTitle').value.trim());
  $$('.format-toolbar button, .format-toolbar select, #noteTags input, #randomSticker, #editorAddTag')
    .forEach(control => { control.disabled = !editing; });
  if (!editing) {
    state.selectedSticker = null;
    renderPlacedStickers();
  }
  updateStickerMode();
}

function renderStickerLibrary() {
  $('#stickerLibrary').innerHTML = `
    <p class="sticker-group-label">人物贴纸</p>
    ${CHARACTER_STICKERS.map(name => `<button class="sticker-option" data-asset="${name}" title="拖拽${name}贴纸到正文" draggable="true"><img src="${stickerSrc(name)}" alt="${name}" loading="lazy" decoding="async"></button>`).join('')}
    <p class="sticker-group-label">UI 装饰</p>
    ${UI_STICKERS.map(item => `<button class="sticker-option" data-asset="${item.asset}" title="拖拽${item.label}到正文" draggable="true"><img src="${stickerSrc(item.asset)}" alt="${item.label}" loading="lazy" decoding="async"></button>`).join('')}`;
  $$('.sticker-option').forEach(button => button.addEventListener('dragstart', event => {
    if (!state.editing) { event.preventDefault(); return; }
    event.dataTransfer.setData('text/x-angelina-sticker', button.dataset.asset);
    event.dataTransfer.effectAllowed = 'copy';
    button.classList.add('dragging');
  }));
  $$('.sticker-option').forEach(button => button.addEventListener('dragend', () => button.classList.remove('dragging')));
}

function restoreNoteLinkTokens() {
  $$('.note-link').forEach(link => link.replaceWith(document.createTextNode(`[[${link.dataset.title}]]`)));
}

function insertNoteLink(title) {
  const cleanTitle = String(title || '').replace(/[\[\]]/g, '').trim();
  if (!cleanTitle) return;
  const content = $('#noteContent');
  content.focus();
  const selection = window.getSelection();
  if (noteLinkRange) {
    selection.removeAllRanges();
    selection.addRange(noteLinkRange);
  }
  document.execCommand('insertText', false, `[[${cleanTitle}]]`);
  noteLinkRange = null;
  setDirty(true);
}

async function renderNoteLinkResults(query = '') {
  const notes = await api.listNoteTitles(query);
  const container = $('#noteLinkResults');
  container.innerHTML = notes.length ? notes.map(note => `<button type="button" class="note-link-result" data-title="${escapeHtml(note.title)}"><span>${escapeHtml(note.title)}</span><small>${note.note_date}</small></button>`).join('') : '<p class="note-link-empty">没有匹配的日志标题。</p>';
  $$('.note-link-result').forEach(button => button.addEventListener('click', () => {
    closeDialog($('#noteLinkDialog'), () => {
      requestAnimationFrame(() => insertNoteLink(button.dataset.title));
    });
  }));
}

function openNoteLinkDialog() {
  const selection = window.getSelection();
  noteLinkRange = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  $('#noteLinkSearch').value = '';
  renderNoteLinkResults();
  openDialog($('#noteLinkDialog'), $('#noteLinkSearch'));
}

async function openHistoryDialog() {
  const history = await api.listNoteHistory(state.currentDate);
  const container = $('#historyResults');
  container.innerHTML = history.length ? history.map(item => `<article class="history-item"><div><strong>${escapeHtml(item.title || '无标题日志')}</strong><small>${new Date(item.snapshot_at).toLocaleString()}</small><p>${escapeHtml(stripHtml(item.content).slice(0, 120) || '空白版本')}</p></div><button type="button" class="secondary-button btn-sm restore-history" data-id="${item.id}">恢复</button></article>`).join('') : '<p class="note-link-empty">暂时没有历史版本。</p>';
  $$('.restore-history').forEach(button => button.addEventListener('click', async () => {
    const restored = await api.restoreNoteHistory(Number(button.dataset.id));
    if (!restored) return;
    $('#noteTitle').value = restored.title;
    $('#noteContent').innerHTML = restored.content;
    $('#moodSelect').value = restored.mood;
    state.currentFavorite = Boolean(restored.is_favorite);
    updateFavoriteButton(); setEditorMode(true); setDirty(true); closeDialog($('#historyDialog'));
    showToast('已恢复所选历史版本', 'success');
  }));
  openDialog($('#historyDialog'));
  refreshIcons();
}

function addSticker(asset, randomize = false, position = null) {
  const noteScroll = $('#noteScroll');
  const xRange = Math.max(120, noteScroll.clientWidth - 180);
  const yRange = Math.max(140, Math.max(noteScroll.scrollHeight, noteScroll.clientHeight) - 140);
  const index = state.stickers.length;
  const seeded = (state.currentDate.replaceAll('-', '').split('').reduce((sum, n) => sum + Number(n), 0) * 37 + index * 83) % 997;
  const random = randomize ? Math.random() : seeded / 997;
  state.stickers.push({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    asset,
    x: position ? position.x : 30 + (random * xRange) % xRange,
    y: position ? position.y : 24 + ((random * 1.73) % 1) * yRange,
    rotation: Math.round(-12 + ((random * 2.31) % 1) * 24),
    scale: (asset.startsWith('ui:') ? .72 : .85) + ((random * 3.17) % 1) * .25,
    opacity: 1,
    z_index: index + 1
  });
  state.selectedSticker = state.stickers.at(-1).id;
  clampStickerToPaper(state.stickers.at(-1));
  renderPlacedStickers();
  setDirty(true);
}

function syncStickerLayerSize() {
  const layer = $('#stickerLayer');
  const noteScroll = $('#noteScroll');
  const noteContent = $('#noteContent');
  if (!layer || !noteScroll || !noteContent) return;
  layer.style.width = `${noteScroll.clientWidth}px`;
  layer.style.height = `${Math.max(noteScroll.clientHeight, noteContent.scrollHeight)}px`;
}

function clampStickerToPaper(sticker) {
  const layer = $('#stickerLayer');
  if (!layer || !sticker) return;
  syncStickerLayerSize();
  const visualSize = 120 * sticker.scale;
  const rotationPadding = Math.abs(Math.sin(sticker.rotation * Math.PI / 180)) * visualSize * .28;
  const edge = Math.max(72, visualSize + rotationPadding);
  sticker.x = Math.max(0, Math.min(layer.clientWidth - edge, sticker.x));
  sticker.y = Math.max(0, Math.min(layer.clientHeight - edge, sticker.y));
}

function renderPlacedStickers() {
  syncStickerLayerSize();
  $('#stickerLayer').innerHTML = state.stickers.map(sticker => `<img class="placed-sticker ${state.selectedSticker === sticker.id ? 'selected' : ''}" data-id="${sticker.id}" src="${stickerSrc(sticker.asset)}" alt="${stickerLabel(sticker.asset)}贴纸" draggable="false" style="left:${sticker.x}px;top:${sticker.y}px;z-index:${sticker.z_index};opacity:${sticker.opacity ?? 1};--sticker-rot:${sticker.rotation}deg;--sticker-scale:${sticker.scale}">`).join('');
  $$('.placed-sticker').forEach(bindStickerDrag);
  updateStickerControls();
}

function bindStickerDrag(element) {
  element.addEventListener('pointerdown', event => {
    if (!state.editing) return;
    event.preventDefault();
    state.selectedSticker = element.dataset.id;
    const sticker = state.stickers.find(item => item.id === state.selectedSticker);
    if (!sticker) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = sticker.x;
    const originY = sticker.y;
    let moved = false;
    element.setPointerCapture(event.pointerId);
    element.classList.remove('is-settling');
    element.classList.add('is-dragging');
    $$('.placed-sticker').forEach(item => item.classList.toggle('selected', item === element));
    updateStickerControls();
    const finishDrag = () => {
      element.onpointermove = null;
      element.onpointerup = null;
      element.onpointercancel = null;
      element.style.left = `${sticker.x}px`;
      element.style.top = `${sticker.y}px`;
      element.style.setProperty('--drag-dx', '0px');
      element.style.setProperty('--drag-dy', '0px');
      element.classList.remove('is-dragging');
      if (moved && !prefersReducedMotion()) {
        element.classList.add('is-settling');
        setTimeout(() => element.classList.remove('is-settling'), 200);
      }
    };
    element.onpointermove = move => {
      moved = true;
      sticker.x = originX + move.clientX - startX;
      sticker.y = originY + move.clientY - startY;
      clampStickerToPaper(sticker);
      element.style.setProperty('--drag-dx', `${sticker.x - originX}px`);
      element.style.setProperty('--drag-dy', `${sticker.y - originY}px`);
      setDirty(true);
    };
    element.onpointerup = finishDrag;
    element.onpointercancel = finishDrag;
  });
}

function updateStickerControls() {
  const sticker = state.stickers.find(item => item.id === state.selectedSticker);
  $('#paper').classList.toggle('sticker-editing', Boolean(sticker));
  $('#stickerControls').classList.toggle('disabled', !sticker);
  if (sticker) {
    const rotation = ((Math.round(sticker.rotation) % 360) + 360) % 360;
    $('#rotateSticker').value = rotation;
    $('#rotateStickerValue').textContent = `${rotation}°`;
    $('#scaleSticker').value = Math.round(sticker.scale * 100);
    $('#scaleStickerValue').textContent = `${Math.round(120 * sticker.scale)} px`;
    $('#opacitySticker').value = Math.round((sticker.opacity ?? 1) * 100);
    $('#opacityStickerValue').textContent = `${Math.round((sticker.opacity ?? 1) * 100)}%`;
  } else {
    $('#rotateStickerValue').textContent = '0°';
    $('#scaleStickerValue').textContent = '120 px';
    $('#opacityStickerValue').textContent = '100%';
  }
}

function updateStickerMode() {
  const enabled = state.editing && state.stickerMode;
  $('#paper').classList.toggle('sticker-mode', enabled);
  const button = $('#stickerModeButton');
  button.classList.toggle('active', enabled);
  button.setAttribute('aria-pressed', String(enabled));
  button.title = enabled ? '退出贴纸模式' : '开启贴纸模式';
  button.setAttribute('aria-label', button.title);
}

function clearStickerSelection() {
  if (!state.selectedSticker) return;
  state.selectedSticker = null;
  $$('.placed-sticker').forEach(item => item.classList.remove('selected'));
  updateStickerControls();
}

function renderNoteTags(selectedIds = []) {
  if (!state.tags.length) {
    $('#noteTags').innerHTML = '<p class="empty-tags">暂无可用标签</p>';
    return;
  }
  $('#noteTags').innerHTML = state.tags.map(tag => `<label class="note-tag"><input type="checkbox" value="${tag.id}" ${selectedIds.includes(tag.id) ? 'checked' : ''}><span><i class="tag-color" style="background:${tag.color}"></i>${escapeHtml(tag.name)}</span><button type="button" class="delete-tag" data-tag-id="${tag.id}" title="删除标签" aria-label="删除${escapeHtml(tag.name)}标签"><i data-lucide="minus"></i></button></label>`).join('');
  $$('#noteTags input').forEach(input => input.addEventListener('change', () => setDirty(true)));
  $$('.delete-tag').forEach(button => button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    const tagId = Number(button.dataset.tagId);
    const tag = state.tags.find(item => item.id === tagId);
    if (!tag || !await confirmAction({ title: '删除标签？', message: `“${tag.name}”会从所有日志中移除，此操作无法撤销。`, confirmLabel: '删除标签' })) return;
    const remainingSelected = $$('#noteTags input:checked').map(input => Number(input.value)).filter(id => id !== tagId);
    await api.deleteTag(tagId);
    if (state.selectedTag === tagId) state.selectedTag = null;
    state.tags = await api.listTags();
    renderNoteTags(remainingSelected);
    renderTagFilters();
    if (state.currentView === 'yearOverview') await openYearOverview(state.currentYear, false);
    refreshIcons();
  }));
  refreshIcons();
}

function setDirty(value) {
  if (value && !state.editing) return;
  state.dirty = value;
  $('#editorSaveHint').textContent = value ? '等待保存' : '已保存';
  $('#saveStatus').textContent = value ? '有尚未保存的更改' : '所有内容已保存';
  if (value && state.preferences.autoSave) {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveCurrentNote, 1200);
  }
}

async function saveCurrentNote() {
  if (!state.currentDate || !state.dirty || isSaving) return;
  isSaving = true;
  clearTimeout(state.saveTimer);
  try {
    $('#editorSaveHint').textContent = '保存中…';
    await api.saveNote({
      note_date: state.currentDate,
      title: $('#noteTitle').value.trim(),
      content: $('#noteContent').innerHTML,
      mood: $('#moodSelect').value,
      is_favorite: state.currentFavorite,
      tagIds: $$('#noteTags input:checked').map(input => Number(input.value)),
      stickers: state.stickers
    });
    state.currentHasContent = Boolean(
      $('#noteTitle').value.trim() || stripHtml($('#noteContent').innerHTML) ||
      $$('#noteTags input:checked').length || state.stickers.length
    );
    updateFavoriteButton();
    state.dirty = false;
    $('#editorSaveHint').textContent = '刚刚保存';
    $('#saveStatus').textContent = '所有内容已保存';
  } catch (err) {
    console.error('保存日志失败', err);
    showToast(`保存失败：${err.message}`, 'error', 3800);
  } finally {
    isSaving = false;
  }
}

function openYearDialog(year = null) {
  const selected = year ? state.years.find(item => item.year === year) : null;
  $('#yearInput').value = selected?.year || (Math.max(...state.years.map(item => item.year), new Date().getFullYear()) + 1);
  $('#yearInput').disabled = Boolean(selected);
  $('#yearTitleInput').value = selected?.title || '';
  $('#yearSubtitleInput').value = selected?.subtitle || '';
  state.pendingYearCover = selected?.cover_image || '';
  state.pendingYearTitleImage = selected?.cover_title_image || '';
  updateYearCoverPreview();
  updateYearTitleImagePreview();
  openDialog($('#yearDialog'), $('#yearTitleInput'));
}

function updateYearCoverPreview() {
  const preview = $('#yearCoverPreview');
  const image = state.pendingYearCover || '../Angelina/BackGround/01.jpg';
  preview.classList.add('has-image');
  preview.style.backgroundImage = `url("${image}")`;
  preview.innerHTML = '';
  $('#removeYearCover').disabled = !state.pendingYearCover;
}

function updateYearTitleImagePreview() {
  const preview = $('#yearTitleImagePreview');
  const image = state.pendingYearTitleImage || '../Angelina/UI素材/9-1.png';
  preview.classList.add('has-image');
  preview.style.backgroundImage = `url("${image}")`;
  preview.innerHTML = '';
  $('#removeYearTitleImage').disabled = !state.pendingYearTitleImage;
}

function openTagDialog() {
  $('#tagNameInput').value = '';
  $('#tagColors').innerHTML = COLORS.map((color, i) => `<button type="button" class="color-choice ${i === 0 ? 'active' : ''}" data-color="${color}" style="background:${color}" aria-label="选择颜色"></button>`).join('');
  $$('.color-choice').forEach(choice => choice.addEventListener('click', () => {
    $$('.color-choice').forEach(item => item.classList.remove('active'));
    choice.classList.add('active');
  }));
  openDialog($('#tagDialog'), $('#tagNameInput'));
}

function bindEvents() {
  // 全局指针抬起：终止所有贴纸拖拽，窗口失焦拖拽不会残留
  document.addEventListener('pointerup', () => {
    $$('.placed-sticker').forEach(el => {
      if (el.classList.contains('is-dragging')) el.onpointerup?.();
      el.onpointermove = null;
      el.onpointerup = null;
      el.onpointercancel = null;
      el.classList.remove('is-dragging');
    });
  });

  document.addEventListener('pointerdown', event => {
    if (event.target.closest('.placed-sticker, #stickerControls')) return;
    clearStickerSelection();
  });
  $('#paper').addEventListener('wheel', event => {
    if (!state.selectedSticker) return;
    if (event.ctrlKey || event.metaKey) {
      const sticker = state.stickers.find(item => item.id === state.selectedSticker);
      if (sticker) updateSelectedSticker('scale', Math.max(.5, Math.min(1.5, sticker.scale + (event.deltaY < 0 ? .05 : -.05))));
      event.preventDefault();
      return;
    }
    $('#noteScroll').scrollTop += event.deltaY;
    event.preventDefault();
  }, { passive: false });
  $('#homeButton').addEventListener('click', async () => { await saveCurrentNote(); await loadYears(); showView('home'); });
  $('[data-view="home"]').addEventListener('click', async () => { await saveCurrentNote(); await loadYears(); showView('home'); });
  $('[data-view="today"]').addEventListener('click', async () => { const now = new Date(); state.currentYear = now.getFullYear(); await openEditor(dateKey(now), 'yearOverview'); });
  $('[data-view="memos"]').addEventListener('click', async () => { await saveCurrentNote(); showView('memos'); await loadMemos(); });
  $('[data-view="search"]').addEventListener('click', async () => { await saveCurrentNote(); showView('search'); $('#searchInput').focus(); });
  $('[data-view="favorites"]').addEventListener('click', async () => { await saveCurrentNote(); showView('favorites'); await loadFavorites(); });
  $('[data-view="stats"]').addEventListener('click', async () => { await saveCurrentNote(); await loadYears(); showView('stats'); await loadStats(); });
  $('[data-view="trash"]').addEventListener('click', async () => { await saveCurrentNote(); showView('trash'); await loadTrash(); });
  $('[data-view="settings"]').addEventListener('click', async () => { await saveCurrentNote(); showView('settings'); });
  $('#backToYears').addEventListener('click', async () => { await openYearOverview(state.currentYear); });
  $('#coverBackButton').addEventListener('click', async event => { event.stopPropagation(); await loadYears(); showView('home'); });
  $('#yearCoverSurface').addEventListener('click', () => openYearOverview(state.currentYear));
  $('#overviewBackButton').addEventListener('click', async () => { await loadYears(); showView('home'); });
  $('#backToYear').addEventListener('click', async () => {
    await saveCurrentNote();
    if (state.editorReturnView === 'year') await openYear(state.currentYear);
    else if (state.editorReturnView === 'search') { showView('search'); await runSearch(); }
    else if (state.editorReturnView === 'favorites') { showView('favorites'); await loadFavorites(); }
    else if (state.editorReturnView === 'trash') { showView('trash'); await loadTrash(); }
    else if (state.editorReturnView === 'stats') { showView('stats'); await loadStats(); }
    else await openYearOverview(state.currentYear);
  });
  $('#editYearButton').addEventListener('click', () => openYearDialog(state.currentYear));
  $('#overviewEditYear').addEventListener('click', () => openYearDialog(state.currentYear));
  $('#pickYearCover').addEventListener('click', async () => {
    const image = await api.pickYearCover();
    if (!image) return;
    state.pendingYearCover = image;
    updateYearCoverPreview();
  });
  $('#removeYearCover').addEventListener('click', () => {
    state.pendingYearCover = '';
    updateYearCoverPreview();
  });
  $('#pickYearTitleImage').addEventListener('click', async () => {
    const image = await api.pickYearTitleImage();
    if (!image) return;
    state.pendingYearTitleImage = image;
    updateYearTitleImagePreview();
  });
  $('#removeYearTitleImage').addEventListener('click', () => {
    state.pendingYearTitleImage = '';
    updateYearTitleImagePreview();
  });
  $('#editorAddTag').addEventListener('click', openTagDialog);
  $('#insertNoteLink').addEventListener('click', openNoteLinkDialog);
  $('#noteLinkSearch').addEventListener('input', event => renderNoteLinkResults(event.target.value));
  $('#saveButton').addEventListener('click', saveCurrentNote);
  $('#favoriteNoteButton').addEventListener('click', async () => {
    if (!state.currentDate || !state.currentHasContent) return;
    state.currentFavorite = !state.currentFavorite;
    await api.setNoteFavorite(state.currentDate, state.currentFavorite);
    updateFavoriteButton();
  });
  $('#moreActionsButton').addEventListener('click', () => {
    const menu = $('#moreActionsMenu');
    if (!menu.classList.contains('active')) openMoreActionsMenu();
    else closeMoreActionsMenu();
  });
  $('#exportNotePdfButton').addEventListener('click', async () => {
    if (!state.currentDate) return;
    await saveCurrentNote();
    closeMoreActionsMenu();
    const btn = $('#exportNotePdfButton');
    setButtonLoading(btn, true);
    try {
      const filePath = await api.exportNotePdf({
        note_date: state.currentDate,
        title: $('#noteTitle').value.trim(),
        content: $('#noteContent').innerHTML,
        mood: $('#moodSelect').value,
        stickers: state.stickers
      });
      if (filePath) {
        $('#editorSaveHint').textContent = 'PDF 已导出';
        showToast('PDF 导出成功', 'success');
      }
    } catch (error) {
      showToast(`导出 PDF 失败：${error.message}`, 'error', 3800);
    } finally {
      setButtonLoading(btn, false);
    }
  });
  document.addEventListener('click', (event) => {
    const menu = $('#moreActionsMenu');
    const button = $('#moreActionsButton');
    if (menu && button && menu.classList.contains('active') && !menu.contains(event.target) && !button.contains(event.target)) {
      closeMoreActionsMenu();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('#moreActionsMenu')?.classList.contains('active')) {
      event.preventDefault();
      closeMoreActionsMenu(true);
    }
  });
  window.addEventListener('resize', () => closeMoreActionsMenu());
  $('#deleteNoteButton').addEventListener('click', async () => {
    if (!state.currentDate) return;
    closeMoreActionsMenu();
    if (!await confirmAction({ title: '删除这篇日志？', message: '这篇日志、标签关联和贴纸将移入回收站保留 30 天。', confirmLabel: '删除日志' })) return;
    await api.deleteNote(state.currentDate);
    const year = Number(state.currentDate.slice(0, 4));
    state.currentDate = null;
    await openYearOverview(year);
    showToast('日志已移入回收站', 'info');
  });
  $('#editNoteButton').addEventListener('click', () => {
    setEditorMode(true);
    $('#noteContent').focus();
  });
  $('#exitEditButton').addEventListener('click', async () => {
    closeMoreActionsMenu();
    await saveCurrentNote();
    setEditorMode(false);
  });
  $('#randomSticker').addEventListener('click', () => {
    const assets = allStickerAssets();
    addSticker(assets[Math.floor(Math.random() * assets.length)], true);
  });
  $('#stickerModeButton').addEventListener('click', () => {
    if (!state.editing) return;
    state.stickerMode = !state.stickerMode;
    if (!state.stickerMode) clearStickerSelection();
    updateStickerMode();
  });
  $('#deleteSticker').addEventListener('click', () => {
    state.stickers = state.stickers.filter(item => item.id !== state.selectedSticker);
    state.selectedSticker = null; renderPlacedStickers(); setDirty(true);
  });
  $('#rotateSticker').addEventListener('input', event => updateSelectedSticker('rotation', Number(event.target.value)));
  $('#scaleSticker').addEventListener('input', event => updateSelectedSticker('scale', Number(event.target.value) / 100));
  $('#opacitySticker').addEventListener('input', event => updateSelectedSticker('opacity', Number(event.target.value) / 100));
  $('#statsYearSelect').addEventListener('change', event => loadStats(Number(event.target.value)));
  ['#noteTitle', '#noteContent', '#moodSelect'].forEach(selector => $(selector).addEventListener('input', () => {
    if (selector === '#noteContent') syncStickerLayerSize();
    setDirty(true);
  }));
  $('#noteContent').addEventListener('keydown', event => {
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedInlineImage && state.editing) {
      event.preventDefault();
      selectedInlineImage.remove();
      selectedInlineImage = null;
      setDirty(true);
      return;
    }
    if (event.key !== 'Tab' || !state.editing) return;
    event.preventDefault();
    document.execCommand('insertText', false, '\u3000\u3000');
    setDirty(true);
  });
  $('#noteContent').addEventListener('click', event => {
    if (event.target.tagName === 'IMG' && state.editing) {
      selectedInlineImage = event.target;
      $$('#noteContent img').forEach(image => image.classList.toggle('inline-image-selected', image === selectedInlineImage));
    } else if (!event.target.closest('.note-link')) {
      selectedInlineImage = null;
      $$('#noteContent img').forEach(image => image.classList.remove('inline-image-selected'));
    }
  });
  $('#noteHistoryButton').addEventListener('click', () => { closeMoreActionsMenu(); openHistoryDialog(); });
  $('#noteScroll').addEventListener('dragover', event => {
    const stickerAsset = event.dataTransfer.types.includes('text/x-angelina-sticker');
    if (!state.editing || !stickerAsset) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    $('#noteScroll').classList.add('sticker-drop-target');
  });
  $('#noteScroll').addEventListener('dragleave', event => {
    if (!$('#noteScroll').contains(event.relatedTarget)) $('#noteScroll').classList.remove('sticker-drop-target');
  });
  $('#noteScroll').addEventListener('drop', event => {
    const asset = event.dataTransfer.getData('text/x-angelina-sticker');
    $('#noteScroll').classList.remove('sticker-drop-target');
    if (!state.editing || !asset) return;
    event.preventDefault();
    const rect = $('#noteScroll').getBoundingClientRect();
    addSticker(asset, false, {
      x: event.clientX - rect.left - 60,
      y: event.clientY - rect.top + $('#noteScroll').scrollTop - 60
    });
  });
  $('#noteContent').addEventListener('dragover', event => {
    const draggingImage = event.dataTransfer.types.includes('text/x-angelina-inline-image');
    if (!state.editing || (!draggingImage && ![...event.dataTransfer.types].includes('Files'))) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = draggingImage ? 'move' : 'copy';
    $('#noteContent').classList.add('drag-over');
  });
  $('#noteContent').addEventListener('dragleave', () => $('#noteContent').classList.remove('drag-over'));
  $('#noteContent').addEventListener('dragstart', event => {
    if (!state.editing || event.target.tagName !== 'IMG') return;
    event.dataTransfer.setData('text/x-angelina-inline-image', '1');
    event.dataTransfer.effectAllowed = 'move';
    event.target.classList.add('image-moving');
  });
  $('#noteContent').addEventListener('dragend', event => {
    if (event.target.tagName === 'IMG') event.target.classList.remove('image-moving');
    $('#noteContent').classList.remove('drag-over');
  });
  $('#noteContent').addEventListener('drop', async event => {
    $('#noteContent').classList.remove('drag-over');
    if (!state.editing) return;
    const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    const movingImage = event.dataTransfer.types.includes('text/x-angelina-inline-image');
    if (movingImage) {
      event.preventDefault();
      const image = $('#noteContent img.image-moving');
      if (image && range) {
        range.insertNode(image);
        range.setStartAfter(image);
        range.collapse(true);
      }
      setDirty(true);
      return;
    }
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file.path) return;
    try {
      const image = await api.importDroppedNoteAttachment(file.path);
      const selection = window.getSelection();
      $('#noteContent').focus();
      if (range) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
      document.execCommand('insertImage', false, image);
      const inserted = $('#noteContent').querySelector('img:last-of-type');
      if (inserted) { inserted.classList.add('movable-image'); inserted.draggable = true; }
      setDirty(true);
    } catch (error) {
      showToast(`图片插入失败：${error.message}`, 'error', 3800);
    }
  });
  // 格式工具栏
  $$('.format-toolbar button[data-command]').forEach(button => button.addEventListener('click', () => {
    if (!state.editing) return;
    document.execCommand(button.dataset.command, false, button.dataset.value || null);
    $('#noteContent').focus();
    setDirty(true);
  }));
  $('#fontSelect').addEventListener('change', event => {
    const editorFonts = {
      mixed: 'Segoe UI, Microsoft YaHei UI, Microsoft YaHei',
      serif: 'Georgia, Times New Roman, Noto Serif SC, Songti SC, SimSun',
      handwritten: 'Segoe Print, Comic Sans MS, KaiTi, STKaiti',
      monospace: 'Consolas, Cascadia Mono, Microsoft YaHei UI, Microsoft YaHei'
    };
    const customFont = state.customFonts.find(font => `custom:${font.id}` === event.target.value);
    if (customFont) document.execCommand('fontName', false, `${customFont.family}, Microsoft YaHei`);
    else if (editorFonts[event.target.value]) document.execCommand('fontName', false, editorFonts[event.target.value]);
    $('#noteContent').focus();
    setDirty(true);
  });
  $('#editorFontSize').addEventListener('change', event => {
    const pixels = Number(event.target.value);
    if (!pixels || !state.editing) return;
    const selection = window.getSelection();
    const range = selection.rangeCount && $('#noteContent').contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange() : null;
    $('#noteContent').focus();
    if (range) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    document.execCommand('fontSize', false, '7');
    $$('#noteContent font[size="7"]').forEach(font => {
      font.removeAttribute('size');
      font.style.fontSize = `${pixels / 16}rem`;
    });
    event.target.value = '';
    setDirty(true);
  });
  // 重构插入图片，移除废弃execCommand
  $('#insertNoteImage').addEventListener('click', async () => {
    if (!state.editing) return;
    const selection = window.getSelection();
    const savedRange = selection.rangeCount && $('#noteContent').contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange() : null;
    const image = await api.pickNoteAttachment();
    if (!image) return;
    $('#noteContent').focus();
    if (savedRange) {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }
    const img = document.createElement('img');
    img.src = image;
    img.style.maxWidth = "100%";
    const range = selection.rangeCount ? selection.getRangeAt(0) : document.createRange();
    range.insertNode(img);
    range.setStartAfter(img);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    setDirty(true);
  });
  $('#deleteNoteImage').addEventListener('click', () => {
    if (!selectedInlineImage || !state.editing) return;
    selectedInlineImage.remove();
    selectedInlineImage = null;
    setDirty(true);
  });
  $('#sidebarCollapse').addEventListener('click', () => {
    state.preferences.collapsedSidebar = !state.preferences.collapsedSidebar;
    savePreferences();
  });
  $('#autoSaveSetting').addEventListener('change', event => { state.preferences.autoSave = event.target.checked; savePreferences(); });
  $('#compactCalendarSetting').addEventListener('change', event => { state.preferences.compactCalendar = event.target.checked; savePreferences(); });
  $('#fontSizeSetting').addEventListener('input', event => { state.preferences.fontSize = Number(event.target.value); savePreferences(); });
  $('#lineHeightSetting').addEventListener('input', event => { state.preferences.lineHeight = Number(event.target.value); savePreferences(); });
  $('#collapsedSidebarSetting').addEventListener('change', event => { state.preferences.collapsedSidebar = event.target.checked; savePreferences(); });
  $$('#themeSetting [data-theme]').forEach(button => button.addEventListener('click', () => {
    if (state.preferences.theme === button.dataset.theme) return;
    if (!prefersReducedMotion()) {
      document.documentElement.classList.add('theme-transitioning');
      clearTimeout(themeTransitionTimer);
      themeTransitionTimer = setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 210);
    }
    state.preferences.theme = button.dataset.theme;
    savePreferences();
  }));
  $('#appFontSetting').addEventListener('change', event => { state.preferences.appFont = event.target.value; savePreferences(); });
  $('#addFontButton').addEventListener('click', async () => {
    const fonts = await api.importCustomFont();
    if (!fonts) return;
    state.customFonts = fonts;
    await registerCustomFonts();
    populateCustomFontOptions();
    applyPreferences();
  });
  $('#randomNoteButton').addEventListener('click', () => openRandomNote(false));
  $('#randomFavoriteButton').addEventListener('click', () => openRandomNote(true));
  $('#searchForm').addEventListener('submit', async event => { event.preventDefault(); await runSearch(); });
  $('#refreshFavorites').addEventListener('click', loadFavorites);
  $('#refreshTrash').addEventListener('click', loadTrash);
  $('#exportDataButton').addEventListener('click', async () => {
    const btn = $('#exportDataButton');
    setButtonLoading(btn, true);
    try {
      const filePath = await api.exportData();
      if (filePath) {
        $('#backupStatus').textContent = `备份已导出：${filePath}`;
        showToast('数据备份已导出', 'success');
      }
    } catch (error) {
      showToast(`导出失败：${error.message}`, 'error', 3800);
    } finally {
      setButtonLoading(btn, false);
    }
  });
  $('#importDataButton').addEventListener('click', async () => {
    if (!await confirmAction({ title: '恢复备份？', message: '恢复将替换当前全部年度、日志、标签、收藏和贴纸数据。建议先导出一份备份。', confirmLabel: '恢复备份' })) return;
    const btn = $('#importDataButton');
    setButtonLoading(btn, true);
    try {
      const filePath = await api.importData();
      if (!filePath) return;
      state.tags = await api.listTags();
      state.currentDate = null;
      state.dirty = false;
      await loadYears();
      renderTagFilters();
      showView('home');
      $('#saveStatus').textContent = '备份恢复完成';
      showToast('备份已恢复完成', 'success');
    } catch (error) {
      showToast(`恢复失败：${error.message}`, 'error', 3800);
    } finally {
      setButtonLoading(btn, false);
    }
  });
  // 软件更新检测
  $('#checkUpdateBtn')?.addEventListener('click', () => {
    const button = $('#checkUpdateBtn');
    setButtonLoading(button, true);
    $('#updateStatusText').textContent = '正在连接服务器检测版本…';
    api.checkUpdate?.();
  });
  // 接收更新进度回调
  if (api) {
    api.onUpdateStatus?.((text) => {
      const statusDom = $('#updateStatusText');
      if (statusDom) statusDom.textContent = text;
      const button = $('#checkUpdateBtn');
      if (button && !/正在连接|发现新版本|正在下载/.test(text)) {
        setButtonLoading(button, false);
      }
    });
    api.onDownloadProgress?.((percent) => {
      const statusDom = $('#updateStatusText');
      if (statusDom) statusDom.textContent = `下载进度：${percent}%`;
    });
  }
  $('#yearForm').addEventListener('submit', async event => {
    event.preventDefault();
    const year = Number($('#yearInput').value);
    await api.ensureYears([year]);
    await api.saveYear({
      year,
      title: $('#yearTitleInput').value || String(year),
      subtitle: $('#yearSubtitleInput').value,
      cover_image: state.pendingYearCover,
      cover_title_image: state.pendingYearTitleImage
    });
    closeDialog($('#yearDialog')); await loadYears();
    if (state.currentYear === year && state.currentView === 'yearOverview') await openYearOverview(year);
    else if (state.currentYear === year && state.currentView === 'year') await openYear(year);
    showToast('年度封面已更新', 'success');
  });
  $('#tagForm').addEventListener('submit', async event => {
    event.preventDefault();
    const name = $('#tagNameInput').value.trim();
    if (!name) return;
    await api.createTag({ name, color: $('.color-choice.active').dataset.color });
    state.tags = await api.listTags();
    closeDialog($('#tagDialog')); renderTagFilters();
    if (state.currentView === 'yearOverview') renderOverviewTags();
    if (state.currentDate) renderNoteTags($$('#noteTags input:checked').map(input => Number(input.value)));
    showToast(`已创建标签「${name}」`, 'success');
  });
  $$('[data-close-dialog]').forEach(button => button.addEventListener('click', () => {
    closeDialog($(`#${button.dataset.closeDialog}`));
  }));
  // 非确认弹窗：统一处理 Esc 与背景点击的平滑关闭
  $$('dialog:not(#confirmDialog)').forEach(dialog => {
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
    dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(dialog); });
  });
  // ── 备忘录事件 ──
  $('#addMemoButton').addEventListener('click', () => openMemoDialog());
  $('#memoForm').addEventListener('submit', saveMemoFromDialog);
  $('#memoLongTermInput').addEventListener('change', syncLongTermOptions);
  $('#memoSearchForm').addEventListener('submit', event => event.preventDefault());
  $('#memoSearchInput').addEventListener('input', event => {
    state.memoQuery = event.target.value;
    renderMemos();
  });
  $('#clearMemoSearch').addEventListener('click', () => {
    $('#memoSearchInput').value = '';
    state.memoQuery = '';
    renderMemos();
    $('#memoSearchInput').focus();
  });
  $$('.memo-filter').forEach(button => button.addEventListener('click', () => {
    state.memoFilter = button.dataset.filter;
    renderMemos();
  }));
  // ── 自绘标题栏窗口控制 ──
  $('#minimizeButton').addEventListener('click', () => api.minimizeWindow?.());
  $('#maximizeButton').addEventListener('click', async () => {
    const maximized = await api.toggleMaximizeWindow?.();
    updateMaximizeIcon(maximized === true);
  });
  $('#closeButton').addEventListener('click', () => api.closeWindow?.());
  api.onWindowMaximized?.(value => updateMaximizeIcon(value === true));
  (async () => {
    const maximized = await api.isWindowMaximized?.();
    updateMaximizeIcon(maximized === true);
  })();
  window.addEventListener('beforeunload', async (e) => {
    if (state.dirty) {
      await saveCurrentNote();
      e.returnValue = '还有内容未保存，确定关闭吗？';
    }
  });
}

function updateSelectedSticker(key, value) {
  const sticker = state.stickers.find(item => item.id === state.selectedSticker);
  if (!sticker) return;
  sticker[key] = value;
  clampStickerToPaper(sticker);
  const element = $(`.placed-sticker[data-id="${sticker.id}"]`);
  if (!element) return;
  element.style.left = `${sticker.x}px`;
  element.style.top = `${sticker.y}px`;
  element.style.setProperty('--sticker-rot', `${sticker.rotation}deg`);
  element.style.setProperty('--sticker-scale', String(sticker.scale));
  element.style.opacity = sticker.opacity ?? 1;
  setDirty(true);
}

// ── 标题栏：最大化/还原视觉状态 ──────────────────────────────────────────
function updateMaximizeIcon(maximized) {
  const titlebar = $('#titlebar');
  const button = $('#maximizeButton');
  if (!titlebar || !button) return;
  titlebar.classList.toggle('is-maximized', maximized);
  button.title = maximized ? '还原' : '最大化';
  button.setAttribute('aria-label', maximized ? '还原' : '最大化');
  button.innerHTML = `<i data-lucide="${maximized ? 'copy' : 'square'}"></i>`;
  refreshIcons();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[char]);
}

init();
