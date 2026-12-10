// ==UserScript==
// @name         故事月台
// @namespace    agy-rp-story-platform-capsule
// @version      0.2.0
// @description  在网页端打开故事月台，管理剧情 CG、角色外貌与衣柜。
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  if (window.__STORY_PLATFORM_CAPSULE_LOADED__) return;
  window.__STORY_PLATFORM_CAPSULE_LOADED__ = true;

  const HOST_ID = 'story-platform-capsule-host';
  const PAGE_WIN = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
  const HAS_UNSAFE_WIN = typeof unsafeWindow !== 'undefined' && unsafeWindow !== window;
  const seenMsgEvents = new WeakSet();
  let lastDockActionTs = 0;

  const ACTION_TIMEOUT_MS = 18000;
  const DOCK_FALLBACK_DELAY_MS = 3000;

  const CREAM_THEMES = {
    sage: {
      mode: 'light',
      shellBg: '#FAF6EE', panel: '#F3EFE4', surface: '#F1ECE0', field: '#E9E3D3',
      highlight: '#E1DAC7', raised: '#FDFBF6', paper: '#EAE4D4',
      line: 'rgba(118, 141, 113, 0.14)', lineStrong: 'rgba(118, 141, 113, 0.28)',
      ink: '#232623', ink2: '#353835', ink3: '#788078', ink4: '#969E95',
      accent: '#768D71', onAccent: '#FFFFFF', knob: '#FDFBF6', danger: '#A64632',
    },
    night: {
      mode: 'dark',
      shellBg: '#16181C', panel: '#121418', surface: '#1B1E23', field: '#21252B',
      highlight: '#2A2F37', raised: '#323842', paper: '#1E2126',
      line: 'rgba(216, 224, 236, 0.08)', lineStrong: 'rgba(216, 224, 236, 0.22)',
      ink: '#ECF0F6', ink2: '#D8DEE8', ink3: '#8E97A6', ink4: '#667080',
      accent: '#88A3B0', onAccent: '#121519', knob: '#ECF0F6', danger: '#D97365',
    },
    utopia: {
      mode: 'light',
      shellBg: '#FAF9F6', panel: '#F3F5FB', surface: '#F1F4FA', field: '#E7EEF9',
      highlight: '#DCE6F6', raised: '#FFFFFF', paper: '#EBF1FA',
      line: 'rgba(127, 165, 219, 0.16)', lineStrong: 'rgba(127, 165, 219, 0.30)',
      ink: '#2A3142', ink2: '#3C4354', ink3: '#7F8AA1', ink4: '#9FA9BD',
      accent: '#7FA5DB', onAccent: '#FFFFFF', knob: '#FFFFFF', danger: '#B25B78',
    },
    paperbook: {
      mode: 'light',
      shellBg: '#EFE6D5', panel: '#E8DEC8', surface: '#E7DEC9', field: '#DFD4BC',
      highlight: '#D6C9AE', raised: '#F6EFE0', paper: '#E2D7C0',
      line: 'rgba(44, 48, 56, 0.12)', lineStrong: 'rgba(39, 82, 146, 0.26)',
      ink: '#16181A', ink2: '#26282B', ink3: '#686D75', ink4: '#8D929A',
      accent: '#275292', onAccent: '#FAF5EB', knob: '#FAF5EB', danger: '#9E4234',
    },
    parchment: {
      mode: 'light',
      shellBg: '#F5ECD7', panel: '#ECE2CA', surface: '#EDE4CE', field: '#E4D9BE',
      highlight: '#DBCEAF', raised: '#FAF5E8', paper: '#E6DBC2',
      line: 'rgba(168, 66, 50, 0.13)', lineStrong: 'rgba(168, 66, 50, 0.26)',
      ink: '#1D1F24', ink2: '#2E3035', ink3: '#70747D', ink4: '#969AA3',
      accent: '#A84232', onAccent: '#FDF9F2', knob: '#FDF9F2', danger: '#A84232',
    },
    tavern: {
      mode: 'dark',
      shellBg: '#17181C', panel: '#121317', surface: '#1D1E24', field: '#23252C',
      highlight: '#2C2F38', raised: '#353944', paper: '#212228',
      line: 'rgba(212, 168, 83, 0.10)', lineStrong: 'rgba(212, 168, 83, 0.24)',
      ink: '#F6F2E8', ink2: '#E6E2D8', ink3: '#9599A3', ink4: '#6C707A',
      accent: '#D4A853', onAccent: '#16171B', knob: '#F6F2E8', danger: '#D97365',
    },
    raccoon: {
      mode: 'light',
      shellBg: '#F7F5FA', panel: '#EFEBF5', surface: '#EFEBF5', field: '#E6E0F0',
      highlight: '#DCD4EA', raised: '#FFFFFF', paper: '#EBE5F3',
      line: 'rgba(133, 114, 173, 0.16)', lineStrong: 'rgba(133, 114, 173, 0.30)',
      ink: '#292533', ink2: '#3B3647', ink3: '#7C758E', ink4: '#9E97B0',
      accent: '#8572AD', onAccent: '#FFFFFF', knob: '#FFFFFF', danger: '#B85468',
    },
    grapefruit: {
      mode: 'light',
      shellBg: '#FFFDFB', panel: '#FFF5F1', surface: '#FDF3EF', field: '#FCE8E0',
      highlight: '#F8DBD0', raised: '#FFFFFF', paper: '#FDEEE8',
      line: 'rgba(234, 92, 54, 0.14)', lineStrong: 'rgba(234, 92, 54, 0.28)',
      ink: '#2D211E', ink2: '#43332F', ink3: '#8A736C', ink4: '#AC968F',
      accent: '#EA5C36', onAccent: '#FFFFFF', knob: '#FFFFFF', danger: '#C73E2A',
    },
    velvet: {
      mode: 'dark',
      shellBg: '#121015', panel: '#18141C', surface: '#1E1924', field: '#272130',
      highlight: '#322A3D', raised: '#3C324A', paper: '#231D2B',
      line: 'rgba(219, 102, 152, 0.14)', lineStrong: 'rgba(219, 102, 152, 0.28)',
      ink: '#F6EEF3', ink2: '#E4D8DF', ink3: '#9E8E98', ink4: '#766770',
      accent: '#DB6698', onAccent: '#181017', knob: '#F6EEF3', danger: '#E26B7A',
    },
  };

  const SKIN_STORAGE_KEY = 'story_platform_skin_pref_v1';
  const SKIN_ITEMS = [
    { id: 'auto', name: '跟随皮肤台', short: '自动' },
    { id: 'sage', name: '燕麦鼠尾草', short: '鼠尾草' },
    { id: 'paperbook', name: '纸书黄页', short: '纸书' },
    { id: 'utopia', name: '少女乌托邦', short: '乌托邦' },
    { id: 'parchment', name: '羊皮手记', short: '羊皮' },
    { id: 'night', name: '雾夜冷灰', short: '雾夜' },
    { id: 'tavern', name: '烛火酒馆', short: '烛火' },
    { id: 'raccoon', name: '小浣熊', short: '小浣熊' },
    { id: 'grapefruit', name: '西柚气泡', short: '西柚' },
    { id: 'velvet', name: '黑丝绒', short: '黑丝绒' },
  ];
  const SKIN_NAME_MAP = Object.fromEntries(SKIN_ITEMS.map((x) => [x.id, x.name]));

  function isSolidCssColor(val) {
    return typeof val === 'string' && val.trim().length > 0 && !/^rgba\(/i.test(val.trim()) && val.trim() !== 'transparent';
  }

  function deriveTokensFromCreamTheme(t, id = '') {
    const isDark = t?.mode === 'dark' || t?.isDark === true;
    const base = (id && CREAM_THEMES[id]) || (isDark ? CREAM_THEMES.night : CREAM_THEMES.sage);
    const shellBg = (isSolidCssColor(t.canvas) && t.canvas) || (isSolidCssColor(t.bgPage) && t.bgPage) || (isSolidCssColor(t.bg) && t.bg) || base.shellBg;
    const panel = (isSolidCssColor(t.sidebar) && t.sidebar) || (isSolidCssColor(t.bgSoft) && t.bgSoft) || (isSolidCssColor(t.panelBg) && t.panelBg) || base.panel || shellBg;
    const surface = (isSolidCssColor(t.surface) && t.surface) || (isSolidCssColor(t.preBg) && t.preBg) || (isSolidCssColor(t.sidebar) && t.sidebar) || base.surface;
    const field = (isSolidCssColor(t.oat) && t.oat) || (isSolidCssColor(t.bgOat) && t.bgOat) || (isSolidCssColor(t.preBg) && t.preBg) || base.field;
    const highlight = (isSolidCssColor(t.oatDeep) && t.oatDeep) || (isSolidCssColor(t.bgHoverDeep) && t.bgHoverDeep) || base.highlight || field;
    const raised = isDark
      ? ((isSolidCssColor(t.oatDeep) && t.oatDeep) || (isSolidCssColor(t.popover) && t.popover) || base.raised)
      : ((isSolidCssColor(t.popover) && t.popover) || (isSolidCssColor(t.bgCard) && t.bgCard) || base.raised || '#FFFFFF');
    return {
      mode: isDark ? 'dark' : 'light',
      shellBg, panel, surface, field, highlight, raised, paper: field,
      line: t.hairline || t.border || base.line,
      lineStrong: t.hairlineStrong || t.borderStrong || base.lineStrong,
      ink: t.strong || t.fgStrong || t.text || t.fgPrimary || base.ink,
      ink2: t.text || t.textSoft || t.fgPrimary || t.strong || base.ink2,
      ink3: t.textSub || t.muted || t.fgSecondary || base.ink3,
      ink4: t.textMuted || t.muted || t.fgMuted || base.ink4,
      accent: t.accent || base.accent,
      onAccent: t.accentText || t.accentFg || base.onAccent || (isDark ? '#121519' : '#FFFFFF'),
      knob: base.knob || (isDark ? '#ECF0F6' : '#FFFFFF'),
      danger: t.danger || base.danger,
    };
  }

  function readSavedSkin() {
    try {
      if (typeof GM_getValue === 'function') {
        const v = GM_getValue(SKIN_STORAGE_KEY, '');
        if (v && SKIN_NAME_MAP[v]) return v;
      }
    } catch { /* ignore */ }
    try {
      const v = localStorage.getItem(SKIN_STORAGE_KEY);
      if (v && SKIN_NAME_MAP[v]) return v;
    } catch { /* ignore */ }
    return 'auto';
  }

  function writeSavedSkin(id) {
    try { if (typeof GM_setValue === 'function') GM_setValue(SKIN_STORAGE_KEY, id); } catch { /* ignore */ }
    try { localStorage.setItem(SKIN_STORAGE_KEY, id); } catch { /* ignore */ }
  }

  const state = {
    bridgeWin: null,
    qrDockActive: false,
    qrDockWin: null,
    open: false,
    navOpen: false,
    skinMenuOpen: false,
    skinPref: readSavedSkin(),
    skinPrefLocked: readSavedSkin() !== 'auto',
    activeSkinId: 'sage',
    liveCreamThemeId: '',
    lastLiveCream: null,
    module: 'cg',
    cgTab: 'control',
    data: null,
    dnaFilter: 'all',
    selectedChar: '',
    selectedCharScope: 'card',
    dnaEditScope: 'card',
    creatingChar: false,
    wardrobeFilter: 'all',
    selectedWardrobeChar: '',
    outfitEditScope: 'card',
    probeState: null,
    openFolds: { cg: true, nsfwCg: false, waitCg: false },
    imgCache: new Map(),
    tokens: { ...CREAM_THEMES.sage },
  };

  let reqSeq = 0;
  const pendingActions = new Map();
  let hostEl = null;
  let shadowRoot = null;
  let fabBtn = null;
  let drawerBackdrop = null;
  let toastTimer = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const el = shadowRoot?.getElementById('spToast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function collectAllIframes(root, out = [], depth = 0) {
    if (!root || depth > 5) return out;
    let frames = [];
    try { frames = Array.from(root.querySelectorAll('iframe')); } catch { /* ignore */ }
    for (const f of frames) out.push(f);
    let allEls = [];
    try { allEls = Array.from(root.querySelectorAll('*')); } catch { /* ignore */ }
    for (const el of allEls) {
      if (el.shadowRoot) collectAllIframes(el.shadowRoot, out, depth + 1);
    }
    return out;
  }

  function postToChildFrames(msg, rootDoc = document, depth = 0) {
    if (depth > 4 || !rootDoc) return;
    const frames = collectAllIframes(rootDoc, [], 0);
    for (const f of frames) {
      try {
        const cw = f.contentWindow;
        if (cw && cw !== window && cw !== PAGE_WIN) {
          cw.postMessage(msg, '*');
          try { if (cw.document) postToChildFrames(msg, cw.document, depth + 1); } catch { /* cross-origin */ }
        }
      } catch { /* ignore */ }
    }
  }

  function registerWithQrDock() {
    const pendingOutfits = Array.isArray(state.data?.candidates)
      ? state.data.candidates.filter((c) => c.status === 'pending').length
      : 0;
    const payload = {
      type: 'agy-qr-dock-register',
      id: 'story-platform',
      label: '月台',
      title: '故事月台',
      order: 35,
      online: Boolean(state.bridgeWin),
      badge: pendingOutfits,
      icon: '',
    };
    try { PAGE_WIN.postMessage(payload, '*'); } catch { /* ignore */ }
    if (HAS_UNSAFE_WIN) {
      try { window.postMessage(payload, '*'); } catch { /* ignore */ }
    }
    try {
      if (state.qrDockWin && state.qrDockWin !== window && state.qrDockWin !== PAGE_WIN) {
        state.qrDockWin.postMessage(payload, '*');
      }
    } catch { /* ignore */ }
  }

  function queryQrDockStatus() {
    postToChildFrames({ type: 'agy-qr-dock-query' });
  }

  function pingBridge() {
    const msg = { type: 'story-platform-host-ready', version: '1.0.0' };
    if (state.bridgeWin) {
      try { state.bridgeWin.postMessage(msg, '*'); } catch { state.bridgeWin = null; }
    }
    postToChildFrames(msg);
  }

  function sendBridgeAction(action, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!state.bridgeWin) {
        pingBridge();
        return reject(new Error('请先在侧栏打开一次「故事月台」建立免端口连接'));
      }
      const requestId = `sp_${Date.now()}_${++reqSeq}`;
      const timer = setTimeout(() => {
        pendingActions.delete(requestId);
        reject(new Error('操作超时，请重试'));
      }, ACTION_TIMEOUT_MS);
      pendingActions.set(requestId, { resolve, reject, timer });
      try {
        state.bridgeWin.postMessage({ type: 'story-platform-action', requestId, action, payload }, '*');
      } catch (err) {
        clearTimeout(timer);
        pendingActions.delete(requestId);
        state.bridgeWin = null;
        reject(err);
      }
    });
  }

  function applyThemeVars() {
    const host = shadowRoot?.host;
    if (!host) return;
    const tk = state.tokens;
    const map = {
      '--igs-settings-shell-bg': tk.shellBg,
      '--igs-settings-panel': tk.panel,
      '--igs-settings-surface': tk.surface,
      '--igs-settings-field': tk.field,
      '--igs-settings-highlight': tk.highlight,
      '--igs-settings-raised': tk.raised,
      '--igs-settings-paper': tk.paper,
      '--igs-settings-line': tk.line,
      '--igs-settings-line-strong': tk.lineStrong,
      '--igs-settings-ink': tk.ink,
      '--igs-settings-ink-2': tk.ink2,
      '--igs-settings-ink-3': tk.ink3,
      '--igs-settings-ink-4': tk.ink4,
      '--igs-settings-accent': tk.accent,
      '--igs-settings-on-accent': tk.onAccent,
      '--igs-settings-knob': tk.knob,
      '--igs-settings-danger': tk.danger,
    };
    for (const [k, v] of Object.entries(map)) if (v) host.style.setProperty(k, v);
  }

  function requestCreamTheme() {
    const req = { type: 'agy-cream-theme-request', app: 'story-platform-capsule', origin: location.origin };
    try { window.postMessage(req, '*'); } catch { /* ignore */ }
    postToChildFrames(req);
  }

  function renderSkinControl() {
    if (!shadowRoot) return;
    const btnDot = shadowRoot.getElementById('spSkinDot');
    const menu = shadowRoot.getElementById('spSkinMenu');
    const pref = state.skinPref || 'auto';
    const liveId = state.liveCreamThemeId || state.data?.activeCreamTheme || 'sage';
    const liveAccent = state.liveThemeMeta?.accent || CREAM_THEMES[liveId]?.accent || CREAM_THEMES.sage.accent;
    const liveShort = state.liveThemeMeta?.name
      ? String(state.liveThemeMeta.name).slice(0, 4)
      : (SKIN_ITEMS.find((x) => x.id === liveId) || SKIN_ITEMS[1]).short;
    const shownAccent = pref !== 'auto' && CREAM_THEMES[pref] ? CREAM_THEMES[pref].accent : liveAccent;
    if (btnDot) btnDot.style.background = shownAccent;
    if (!menu) return;
    menu.innerHTML = SKIN_ITEMS.map((item) => {
      const active = item.id === pref;
      const sw = item.id === 'auto' ? liveAccent : CREAM_THEMES[item.id].accent;
      const sub = item.id === 'auto'
        ? `${liveShort}${active ? ' ✓' : ''}`
        : (active ? '✓' : '');
      return `
        <button type="button" class="igs-skin-option ${active ? 'is-active' : ''}" data-pick-skin="${esc(item.id)}">
          <span class="igs-skin-swatch" style="background:${esc(sw)}"></span>
          <span>${esc(item.name)}</span>
          ${sub ? `<span class="igs-skin-option-sub">${esc(sub)}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  function applyCreamTokensDirectly(msg) {
    const id = msg.themeId || msg.theme?.id || msg.prefs?.theme || '';
    const t = msg.theme || msg.palette;
    if (t && typeof t === 'object') {
      const derived = deriveTokensFromCreamTheme(t, id);
      state.liveCreamThemeId = id || state.liveCreamThemeId;
      state.liveThemeMeta = { id: id || 'live', name: t.name || SKIN_NAME_MAP[id] || id || '皮肤台', accent: t.dot || derived.accent };
      state.activeSkinId = id || 'live';
      state.tokens = derived;
      applyThemeVars();
      return;
    }
    if (id && CREAM_THEMES[id]) {
      state.liveCreamThemeId = id;
      state.liveThemeMeta = { id, name: SKIN_NAME_MAP[id] || id, accent: CREAM_THEMES[id].accent };
      state.activeSkinId = id;
      state.tokens = { ...CREAM_THEMES[id] };
      applyThemeVars();
    }
  }

  function applyEffectiveSkin() {
    const pref = state.skinPref || 'auto';
    if (pref !== 'auto' && CREAM_THEMES[pref]) {
      state.activeSkinId = pref;
      state.tokens = { ...CREAM_THEMES[pref] };
      applyThemeVars();
    } else if (state.lastLiveCream) {
      applyCreamTokensDirectly(state.lastLiveCream);
    } else {
      const fallback = state.data?.activeCreamTheme || state.liveCreamThemeId || 'sage';
      const id = CREAM_THEMES[fallback] ? fallback : 'sage';
      state.activeSkinId = id;
      state.tokens = { ...CREAM_THEMES[id] };
      applyThemeVars();
    }
    renderSkinControl();
  }

  function syncCreamMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    state.lastLiveCream = msg;
    const id = msg.themeId || msg.theme?.id || msg.prefs?.theme || '';
    const t = msg.theme || msg.palette;
    if (id) state.liveCreamThemeId = id;
    if (t && typeof t === 'object') {
      state.liveThemeMeta = { id: id || 'live', name: t.name || SKIN_NAME_MAP[id] || id || '皮肤台', accent: t.dot || t.accent || CREAM_THEMES[id]?.accent || CREAM_THEMES.sage.accent };
    } else if (id && CREAM_THEMES[id]) {
      state.liveThemeMeta = { id, name: SKIN_NAME_MAP[id] || id, accent: CREAM_THEMES[id].accent };
    }
    if ((state.skinPref || 'auto') === 'auto') applyEffectiveSkin();
    else renderSkinControl();
  }

  async function setSkinPref(skinId, { persist = true } = {}) {
    const next = SKIN_NAME_MAP[skinId] ? skinId : 'auto';
    state.skinPref = next;
    state.skinPrefLocked = true;
    writeSavedSkin(next);
    applyEffectiveSkin();
    if (persist && state.bridgeWin) {
      try {
        await sendBridgeAction('setUiPrefs', { skin: next });
        state.bridgeWin.postMessage({ type: 'story-platform-skin-change', skin: next }, '*');
      } catch { /* ignore */ }
    }
  }

  function setNavOpen(open) {
    state.navOpen = Boolean(open);
    shadowRoot?.getElementById('spSheet')?.setAttribute('data-igs-nav', state.navOpen ? 'open' : 'closed');
  }

  function applyHostStyles() {
    if (!hostEl) return;
    hostEl.style.cssText = [
      'position:fixed !important',
      'top:0 !important',
      'left:0 !important',
      'width:100vw !important',
      'height:100vh !important',
      'pointer-events:none !important',
      'z-index:2147483647 !important',
      'background:transparent !important',
      'border:none !important',
      'margin:0 !important',
      'padding:0 !important',
      'display:block !important',
      'visibility:visible !important',
      'opacity:1 !important',
    ].join(';');
  }

  function ensureHostMounted() {
    if (!document.body) return false;
    if (!hostEl || !shadowRoot) {
      mountUi();
      return Boolean(hostEl);
    }
    if (hostEl.parentElement !== document.body || document.body.lastElementChild !== hostEl) {
      document.body.appendChild(hostEl);
    }
    applyHostStyles();
    applyThemeVars();
    return true;
  }

  function toggleOpen(force) {
    ensureHostMounted();
    const nextOpen = typeof force === 'boolean' ? force : !state.open;
    if (!nextOpen && typeof state._flushAutoSave === 'function') state._flushAutoSave();
    state.open = nextOpen;
    if (drawerBackdrop) {
      drawerBackdrop.classList.toggle('open', state.open);
    }
    if (state.open) {
      requestCreamTheme();
      pingBridge();
      if (state.bridgeWin && !state.data) {
        sendBridgeAction('getState', {}).then((d) => { state.data = d; renderDrawer(); }).catch(() => renderDrawer());
      } else {
        renderDrawer();
      }
    }
  }

  function igsSwitchHtml(id, checked, label, note = '') {
    return `<label class="igs-switch"><input id="${esc(id)}" type="checkbox" ${checked ? 'checked' : ''}/><i></i><span>${esc(label)}</span>${note ? `<span class="igs-switch-note">${esc(note)}</span>` : ''}</label>`;
  }

  function artistOptionsHtml(artists, selectedName, selectedId, emptyLabel = '使用全局画师') {
    let html = `<option value="">${esc(emptyLabel)}</option>`;
    for (const a of artists || []) {
      const sel = (selectedId !== null && selectedId !== undefined && Number(selectedId) === Number(a.id))
        || (selectedName && selectedName === a.name) ? ' selected' : '';
      html += `<option value="${esc(a.id)}::${esc(a.name)}"${sel}>${esc(a.name)}</option>`;
    }
    return html;
  }

  function modelOptionsHtml(models, selected) {
    let html = `<option value="">跟随默认模型</option>`;
    for (const m of models || []) {
      html += `<option value="${esc(m)}"${selected === m ? ' selected' : ''}>${esc(m)}</option>`;
    }
    return html;
  }

  function sizeOptionsHtml(sizes, selected) {
    const all = Array.from(new Set([...(sizes || []), ...(selected ? [selected] : [])]));
    return all.map((s) => `<option value="${esc(s)}"${selected === s ? ' selected' : ''}>${esc(s)}</option>`).join('');
  }

  function renderDrawerBody() {
    const d = state.data;
    if (!d) {
      return `
        <div class="igs-source-filter" style="text-align:center;padding:24px 16px;">
          <div class="igs-source-filter-title">${state.bridgeWin ? '正在同步故事月台数据…' : '等待连接故事月台'}</div>
          <div class="igs-source-filter-note">请确认已启用「故事月台」插件并在侧栏打开一次建立连接。</div>
          <div><button class="igs-settings-action is-active" data-retry="1" type="button">重新连接</button></div>
        </div>
      `;
    }
    if (state.module === 'tts') {
      return `
        <div class="igs-source-filter">
          <div class="igs-source-filter-title">语音朗读（TTS）</div>
          <div class="igs-source-filter-note">即将推出</div>
        </div>
      `;
    }

    const cfg = d.config || d.globalConfig || {};
    if (state.cgTab === 'control') {
      const ov = cfg.overrides || { cg: {}, nsfwCg: {}, waitCg: {} };
      const kinds = [['cg', '日常剧情 CG'], ['nsfwCg', '亲密剧情 CG'], ['waitCg', '过场等待 CG']];
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">剧情 CG</div>
            </div>
            ${igsSwitchHtml('mEnabled', cfg.enabled, '开启自动剧情 CG', d.nai?.installed ? '引擎已就绪' : '')}
            <div class="igs-stats-hero-actions">
              <button class="igs-settings-action is-active" data-quick="drawFloor" type="button">为本楼补画 CG</button>
              <button class="igs-settings-action" data-quick="drawWait" type="button">画一张过场图</button>
            </div>
          </div>

          <div class="igs-source-filter">
            <div class="igs-source-filter-title">触发频率与张数</div>
            <div class="igs-source-filter-grid is-wide">
              ${igsSwitchHtml('mInterlude', cfg.interludeEnabled, '日常过场出图')}
              ${igsSwitchHtml('mNsfw', cfg.nsfwEnabled, '亲密剧情出图')}
            </div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>日常概率（%）</span><input id="mProb" type="number" min="0" max="100" value="${Number(cfg.interludeProbability ?? 100)}"/></label>
              <label class="igs-settings-field"><span>日常每楼张数</span><input id="mMax" type="number" min="1" max="16" value="${Number(cfg.interludeMaxCount ?? 1)}"/></label>
              <label class="igs-settings-field"><span>亲密每楼张数</span><input id="mNsfwCount" type="number" min="1" max="16" value="${Number(cfg.nsfwCount ?? 1)}"/></label>
              <label class="igs-settings-field"><span>最少字数门槛</span><input id="mMinChars" type="number" min="0" max="2000" value="${Number(cfg.minBodyChars ?? 50)}"/></label>
            </div>
          </div>

          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">画师与模型</div>
              <button class="igs-review-link is-primary" data-jump-tab="connect" type="button">连接与参数设置</button>
            </div>
            <label class="igs-settings-field"><span>全局画师串</span><select id="mGlobalArtist">${artistOptionsHtml(d.nai?.artists, '', d.nai?.defaultArtistId, '不使用画师串')}</select></label>
            ${igsSwitchHtml('mPart', cfg.partitionEnabled, '分区画师串与模型')}
            ${kinds.map(([k, title]) => {
              const row = ov[k] || {};
              return `
                <details class="igs-settings-advanced" data-fold="${k}" ${state.openFolds[k] ? 'open' : ''}>
                  <summary>${esc(title)}<span class="igs-switch-note">${esc(row.artistName || '跟随全局')}</span></summary>
                  <div class="igs-adv-body">
                    <label class="igs-settings-field"><span>画师串</span><select data-ov-artist="${k}">${artistOptionsHtml(d.nai?.artists, row.artistName, row.artistId, '使用全局画师')}</select></label>
                    <div class="igs-source-filter-grid is-wide">
                      <label class="igs-settings-field"><span>模型</span><select data-ov-model="${k}">${modelOptionsHtml(d.models, row.model)}</select></label>
                      <label class="igs-settings-field"><span>尺寸</span><select data-ov-size="${k}">${sizeOptionsHtml(d.sizes, row.size || '1216x832')}</select></label>
                    </div>
                  </div>
                </details>`;
            }).join('')}
          </div>

          <div class="igs-source-filter">
            <div class="igs-source-filter-title">构图方案、等待图与重绘</div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>构图方案</span><select id="mScheme"><option value="standard" ${cfg.scheme === 'standard' ? 'selected' : ''}>标准方案</option><option value="lively" ${cfg.scheme === 'lively' ? 'selected' : ''}>灵动方案</option></select></label>
              <label class="igs-settings-field"><span>灵动偏向</span><select id="mSubj"><option value="character" ${cfg.cgSubject === 'character' ? 'selected' : ''}>偏向角色</option><option value="user" ${cfg.cgSubject === 'user' ? 'selected' : ''}>偏向主角</option></select></label>
              <label class="igs-settings-field"><span>重绘模型</span><select id="mConsModel">${(d.consistencyModels || []).map((m) => `<option value="${esc(m.id)}" ${cfg.consistencyModel === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
              <label class="igs-settings-field"><span>重绘强度</span><input id="mConsStr" type="number" step="0.05" min="0.1" max="1" value="${Number(cfg.consistencyStrength ?? 0.6)}"/></label>
            </div>
            <div class="igs-source-filter-grid is-wide">
              ${igsSwitchHtml('mWaitOn', cfg.waitCg?.enabled, '开启过场等待图')}
              <label class="igs-settings-field"><select id="mWaitWv">${(d.worldviews || []).map((w) => `<option value="${esc(w.id)}" ${cfg.waitCg?.worldview === w.id ? 'selected' : ''}>${esc(w.label)}</option>`).join('')}</select></label>
            </div>
            ${igsSwitchHtml('mAutoAdopt', cfg.autoAdoptNewOutfits, '剧情新衣服自动收入固定衣柜')}
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'connect') {
      const nai = d.nai || {};
      const keys = Array.isArray(nai.keys) ? nai.keys : [];
      const samplers = Array.isArray(d.samplers) && d.samplers.length
        ? d.samplers
        : (Array.isArray(nai.samplers) ? nai.samplers : ['k_euler_ancestral', 'k_euler', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m_sde', 'k_dpmpp_2m', 'k_dpmpp_sde']);
      const probe = state.probeState;
      const keySummary = keys.length
        ? `Key 池 ${keys.filter((k) => k.enabled !== false).length}/${keys.length} 可用`
        : (nai.hasToken ? `单 Key（${nai.tokenMask || '已配置'}）` : '尚未配置 Key');
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">NovelAI 接口与连通</div>
              <span class="igs-source-filter-note">${esc(keySummary)}</span>
            </div>
            <label class="igs-settings-field">
              <span class="igs-field-head-row">
                <span>接口地址</span>
                <button id="mFillOfficialUrl" class="igs-review-link is-primary" type="button">填入官方地址</button>
              </span>
              <input id="mNaiBaseUrl" value="${esc(nai.baseUrl || 'https://image.novelai.net')}" placeholder="https://image.novelai.net"/>
            </label>
            <div class="igs-source-filter-grid is-wide">
              <label class="igs-settings-field"><span>网络代理</span><input id="mNaiProxy" value="${esc(nai.proxy || '')}" placeholder="留空直连"/></label>
              <label class="igs-settings-field"><span>响应解码</span><select id="mNaiDecode">${[['auto', '自动识别'], ['json', 'JSON'], ['zip', 'ZIP']].map(([v, label]) => `<option value="${v}" ${(nai.decode || 'auto') === v ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            </div>
            <div class="igs-settings-row">
              <span></span>
              <button id="mProbeNai" class="igs-settings-action is-active" type="button">${probe?.loading ? '探测中…' : '测连通与查额度'}</button>
            </div>
            ${probe && !probe.loading ? `
              <div class="igs-settings-result ${probe.ok ? '' : 'is-error'}">
                <div class="igs-settings-result-main">${esc(probe.summary || (probe.ok ? '连接正常' : '连接失败'))}</div>
                ${probe.detail ? `<div>${esc(probe.detail)}</div>` : ''}
              </div>` : ''}
          </div>

          <div class="igs-source-filter">
            <div class="igs-source-filter-title">默认生图参数</div>
            <div class="igs-source-filter-grid is-wide">
              <label class="igs-settings-field"><span>默认模型</span><select id="mNaiDefModel">${(d.models || []).map((m) => `<option value="${esc(m)}" ${nai.defaultModel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
              <label class="igs-settings-field"><span>默认采样器</span><select id="mNaiDefSampler">${samplers.map((s) => `<option value="${esc(s)}" ${(nai.defaultSampler || 'k_euler_ancestral') === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            </div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>默认步数</span><input id="mNaiDefSteps" type="number" min="1" max="50" value="${Number(nai.defaultSteps ?? 28)}"/></label>
              <label class="igs-settings-field"><span>引导强度</span><input id="mNaiDefScale" type="number" step="0.5" min="1" max="20" value="${Number(nai.defaultScale ?? 5)}"/></label>
            </div>
            ${igsSwitchHtml('mNaiQuality', nai.qualityToggle !== false, '自动附加官方质量词')}
          </div>

          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">API Key</div>
              ${nai.hasToken && !keys.length ? `<span class="igs-source-filter-note">${esc(nai.tokenMask)}</span>` : ''}
            </div>
            ${keys.length ? `
              <div class="igs-edit-card">
                ${keys.map((k) => `
                  <div class="igs-edit-row">
                    <div class="igs-edit-main">
                      <b>${esc(k.label || '未命名')}<span class="igs-scope-tag">${k.enabled === false ? '已停用' : '启用中'}</span></b>
                      <span>${esc(k.mask || '')}</span>
                    </div>
                    <div class="igs-edit-ops">
                      <button class="igs-settings-action" data-key-toggle="${esc(k.id)}" data-key-enabled="${k.enabled === false ? '1' : '0'}" type="button">${k.enabled === false ? '启用' : '停用'}</button>
                      <button class="igs-settings-action is-danger" data-key-del="${esc(k.id)}" type="button">删除</button>
                    </div>
                  </div>`).join('')}
              </div>` : (!nai.hasToken ? '<div class="igs-source-filter-note">尚未添加 Key</div>' : '')}
            <div class="igs-source-filter-grid is-wide">
              <label class="igs-settings-field"><span>备注</span><input id="mNewKeyLabel" placeholder="主力账号"/></label>
              <label class="igs-settings-field"><span>API Token</span><input id="mNewKeyToken" type="password" autocomplete="off" placeholder="pst-..."/></label>
            </div>
            <div class="igs-settings-row">
              <span></span>
              <button id="mAddKey" class="igs-settings-action is-active" type="button">添加 Key</button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'dna') {
      const filter = state.dnaFilter || 'all';
      const globalDna = d.globalAssets?.characterDna || {};
      const cardDna = d.cardAssets?.characterDna || {};
      const entries = [];
      if (filter === 'card') {
        for (const key of Object.keys(cardDna)) {
          entries.push({ key, scope: 'card', both: Boolean(globalDna[key]), entry: cardDna[key], aliases: d.cardAssets?.characterAliases?.[key] || [], isUser: d.cardAssets?.userCharacter === key || d.assets?.userCharacter === key });
        }
      } else if (filter === 'global') {
        for (const key of Object.keys(globalDna)) {
          entries.push({ key, scope: 'global', both: Boolean(cardDna[key]), entry: globalDna[key], aliases: d.globalAssets?.characterAliases?.[key] || [], isUser: d.globalAssets?.userCharacter === key });
        }
      } else {
        for (const key of Array.from(new Set([...Object.keys(cardDna), ...Object.keys(globalDna)]))) {
          const inCard = Boolean(cardDna[key]);
          const scope = inCard ? 'card' : 'global';
          const src = inCard ? d.cardAssets : d.globalAssets;
          entries.push({ key, scope, both: inCard && Boolean(globalDna[key]), entry: src?.characterDna?.[key] || {}, aliases: src?.characterAliases?.[key] || [], isUser: d.assets?.userCharacter === key });
        }
      }
      const matched = entries.find((x) => x.key === state.selectedChar && (filter === 'all' || x.scope === state.selectedCharScope));
      if (!state.creatingChar && (!state.selectedChar || !matched)) {
        if (entries.length) {
          state.selectedChar = entries[0].key;
          state.selectedCharScope = entries[0].scope;
          state.dnaEditScope = entries[0].scope;
        } else {
          state.selectedChar = '';
        }
      }
      const activeItem = entries.find((x) => x.key === state.selectedChar && x.scope === state.selectedCharScope) || entries.find((x) => x.key === state.selectedChar) || null;
      const curKey = activeItem ? activeItem.key : '';
      const curScope = activeItem ? activeItem.scope : (state.dnaEditScope || (filter === 'global' ? 'global' : 'card'));
      const cur = activeItem?.entry || {};
      const views = cur.views || {};
      const saveScope = state.dnaEditScope || curScope;
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">角色外貌</div>
              <div class="igs-text-links">
                <button id="mNewChar" class="igs-review-link is-primary" type="button">新建</button>
                <span>·</span>
                <button id="mImportIgs" class="igs-review-link" type="button">导入</button>
              </div>
            </div>
            <div class="igs-segmented">
              <button class="igs-segmented-btn ${filter === 'all' ? 'is-active' : ''}" data-dna-filter="all" type="button">全部</button>
              <button class="igs-segmented-btn ${filter === 'card' ? 'is-active' : ''}" data-dna-filter="card" type="button">本卡</button>
              <button class="igs-segmented-btn ${filter === 'global' ? 'is-active' : ''}" data-dna-filter="global" type="button">全局</button>
            </div>
            <div class="igs-trait-row">
              ${entries.map((item) => {
                const isActive = item.key === curKey && item.scope === curScope;
                const tag = item.both && filter === 'all' ? '本卡覆盖' : (item.scope === 'global' ? '全局' : '本卡');
                return `<button class="igs-trait-chip ${isActive ? 'is-active' : ''}" data-pick-char="${esc(item.key)}" data-pick-char-scope="${esc(item.scope)}" type="button">${esc(item.key)}${item.isUser ? ' · 主角' : ''}<span class="igs-scope-tag">${tag}</span></button>`;
              }).join('') || '<span class="igs-source-filter-note">暂无角色</span>'}
            </div>
          </div>
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">${curKey ? `${esc(curKey)}<span class="igs-scope-tag">${curScope === 'global' ? '全局' : '本卡'}</span>` : '新增角色'}</div>
              ${curKey ? `
                <div class="igs-text-links">
                  <button id="mMoveCharScope" class="igs-review-link is-primary" data-from-scope="${esc(curScope)}" data-to-scope="${curScope === 'global' ? 'card' : 'global'}" type="button">${curScope === 'global' ? '移入本卡' : '设为全局'}</button>
                  <span>·</span>
                  <button id="mDelChar" class="igs-review-link" style="color:var(--igs-settings-danger);" data-del-scope="${esc(curScope)}" type="button">删除</button>
                </div>` : `
                <div class="igs-segmented">
                  <button class="igs-segmented-btn ${saveScope === 'card' ? 'is-active' : ''}" data-dna-save-scope="card" type="button">本卡</button>
                  <button class="igs-segmented-btn ${saveScope === 'global' ? 'is-active' : ''}" data-dna-save-scope="global" type="button">全局</button>
                </div>`}
            </div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>角色名</span><input id="mDnaName" value="${esc(curKey)}" placeholder="如：林见微"/></label>
              <label class="igs-settings-field"><span>别名</span><input id="mDnaAlias" value="${esc((activeItem?.aliases || []).join(', '))}"/></label>
            </div>
            <div class="igs-source-filter-grid is-wide">
              <label class="igs-settings-field"><span>稳定性格</span><input id="mDnaPers" value="${esc(cur.personality || '')}"/></label>
              ${igsSwitchHtml('mDnaUser', Boolean(activeItem?.isUser), '设为主角')}
            </div>
            ${[['full_body', '全身外貌'], ['half_body', '半身外貌'], ['portrait', '头像外貌']].map(([v, lbl]) => `
              <div class="igs-settings-field">
                <span>${lbl}</span>
                <textarea data-dna-subj="${v}" rows="2">${esc(views[v]?.subject || '')}</textarea>
                <input data-dna-neg="${v}" value="${esc(views[v]?.negative || '')}" placeholder="排除项"/>
              </div>
            `).join('')}
            ${state.creatingChar ? `
              <div class="igs-settings-row">
                <span></span>
                <button id="mSaveDna" class="igs-settings-action is-active" type="button">添加角色</button>
              </div>` : ''}
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'wardrobe') {
      const filter = state.wardrobeFilter || 'all';
      const pending = (d.candidates || []).filter((c) => c.status === 'pending');
      const charKeys = Array.from(new Set([
        ...Object.keys(d.cardAssets?.characterDna || {}),
        ...Object.keys(d.globalAssets?.characterDna || {}),
        ...Object.keys(d.cardAssets?.characterOutfits || {}),
        ...Object.keys(d.globalAssets?.characterOutfits || {}),
      ]));
      if (!state.selectedWardrobeChar && charKeys.length) state.selectedWardrobeChar = charKeys[0];
      const curChar = state.selectedWardrobeChar;
      const cardMap = (curChar && d.cardAssets?.characterOutfits?.[curChar]) || {};
      const globalMap = (curChar && d.globalAssets?.characterOutfits?.[curChar]) || {};
      const outfits = [];
      if (filter === 'card') {
        for (const o of Object.values(cardMap)) outfits.push({ ...o, _scope: 'card' });
      } else if (filter === 'global') {
        for (const o of Object.values(globalMap)) outfits.push({ ...o, _scope: 'global' });
      } else {
        for (const name of Array.from(new Set([...Object.keys(cardMap), ...Object.keys(globalMap)]))) {
          if (cardMap[name]) outfits.push({ ...cardMap[name], _scope: 'card' });
          else if (globalMap[name]) outfits.push({ ...globalMap[name], _scope: 'global' });
        }
      }
      const saveScope = state.outfitEditScope || (filter === 'global' ? 'global' : 'card');
      return `
        <div class="igs-settings-grid">
          ${pending.length ? `
            <div class="igs-source-filter">
              <div class="igs-source-filter-title">待确认服装词（${pending.length}）</div>
              <div class="igs-edit-card">
                ${pending.map((c) => `
                  <div class="igs-edit-row">
                    <div class="igs-edit-main"><b>${esc(c.characterKey)} · ${esc(c.name)}</b><span>${esc(c.description)}</span></div>
                    <div class="igs-edit-ops">
                      <button class="igs-settings-action is-active" data-cand-adopt="${esc(c.id)}" type="button">收入</button>
                      <button class="igs-settings-action" data-cand-discard="${esc(c.id)}" type="button">忽略</button>
                    </div>
                  </div>`).join('')}
              </div>
            </div>` : ''}
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">衣柜提示词</div>
              <div class="igs-segmented">
                <button class="igs-segmented-btn ${filter === 'all' ? 'is-active' : ''}" data-wardrobe-filter="all" type="button">全部</button>
                <button class="igs-segmented-btn ${filter === 'card' ? 'is-active' : ''}" data-wardrobe-filter="card" type="button">本卡</button>
                <button class="igs-segmented-btn ${filter === 'global' ? 'is-active' : ''}" data-wardrobe-filter="global" type="button">全局</button>
              </div>
            </div>
            <div class="igs-trait-row">${charKeys.map((k) => `<button class="igs-trait-chip ${k === curChar ? 'is-active' : ''}" data-pick-w="${esc(k)}" type="button">${esc(k)}</button>`).join('')}</div>
            ${outfits.length ? `
              <div class="igs-edit-card">
                ${outfits.map((o) => `
                  <div class="igs-edit-row">
                    <div class="igs-edit-main"><b>${esc(o.name)}${o.isDefault ? '（默认）' : ''}<span class="igs-scope-tag">${o._scope === 'global' ? '全局' : '本卡'}</span></b><span>${esc(o.description || '')}</span></div>
                    <div class="igs-edit-ops">
                      <button class="igs-settings-action" data-move-o="${esc(o.name)}" data-from-scope="${esc(o._scope)}" data-to-scope="${o._scope === 'global' ? 'card' : 'global'}" type="button">${o._scope === 'global' ? '移入本卡' : '设为全局'}</button>
                      <button class="igs-settings-action" data-edit-o="${esc(o.name)}" data-edit-scope="${esc(o._scope)}" type="button">编辑</button>
                      <button class="igs-settings-action is-danger" data-del-o="${esc(o.name)}" data-del-scope="${esc(o._scope)}" type="button">删除</button>
                    </div>
                  </div>`).join('')}
              </div>` : '<div class="igs-source-filter-note">暂无衣装</div>'}
          </div>
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">新增 / 修改衣装</div>
              <div class="igs-segmented">
                <button class="igs-segmented-btn ${saveScope === 'card' ? 'is-active' : ''}" data-outfit-save-scope="card" type="button">本卡</button>
                <button class="igs-segmented-btn ${saveScope === 'global' ? 'is-active' : ''}" data-outfit-save-scope="global" type="button">全局</button>
              </div>
            </div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>所属角色</span><input id="mOwChar" value="${esc(curChar)}"/></label>
              <label class="igs-settings-field"><span>衣装名</span><input id="mOwName"/></label>
            </div>
            <label class="igs-settings-field"><span>完整衣装</span><textarea id="mOwDesc" rows="2"></textarea></label>
            <label class="igs-settings-field"><span>半身衣装</span><textarea id="mOwHalf" rows="2"></textarea></label>
            ${igsSwitchHtml('mOwDef', false, '设为默认穿着')}
            <div class="igs-settings-row">
              <span></span>
              <button id="mSaveOutfit" class="igs-settings-action is-active" type="button">保存衣装</button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'gallery') {
      const list = d.gallery || [];
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-title">CG 库</div>
            ${list.length ? `
              <div class="igs-image-cg-grid">
                ${list.map((g) => `
                  <div class="igs-image-cg-tile">
                    <img data-g-thumb="${esc(g.id)}" alt="${esc(g.analysis || 'CG')}"/>
                    <div class="igs-image-cg-title">${esc(g.analysis || '剧情画面')}</div>
                    <div class="igs-image-cg-ops">
                      <button data-g-reroll="${esc(g.id)}" type="button">重画</button>
                      <button class="is-danger" data-g-del="${esc(g.id)}" type="button">删除</button>
                    </div>
                  </div>`).join('')}
              </div>` : '<div class="igs-source-filter-note">暂无 CG</div>'}
          </div>
        </div>
      `;
    }

    const logs = d.logs || [];
    return `
      <div class="igs-settings-grid">
        <div class="igs-source-filter">
          <div class="igs-source-filter-title">提示词补充</div>
          <label class="igs-settings-field"><span>亲密温和附加词</span><textarea id="mNsfwExtra" rows="2">${esc(cfg.nsfwExtra || '')}</textarea></label>
          <label class="igs-settings-field"><span>写词补充要求</span><textarea id="mAppendix" rows="2">${esc(cfg.customSystemAppendix || '')}</textarea></label>
        </div>
        <div class="igs-source-filter">
          <div class="igs-source-filter-title">生图日志</div>
          ${logs.length ? `<div class="igs-image-log-list">${logs.slice(0, 20).map((l) => `<div class="igs-image-log-item"><div>${esc(l.message)}</div><div class="igs-image-log-time">${esc(String(l.time || '').replace('T', ' ').slice(0, 19))}</div></div>`).join('')}</div>` : '<div class="igs-source-filter-note">暂无日志</div>'}
        </div>
      </div>
    `;
  }

  async function hydrateDrawerThumbs() {
    if (!shadowRoot || !state.data) return;
    const imgs = shadowRoot.querySelectorAll('img[data-g-thumb]');
    for (const img of imgs) {
      const id = img.getAttribute('data-g-thumb');
      if (state.imgCache.has(id)) { img.src = state.imgCache.get(id); continue; }
      try {
        const res = await sendBridgeAction('getImage', { saveName: state.data.activeSave, cgId: id });
        if (res?.ok && res.dataUrl) {
          state.imgCache.set(id, res.dataUrl);
          img.src = res.dataUrl;
        }
      } catch { /* ignore */ }
    }
  }

  function renderDrawer() {
    if (!shadowRoot) return;
    if (state.data?.uiPrefs?.skin && !state.skinPrefLocked && SKIN_NAME_MAP[state.data.uiPrefs.skin]) {
      state.skinPref = state.data.uiPrefs.skin;
    }
    applyEffectiveSkin();
    const sel = shadowRoot.getElementById('spSaveSel');
    if (sel && state.data) {
      sel.innerHTML = (state.data.saves || []).map((s) => `<option value="${esc(s.saveName)}" ${s.saveName === state.data.activeSave ? 'selected' : ''}>${esc(s.saveName)}</option>`).join('') || '<option value="">无周目</option>';
    }
    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.mod === state.module));
    const subNav = shadowRoot.getElementById('spSubNav');
    if (subNav) subNav.hidden = state.module !== 'cg';
    shadowRoot.querySelectorAll('.igs-page-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === state.cgTab));
    const body = shadowRoot.getElementById('spBody');
    if (body) {
      body.innerHTML = renderDrawerBody();
      if (state.module === 'cg' && state.cgTab === 'gallery') hydrateDrawerThumbs();
    }
  }

  function mountUi() {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    applyHostStyles();
    shadowRoot = hostEl.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `
      <style>
        :host { --igs-settings-shell-bg:#FAF6EE; --igs-settings-panel:#F3EFE4; --igs-settings-surface:#F1ECE0; --igs-settings-field:#E9E3D3; --igs-settings-highlight:#E1DAC7; --igs-settings-raised:#FDFBF6; --igs-settings-paper:#EAE4D4; --igs-settings-line:rgba(118,141,113,.14); --igs-settings-line-strong:rgba(118,141,113,.28); --igs-settings-ink:#232623; --igs-settings-ink-2:#353835; --igs-settings-ink-3:#788078; --igs-settings-ink-4:#969E95; --igs-settings-accent:#768D71; --igs-settings-on-accent:#fff; --igs-settings-knob:#FDFBF6; --igs-settings-danger:#A64632; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; }
        * { box-sizing:border-box; box-shadow:none !important; }
        [hidden] { display:none !important; }
        .sp-fab { position:fixed; right:14px; bottom:78px; z-index:2; pointer-events:auto; border:0; background:var(--igs-settings-surface); color:var(--igs-settings-ink); border-radius:999px; padding:7px 14px; font-size:12.5px; font-weight:600; cursor:pointer; }
        .sp-backdrop { position:fixed; inset:0; z-index:10; background:rgba(0,0,0,.36); display:none; pointer-events:none; align-items:flex-end; justify-content:center; }
        .sp-backdrop.open { display:flex !important; pointer-events:auto !important; }
        .igs-settings-shell { position:relative; width:min(540px, 100vw); height:84vh; background:var(--igs-settings-shell-bg); color:var(--igs-settings-ink); border:0; border-radius:8px 8px 0 0; display:flex; flex-direction:column; overflow:hidden; font-size:13px; }
        .igs-settings-head { height:50px; display:flex; align-items:center; gap:8px; padding:0 12px 0 14px; flex-shrink:0; }
        .igs-settings-nav-toggle { width:32px; height:32px; margin-left:-4px; padding:0; display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:6px; background:transparent; color:var(--igs-settings-ink-2); cursor:pointer; }
        .igs-settings-nav-toggle i { position:relative; display:block; width:15px; height:2px; background:currentColor; }
        .igs-settings-nav-toggle i::before, .igs-settings-nav-toggle i::after { content:""; position:absolute; left:0; width:15px; height:2px; background:currentColor; }
        .igs-settings-nav-toggle i::before { top:-5px; }
        .igs-settings-nav-toggle i::after { top:5px; }
        .igs-title-btn { border:0; background:transparent; padding:4px 6px; margin-left:-4px; border-radius:6px; display:inline-flex; align-items:center; gap:7px; font:inherit; color:inherit; cursor:pointer; }
        .igs-settings-title { font-weight:600; font-size:14.5px; letter-spacing:.06em; color:var(--igs-settings-ink); }
        .igs-cat-pill { height:22px; padding:0 8px; border-radius:4px; background:var(--igs-settings-field); color:var(--igs-settings-ink-3); font-size:11px; line-height:22px; }
        .igs-settings-close { border:0; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); border-radius:6px; width:32px; height:32px; padding:0; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; }
        .igs-settings-close svg { width:15px; height:15px; }
        .igs-settings-main { flex:1; min-height:0; display:flex; position:relative; overflow:hidden; }
        .igs-settings-nav { position:absolute; left:0; top:0; bottom:0; z-index:6; width:min(184px, 68%); display:flex; flex-direction:column; gap:2px; padding:6px 10px 14px; background:var(--igs-settings-panel); transform:translateX(-100%); visibility:hidden; transition:transform .18s ease,visibility 0s linear .18s; }
        .igs-settings-nav-mask { position:absolute; inset:0; z-index:5; background:rgba(0,0,0,.28); display:none; }
        .igs-settings-shell[data-igs-nav="open"] .igs-settings-nav { transform:none; visibility:visible; transition:transform .18s ease,visibility 0s; }
        .igs-settings-shell[data-igs-nav="open"] .igs-settings-nav-mask { display:block; }
        .igs-settings-nav-group { padding:8px 12px 4px; font-size:10.5px; color:var(--igs-settings-ink-4); }
        .igs-settings-nav-item { display:flex; align-items:center; justify-content:space-between; width:100%; border:0; background:transparent; color:var(--igs-settings-ink-3); padding:9px 12px; border-radius:4px; font:inherit; font-size:12.5px; text-align:left; cursor:pointer; }
        .igs-settings-nav-item.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-settings-content { flex:1; min-width:0; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:4px 14px 24px; }
        .igs-page-tabs { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:2px; margin:0 0 12px; padding:3px; border:0; border-radius:999px; background:var(--igs-settings-field); }
        .igs-page-tab { height:28px; padding:0 4px; border:0; border-radius:999px; background:transparent; color:var(--igs-settings-ink-3); font:inherit; font-size:12px; text-align:center; white-space:nowrap; cursor:pointer; }
        .igs-page-tab.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-settings-grid { display:flex; flex-direction:column; gap:12px; }
        .igs-source-filter { padding:14px 15px; border:0; border-radius:6px; background:var(--igs-settings-surface); display:flex; flex-direction:column; gap:11px; }
        .igs-source-filter-head { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px 8px; }
        .igs-source-filter-title { font-size:13px; font-weight:600; letter-spacing:.04em; color:var(--igs-settings-ink); white-space:nowrap; }
        .igs-source-filter-note { font-size:11.5px; color:var(--igs-settings-ink-4); word-break:break-word; }
        .igs-source-filter-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px 12px; align-items:end; }
        @media (max-width:400px) { .igs-source-filter-grid.is-wide { grid-template-columns:1fr; } }
        .igs-settings-action { border:0; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); border-radius:6px; height:34px; padding:0 12px; font:inherit; font-size:12px; cursor:pointer; white-space:nowrap; }
        .igs-settings-action.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .igs-settings-action.is-danger { color:var(--igs-settings-danger); }
        .igs-stats-hero-actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .igs-settings-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .igs-text-links { display:inline-flex; align-items:center; flex-shrink:0; gap:4px; font-size:12px; color:var(--igs-settings-ink-3); white-space:nowrap; }
        .igs-review-link { border:0; background:transparent; padding:2px 6px; border-radius:4px; color:var(--igs-settings-ink-3); font:inherit; font-size:12px; white-space:nowrap; flex-shrink:0; cursor:pointer; }
        .igs-review-link.is-primary { color:var(--igs-settings-accent); font-weight:600; }
        .igs-segmented { height:32px; display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:2px; padding:3px; border:0; background:var(--igs-settings-field); border-radius:999px; }
        .igs-segmented-btn { height:26px; padding:0 9px; border:0; border-radius:999px; background:transparent; color:var(--igs-settings-ink-3); font:inherit; font-size:11.5px; cursor:pointer; white-space:nowrap; }
        .igs-segmented-btn.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-switch { height:38px; width:100%; display:flex; align-items:center; gap:10px; border:0; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); border-radius:6px; padding:0 12px; cursor:pointer; font-size:12.5px; user-select:none; }
        .igs-switch input { position:absolute; opacity:0; width:0; height:0; pointer-events:none; }
        .igs-switch i { width:30px; height:18px; border-radius:5px; background:var(--igs-settings-line-strong); position:relative; flex-shrink:0; transition:background-color .18s ease; }
        .igs-switch i::after { content:""; position:absolute; width:14px; height:14px; top:2px; left:2px; border-radius:3px; background:var(--igs-settings-knob); transition:left .18s ease; }
        .igs-switch:has(input:checked) { color:var(--igs-settings-ink); background:var(--igs-settings-highlight); }
        .igs-switch:has(input:checked) i { background:var(--igs-settings-accent); }
        .igs-switch:has(input:checked) i::after { left:14px; background:var(--igs-settings-on-accent); }
        .igs-switch-note { margin-left:auto; font-size:11px; color:var(--igs-settings-ink-4); }
        .igs-settings-field { display:flex; flex-direction:column; gap:5px; min-width:0; font-size:12px; color:var(--igs-settings-ink-3); }
        .igs-settings-field input, .igs-settings-field select, .igs-settings-field textarea, .sp-head-sel { width:100%; border:0; background:var(--igs-settings-field); color:var(--igs-settings-ink); border-radius:6px; padding:8px 10px; font:inherit; font-size:12.5px; outline:none; }
        .igs-settings-field input:focus, .igs-settings-field select:focus, .igs-settings-field textarea:focus { background:var(--igs-settings-raised); }
        details.igs-settings-advanced { border:0; border-radius:6px; background:var(--igs-settings-field); }
        details.igs-settings-advanced[open] { padding-bottom:12px; }
        details.igs-settings-advanced > summary { display:flex; align-items:center; gap:8px; padding:9px 12px; font-size:12.5px; font-weight:500; color:var(--igs-settings-ink-2); cursor:pointer; list-style:none; }
        details.igs-settings-advanced > summary::-webkit-details-marker { display:none; }
        details.igs-settings-advanced > summary::after { content:""; width:6px; height:6px; margin-left:6px; border-right:1.5px solid var(--igs-settings-ink-3); border-bottom:1.5px solid var(--igs-settings-ink-3); transform:rotate(-45deg); transition:transform .15s; }
        details.igs-settings-advanced[open] > summary::after { transform:rotate(45deg); }
        .igs-adv-body { padding:2px 12px 0; display:flex; flex-direction:column; gap:8px; }
        .igs-adv-body select, .igs-adv-body input { background:var(--igs-settings-surface); }
        .igs-trait-row { display:flex; flex-wrap:wrap; gap:6px; }
        .igs-trait-chip { height:28px; padding:0 11px; border:0; border-radius:4px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); font:inherit; font-size:12px; cursor:pointer; }
        .igs-trait-chip.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); font-weight:600; }
        .igs-edit-card { display:flex; flex-direction:column; border:0; border-radius:4px; background:var(--igs-settings-field); padding:2px 12px; }
        .igs-edit-row { display:flex; flex-direction:column; align-items:stretch; gap:8px; padding:10px 0; border-bottom:1px solid var(--igs-settings-line); }
        .igs-edit-row:last-child { border-bottom:0; }
        .igs-edit-main { display:flex; flex-direction:column; gap:3px; min-width:0; font-size:12px; line-height:1.5; color:var(--igs-settings-ink-3); word-break:break-word; }
        .igs-edit-main > b { font-size:12.5px; color:var(--igs-settings-ink); }
        .igs-edit-ops { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:6px; flex-shrink:0; }
        .igs-edit-card .igs-settings-action { height:28px; padding:0 10px; background:var(--igs-settings-raised); }
        .igs-image-cg-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
        .igs-image-cg-tile { display:flex; flex-direction:column; gap:5px; font-size:11.5px; }
        .igs-image-cg-tile img { width:100%; aspect-ratio:16/10; object-fit:cover; border:0; border-radius:4px; background:var(--igs-settings-paper); }
        .igs-image-cg-title { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--igs-settings-ink-2); }
        .igs-image-cg-ops { display:flex; gap:5px; }
        .igs-image-cg-ops > button { height:26px; padding:0 8px; border:0; border-radius:4px; background:var(--igs-settings-paper); color:var(--igs-settings-ink-2); font:inherit; font-size:11px; cursor:pointer; }
        .igs-image-cg-ops > button.is-danger { color:var(--igs-settings-danger); }
        .igs-image-log-list { display:flex; flex-direction:column; gap:3px; max-height:280px; overflow:auto; padding:8px; border:0; border-radius:6px; background:var(--igs-settings-field); font-family:ui-monospace,Consolas,monospace; font-size:11.5px; }
        .igs-image-log-item { padding:4px 6px; color:var(--igs-settings-ink-2); }
        .igs-image-log-time { font-size:10.5px; color:var(--igs-settings-ink-4); }
        .igs-skin-wrap { position:relative; flex-shrink:0; }
        .igs-skin-btn { width:30px; height:30px; padding:0; display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:6px; background:var(--igs-settings-field); cursor:pointer; }
        .igs-skin-dot { width:10px; height:10px; border-radius:50%; background:var(--igs-settings-accent); }
        .igs-skin-menu { position:absolute; top:34px; right:0; z-index:60; width:196px; padding:4px; border:0; border-radius:6px; background:var(--igs-settings-panel); display:flex; flex-direction:column; gap:2px; }
        .igs-skin-option { width:100%; border:0; background:transparent; color:var(--igs-settings-ink-2); border-radius:4px; padding:7px 10px; display:flex; align-items:center; gap:8px; font:inherit; font-size:12px; text-align:left; white-space:nowrap; cursor:pointer; }
        .igs-skin-option.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-skin-option-sub { margin-left:auto; font-size:10.5px; color:var(--igs-settings-ink-4); font-weight:400; }
        .igs-skin-swatch { width:10px; height:10px; border-radius:50%; flex-shrink:0; }
        .igs-settings-result { padding:10px 12px; border:0; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); font-size:12px; line-height:1.55; display:flex; flex-direction:column; gap:3px; }
        .igs-settings-result.is-error { color:var(--igs-settings-danger); }
        .igs-settings-result-main { font-weight:600; color:var(--igs-settings-ink); }
        .igs-settings-result.is-error .igs-settings-result-main { color:var(--igs-settings-danger); }
        .igs-scope-tag { display:inline-flex; align-items:center; height:18px; padding:0 6px; border-radius:4px; background:var(--igs-settings-highlight); color:var(--igs-settings-ink-3); font-size:10.5px; font-weight:500; margin-left:5px; vertical-align:middle; }
        .igs-trait-chip.is-active .igs-scope-tag { background:rgba(255,255,255,.22); color:var(--igs-settings-on-accent); }
        .igs-field-head-row { display:flex; align-items:center; justify-content:space-between; gap:6px; }
        .igs-inline-actions { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
        .sp-toast { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); background:var(--igs-settings-ink); color:var(--igs-settings-shell-bg); padding:7px 14px; border-radius:6px; font-size:12px; z-index:2147483200; }
      </style>
      <button id="spFab" class="sp-fab" hidden type="button">月台</button>
      <div id="spBackdrop" class="sp-backdrop">
        <div id="spSheet" class="igs-settings-shell" data-igs-nav="closed">
          <div class="igs-settings-head">
            <button id="spNavBtn" type="button" class="igs-settings-nav-toggle" aria-label="分类菜单"><i></i></button>
            <button id="spTitleBtn" type="button" class="igs-title-btn">
              <span class="igs-settings-title">故事月台</span>
            </button>
            <div style="flex:1;"></div>
            <select id="spSaveSel" class="sp-head-sel" style="flex:0 1 124px;min-width:68px;max-width:124px;height:30px;padding:0 8px;font-size:12px;"></select>
            <div class="igs-skin-wrap">
              <button id="spSkinBtn" class="igs-skin-btn" type="button" title="切换皮肤"><span id="spSkinDot" class="igs-skin-dot"></span></button>
              <div id="spSkinMenu" class="igs-skin-menu" hidden></div>
            </div>
            <button id="spClose" class="igs-settings-close" type="button" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          </div>
          <div class="igs-settings-main">
            <nav class="igs-settings-nav">
              <div class="igs-settings-nav-group">平行模块</div>
              <button class="igs-settings-nav-item is-active" data-mod="cg" type="button">剧情 CG</button>
              <button class="igs-settings-nav-item" data-mod="tts" type="button"><span>语音（TTS）</span><span style="font-size:10px;opacity:.6;">待开发</span></button>
            </nav>
            <div id="spNavMask" class="igs-settings-nav-mask"></div>
            <div class="igs-settings-content">
              <div id="spSubNav" class="igs-page-tabs">
                <button class="igs-page-tab is-active" data-tab="control" type="button">生图</button>
                <button class="igs-page-tab" data-tab="connect" type="button">连接</button>
                <button class="igs-page-tab" data-tab="dna" type="button">角色</button>
                <button class="igs-page-tab" data-tab="wardrobe" type="button">衣柜</button>
                <button class="igs-page-tab" data-tab="gallery" type="button">CG库</button>
                <button class="igs-page-tab" data-tab="presets" type="button">日志</button>
              </div>
              <div id="spBody"></div>
            </div>
          </div>
        </div>
      </div>
      <input id="spFile" type="file" accept=".json,application/json" hidden />
      <div id="spToast" class="sp-toast" hidden></div>
    `;
    document.body.appendChild(hostEl);
    applyThemeVars();

    fabBtn = shadowRoot.getElementById('spFab');
    drawerBackdrop = shadowRoot.getElementById('spBackdrop');

    fabBtn.addEventListener('click', () => toggleOpen());
    shadowRoot.getElementById('spClose').addEventListener('click', () => toggleOpen(false));
    drawerBackdrop.addEventListener('click', (e) => { if (e.target === drawerBackdrop) toggleOpen(false); });
    shadowRoot.getElementById('spNavBtn').addEventListener('click', () => setNavOpen(!state.navOpen));
    shadowRoot.getElementById('spTitleBtn').addEventListener('click', () => setNavOpen(!state.navOpen));
    shadowRoot.getElementById('spNavMask').addEventListener('click', () => setNavOpen(false));

    shadowRoot.getElementById('spSkinBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      state.skinMenuOpen = !state.skinMenuOpen;
      shadowRoot.getElementById('spSkinMenu').hidden = !state.skinMenuOpen;
    });
    shadowRoot.getElementById('spSkinMenu').addEventListener('click', async (e) => {
      const opt = e.target.closest('[data-pick-skin]');
      if (!opt) return;
      state.skinMenuOpen = false;
      shadowRoot.getElementById('spSkinMenu').hidden = true;
      await setSkinPref(opt.dataset.pickSkin);
      showToast(opt.dataset.pickSkin === 'auto' ? '已设为跟随皮肤台' : `已切换皮肤：${SKIN_NAME_MAP[opt.dataset.pickSkin]}`);
    });
    shadowRoot.getElementById('spSheet').addEventListener('click', (e) => {
      if (state.skinMenuOpen && !e.target.closest('.igs-skin-wrap')) {
        state.skinMenuOpen = false;
        shadowRoot.getElementById('spSkinMenu').hidden = true;
      }
    });

    shadowRoot.getElementById('spSaveSel').addEventListener('change', async (e) => {
      try {
        state.data = await sendBridgeAction('getState', { saveName: e.target.value });
        state.selectedChar = '';
        state.selectedWardrobeChar = '';
        renderDrawer();
      } catch (err) { showToast(err.message); }
    });

    let autoSaveTimer = null;
    let pendingAutoSave = null;

    const q = (id) => shadowRoot.getElementById(id);

    async function saveControlNow(opts = {}) {
      const saveName = state.data?.activeSave || '';
      const prevGlobalId = Number(state.data?.nai?.defaultArtistId ?? -1);
      const prevGlobalName = (state.data?.nai?.artists || []).find((a) => Number(a.id) === prevGlobalId)?.name || '';
      const gSel = q('mGlobalArtist')?.value || '';
      const globalArtistId = gSel ? Number(gSel.split('::')[0]) : -1;
      const globalChanged = Boolean(opts.fromGlobalArtist) && globalArtistId !== prevGlobalId;
      const overrides = {};
      for (const k of ['cg', 'nsfwCg', 'waitCg']) {
        const selEl = shadowRoot.querySelector(`[data-ov-artist="${k}"]`);
        let selVal = selEl?.value || '';
        let artistId = null;
        let artistName = '';
        if (selVal) {
          const [idPart, ...rest] = selVal.split('::');
          artistId = Number(idPart);
          artistName = rest.join('::');
        }
        if (globalChanged && ((Number.isFinite(artistId) && artistId === prevGlobalId) || (prevGlobalName && artistName === prevGlobalName))) {
          artistId = null;
          artistName = '';
          if (selEl) selEl.value = '';
        }
        overrides[k] = {
          artistId: Number.isFinite(artistId) ? artistId : null,
          artistName,
          model: shadowRoot.querySelector(`[data-ov-model="${k}"]`)?.value || '',
          size: shadowRoot.querySelector(`[data-ov-size="${k}"]`)?.value || '1216x832',
        };
      }
      state.data = await sendBridgeAction('saveConfig', {
        saveName,
        scope: 'global',
        patch: {
          globalArtistId: Number.isFinite(globalArtistId) ? globalArtistId : -1,
          enabled: Boolean(q('mEnabled')?.checked),
          interludeEnabled: Boolean(q('mInterlude')?.checked),
          nsfwEnabled: Boolean(q('mNsfw')?.checked),
          interludeProbability: Number(q('mProb')?.value ?? 100),
          interludeMaxCount: Number(q('mMax')?.value ?? 1),
          nsfwCount: Number(q('mNsfwCount')?.value ?? 1),
          minBodyChars: Number(q('mMinChars')?.value ?? 50),
          partitionEnabled: Boolean(q('mPart')?.checked),
          overrides,
          scheme: q('mScheme')?.value || 'standard',
          cgSubject: q('mSubj')?.value || 'character',
          consistencyModel: q('mConsModel')?.value || 'nai-diffusion-5-full-inpainting',
          consistencyStrength: Number(q('mConsStr')?.value ?? 0.6),
          waitCg: { enabled: Boolean(q('mWaitOn')?.checked), mode: 'library', worldview: q('mWaitWv')?.value || 'modern' },
          autoAdoptNewOutfits: Boolean(q('mAutoAdopt')?.checked),
        },
      });
      registerWithQrDock();
      if (opts.rerender) {
        renderDrawer();
      } else {
        for (const k of ['cg', 'nsfwCg', 'waitCg']) {
          const noteEl = shadowRoot.querySelector(`details[data-fold="${k}"] > summary .igs-switch-note`);
          if (noteEl) noteEl.textContent = overrides[k]?.artistName || '跟随全局';
        }
      }
      if (!opts.silentToast) showToast('已保存');
    }

    async function saveNaiConfigNow(opts = {}) {
      const saveName = state.data?.activeSave || '';
      const patch = {
        baseUrl: q('mNaiBaseUrl')?.value.trim() || 'https://image.novelai.net',
        proxy: q('mNaiProxy')?.value.trim() || '',
        decode: q('mNaiDecode')?.value || 'auto',
        defaultModel: q('mNaiDefModel')?.value || '',
        defaultSampler: q('mNaiDefSampler')?.value || 'k_euler_ancestral',
        defaultSteps: Number(q('mNaiDefSteps')?.value ?? 28),
        defaultScale: Number(q('mNaiDefScale')?.value ?? 5),
        qualityToggle: Boolean(q('mNaiQuality')?.checked),
      };
      const res = await sendBridgeAction('saveNaiConfig', { saveName, patch });
      state.data = res;
      if (opts.rerender) renderDrawer();
      if (!opts.silentToast) showToast(opts.toastText || (res.naiSaveResult?.refreshed ? '已保存并刷新' : '已保存'));
    }

    async function savePresetsNow(opts = {}) {
      const saveName = state.data?.activeSave || '';
      state.data = await sendBridgeAction('saveConfig', {
        saveName,
        scope: 'global',
        patch: {
          nsfwExtra: q('mNsfwExtra')?.value.trim() || '',
          customSystemAppendix: q('mAppendix')?.value.trim() || '',
        },
      });
      if (opts.rerender) renderDrawer();
      if (!opts.silentToast) showToast('已保存');
    }

    async function saveDnaNow(opts = {}) {
      const key = q('mDnaName')?.value.trim();
      if (!key) {
        if (!opts.auto) showToast('请填写角色名');
        return;
      }
      const saveName = state.data?.activeSave || '';
      const targetScope = state.creatingChar ? (state.dnaEditScope || 'card') : (state.selectedCharScope || 'card');
      const views = {};
      for (const v of ['full_body', 'half_body', 'portrait']) {
        views[v] = {
          subject: shadowRoot.querySelector(`[data-dna-subj="${v}"]`)?.value.trim() || '',
          negative: shadowRoot.querySelector(`[data-dna-neg="${v}"]`)?.value.trim() || '',
        };
      }
      const aliases = (q('mDnaAlias')?.value || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      state.data = await sendBridgeAction('saveDna', {
        saveName,
        characterKey: key,
        scope: targetScope,
        payload: {
          views,
          aliases,
          personality: q('mDnaPers')?.value.trim() || '',
          isUserCharacter: Boolean(q('mDnaUser')?.checked),
        },
      });
      state.creatingChar = false;
      state.selectedChar = key;
      state.selectedCharScope = targetScope;
      if (opts.rerender) renderDrawer();
      if (!opts.silentToast) showToast(opts.toastText || '已保存');
    }

    function scheduleAutoSave(runner, delay = 450) {
      if (autoSaveTimer) clearTimeout(autoSaveTimer);
      pendingAutoSave = runner;
      if (delay <= 0) {
        autoSaveTimer = null;
        const fn = pendingAutoSave;
        pendingAutoSave = null;
        fn().catch((err) => showToast(err?.message || String(err)));
        return;
      }
      autoSaveTimer = setTimeout(() => {
        autoSaveTimer = null;
        const fn = pendingAutoSave;
        pendingAutoSave = null;
        if (fn) fn().catch((err) => showToast(err?.message || String(err)));
      }, delay);
    }

    function flushAutoSave() {
      if (autoSaveTimer) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
      }
      if (pendingAutoSave) {
        const fn = pendingAutoSave;
        pendingAutoSave = null;
        fn().catch((err) => showToast(err?.message || String(err)));
      }
    }
    state._flushAutoSave = flushAutoSave;

    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => {
      b.addEventListener('click', () => { flushAutoSave(); state.module = b.dataset.mod; setNavOpen(false); renderDrawer(); });
    });
    shadowRoot.querySelectorAll('.igs-page-tab').forEach((b) => {
      b.addEventListener('click', () => { flushAutoSave(); state.cgTab = b.dataset.tab; renderDrawer(); });
    });

    const spBody = shadowRoot.getElementById('spBody');
    spBody.addEventListener('toggle', (e) => {
      const det = e.target;
      if (det?.tagName === 'DETAILS' && det.dataset.fold) state.openFolds[det.dataset.fold] = det.open;
    }, true);

    spBody.addEventListener('change', (e) => {
      const el = e.target;
      if (!el || !state.data) return;
      if (state.cgTab === 'control') {
        const isCtrl = el.id === 'mGlobalArtist' || el.id === 'mEnabled' || el.id === 'mInterlude' || el.id === 'mNsfw'
          || el.id === 'mPart' || el.id === 'mScheme' || el.id === 'mSubj' || el.id === 'mConsModel'
          || el.id === 'mWaitOn' || el.id === 'mWaitWv' || el.id === 'mAutoAdopt'
          || el.id === 'mProb' || el.id === 'mMax' || el.id === 'mNsfwCount' || el.id === 'mMinChars' || el.id === 'mConsStr'
          || el.hasAttribute('data-ov-artist') || el.hasAttribute('data-ov-model') || el.hasAttribute('data-ov-size');
        if (isCtrl) {
          scheduleAutoSave(() => saveControlNow({
            fromGlobalArtist: el.id === 'mGlobalArtist',
            rerender: el.id === 'mGlobalArtist',
          }), 0);
        }
        return;
      }
      if (state.cgTab === 'connect') {
        if (el.id === 'mNaiDecode' || el.id === 'mNaiDefModel' || el.id === 'mNaiDefSampler' || el.id === 'mNaiQuality') {
          scheduleAutoSave(() => saveNaiConfigNow(), 0);
        }
        return;
      }
      if (state.cgTab === 'dna' && !state.creatingChar) {
        if (el.id === 'mDnaUser') {
          scheduleAutoSave(() => saveDnaNow({ auto: true, rerender: true }), 0);
        }
      }
    });

    spBody.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || !state.data) return;
      if (state.cgTab === 'control') {
        if (el.id === 'mProb' || el.id === 'mMax' || el.id === 'mNsfwCount' || el.id === 'mMinChars' || el.id === 'mConsStr') {
          scheduleAutoSave(() => saveControlNow(), 450);
        }
        return;
      }
      if (state.cgTab === 'connect') {
        if (el.id === 'mNaiBaseUrl' || el.id === 'mNaiProxy' || el.id === 'mNaiDefSteps' || el.id === 'mNaiDefScale') {
          scheduleAutoSave(() => saveNaiConfigNow(), 450);
        }
        return;
      }
      if (state.cgTab === 'presets') {
        if (el.id === 'mNsfwExtra' || el.id === 'mAppendix') {
          scheduleAutoSave(() => savePresetsNow(), 450);
        }
        return;
      }
      if (state.cgTab === 'dna' && !state.creatingChar) {
        if (el.id === 'mDnaName' || el.id === 'mDnaAlias' || el.id === 'mDnaPers'
          || el.hasAttribute('data-dna-subj') || el.hasAttribute('data-dna-neg')) {
          scheduleAutoSave(() => saveDnaNow({ auto: true }), 450);
        }
      }
    });

    spBody.addEventListener('focusout', () => {
      if (pendingAutoSave) flushAutoSave();
    });

    shadowRoot.getElementById('spFile').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const jsonText = await f.text();
        state.data = await sendBridgeAction('importIgs', { saveName: state.data.activeSave, jsonText });
        renderDrawer();
        showToast('已导入酒馆资料');
      } catch (err) { showToast(err.message); }
      e.target.value = '';
    });

    spBody.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      const saveName = state.data?.activeSave || '';
      try {
        if (t.dataset.retry) {
          pingBridge();
          state.data = await sendBridgeAction('getState', {});
          renderDrawer();
          return;
        }
        if (t.dataset.quick === 'drawFloor') {
          await sendBridgeAction('sendChat', { text: `请使用 cg-director 为当前周目「${saveName}」的上一楼完整正文手动补画剧情 CG（加 --manual），收到 cgIds 后直接调用 present_story_cg 在对话内联展示（严禁贴本地路径链接）。` });
          toggleOpen(false);
          return;
        }
        if (t.dataset.quick === 'drawWait') {
          await sendBridgeAction('sendChat', { text: `请为周目「${saveName}」生成一张过场等待 CG（先运行 cg-bridge.mjs wait-cg ${saveName} 再调 nai_generate），出图后直接调用 present_story_cg 在对话内联展示（严禁贴本地路径链接）。` });
          toggleOpen(false);
          return;
        }
        if (t.dataset.jumpTab) { flushAutoSave(); state.cgTab = t.dataset.jumpTab; renderDrawer(); return; }
        if (t.id === 'mFillOfficialUrl') {
          const inp = q('mNaiBaseUrl');
          if (inp) inp.value = 'https://image.novelai.net';
          await saveNaiConfigNow({ toastText: '已填入并保存官方地址' });
          return;
        }
        if (t.id === 'mProbeNai') {
          state.probeState = { loading: true };
          renderDrawer();
          const res = await sendBridgeAction('probeNai', {
            baseUrl: q('mNaiBaseUrl')?.value.trim() || '',
            proxy: q('mNaiProxy')?.value.trim() || '',
          });
          state.probeState = { loading: false, ...res };
          renderDrawer();
          showToast(res?.ok ? '连通正常' : '连接异常');
          return;
        }
        if (t.id === 'mAddKey') {
          const token = q('mNewKeyToken')?.value.trim() || '';
          const label = q('mNewKeyLabel')?.value.trim() || '';
          if (!token) return showToast('请先粘贴 API Token');
          const res = await sendBridgeAction('manageNaiKey', { saveName, action: 'add', label, token });
          state.data = res;
          renderDrawer();
          showToast(res.keyResult?.message || '已添加 Key');
          return;
        }
        if (t.dataset.keyToggle) {
          const enabled = t.dataset.keyEnabled === '1';
          state.data = await sendBridgeAction('manageNaiKey', { saveName, action: 'toggle', id: t.dataset.keyToggle, enabled });
          renderDrawer();
          showToast(enabled ? '已启用' : '已停用');
          return;
        }
        if (t.dataset.keyDel) {
          state.data = await sendBridgeAction('manageNaiKey', { saveName, action: 'delete', id: t.dataset.keyDel });
          renderDrawer();
          showToast('已删除 Key');
          return;
        }
        if (t.dataset.dnaFilter) { state.dnaFilter = t.dataset.dnaFilter; state.creatingChar = false; renderDrawer(); return; }
        if (t.dataset.dnaSaveScope) { state.dnaEditScope = t.dataset.dnaSaveScope; renderDrawer(); return; }
        if (t.dataset.pickChar) {
          state.creatingChar = false;
          state.selectedChar = t.dataset.pickChar;
          state.selectedCharScope = t.dataset.pickCharScope || 'card';
          state.dnaEditScope = state.selectedCharScope;
          renderDrawer();
          return;
        }
        if (t.id === 'mNewChar') {
          state.creatingChar = true;
          state.selectedChar = '';
          state.dnaEditScope = state.dnaFilter === 'global' ? 'global' : 'card';
          renderDrawer();
          return;
        }
        if (t.id === 'mImportIgs') { shadowRoot.getElementById('spFile').click(); return; }
        if (t.id === 'mMoveCharScope' && state.selectedChar) {
          const fromScope = t.dataset.fromScope || state.selectedCharScope || 'card';
          const toScope = t.dataset.toScope || (fromScope === 'global' ? 'card' : 'global');
          state.data = await sendBridgeAction('moveDnaScope', { saveName, characterKey: state.selectedChar, fromScope, toScope });
          state.selectedCharScope = toScope;
          state.dnaEditScope = toScope;
          renderDrawer();
          showToast(toScope === 'global' ? '已设为全局角色' : '已移入本卡角色');
          return;
        }
        if (t.id === 'mSaveDna') {
          await saveDnaNow({ rerender: true, toastText: (state.dnaEditScope || 'card') === 'global' ? '已添加至全局角色' : '已添加至本卡角色' });
          return;
        }
        if (t.id === 'mDelChar' && state.selectedChar) {
          const delScope = t.dataset.delScope || state.selectedCharScope || 'card';
          state.data = await sendBridgeAction('deleteDna', { saveName, characterKey: state.selectedChar, scope: delScope });
          state.selectedChar = '';
          state.creatingChar = false;
          renderDrawer();
          showToast('已删除');
          return;
        }
        if (t.dataset.wardrobeFilter) {
          state.wardrobeFilter = t.dataset.wardrobeFilter;
          state.outfitEditScope = state.wardrobeFilter === 'global' ? 'global' : 'card';
          renderDrawer();
          return;
        }
        if (t.dataset.outfitSaveScope) { state.outfitEditScope = t.dataset.outfitSaveScope; renderDrawer(); return; }
        if (t.dataset.pickW) { state.selectedWardrobeChar = t.dataset.pickW; renderDrawer(); return; }
        if (t.dataset.moveO) {
          const fromScope = t.dataset.fromScope || 'card';
          const toScope = t.dataset.toScope || (fromScope === 'global' ? 'card' : 'global');
          state.data = await sendBridgeAction('moveOutfitScope', {
            saveName,
            characterKey: state.selectedWardrobeChar,
            outfitName: t.dataset.moveO,
            fromScope,
            toScope,
          });
          renderDrawer();
          showToast(toScope === 'global' ? '已设为全局衣装' : '已移入本卡衣装');
          return;
        }
        if (t.dataset.editO) {
          const editScope = t.dataset.editScope || 'card';
          const src = editScope === 'global' ? state.data?.globalAssets : state.data?.cardAssets;
          const o = src?.characterOutfits?.[state.selectedWardrobeChar]?.[t.dataset.editO]
            || state.data?.assets?.characterOutfits?.[state.selectedWardrobeChar]?.[t.dataset.editO];
          state.outfitEditScope = editScope;
          renderDrawer();
          if (o) {
            q('mOwChar').value = state.selectedWardrobeChar;
            q('mOwName').value = o.name || '';
            q('mOwDesc').value = o.description || '';
            q('mOwHalf').value = o.descriptionHalfBody || '';
            q('mOwDef').checked = Boolean(o.isDefault);
          }
          return;
        }
        if (t.dataset.delO) {
          const delScope = t.dataset.delScope || 'card';
          state.data = await sendBridgeAction('deleteOutfit', { saveName, characterKey: state.selectedWardrobeChar, outfitName: t.dataset.delO, scope: delScope });
          renderDrawer();
          showToast('已删除衣装');
          return;
        }
        if (t.id === 'mSaveOutfit') {
          const charKey = q('mOwChar')?.value.trim();
          const name = q('mOwName')?.value.trim();
          if (!charKey || !name) return showToast('请填写角色和衣装名');
          const targetScope = state.outfitEditScope || 'card';
          state.data = await sendBridgeAction('saveOutfit', {
            saveName,
            characterKey: charKey,
            scope: targetScope,
            outfit: { name, description: q('mOwDesc')?.value.trim() || '', descriptionHalfBody: q('mOwHalf')?.value.trim() || '', isDefault: Boolean(q('mOwDef')?.checked) },
          });
          state.selectedWardrobeChar = charKey;
          renderDrawer();
          showToast(targetScope === 'global' ? '已保存至全局衣柜' : '已保存至本卡衣柜');
          return;
        }
        if (t.dataset.candAdopt || t.dataset.candDiscard) {
          const id = t.dataset.candAdopt || t.dataset.candDiscard;
          state.data = await sendBridgeAction('handleCandidate', { saveName, candidateId: id, action: t.dataset.candAdopt ? 'adopt' : 'discard' });
          renderDrawer();
          showToast(t.dataset.candAdopt ? '已收入衣柜' : '已忽略');
          return;
        }
        if (t.dataset.gReroll) {
          const g = (state.data?.gallery || []).find((x) => x.id === t.dataset.gReroll);
          if (g?.imageBlock) {
            await sendBridgeAction('sendChat', { text: `请使用 nai_generate 按原提示词换随机种子重画这张剧情 CG，出图后直接调用 present_story_cg 在对话内联展示（严禁贴本地路径链接）：\n${g.imageBlock}` });
            toggleOpen(false);
          }
          return;
        }
        if (t.dataset.gDel) {
          state.data = await sendBridgeAction('deleteCg', { saveName, cgId: t.dataset.gDel });
          renderDrawer();
          showToast('已删除 CG');
          return;
        }
      } catch (err) { showToast(err?.message || String(err)); }
    });
  }

  function handleWindowMessage(event) {
    if (!event || seenMsgEvents.has(event)) return;
    seenMsgEvents.add(event);
    const d = event?.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'agy-qr-dock-status') {
      state.qrDockActive = Boolean(d.active);
      if (event.source && event.source !== window && event.source !== PAGE_WIN) state.qrDockWin = event.source;
      if (fabBtn) fabBtn.hidden = state.qrDockActive;
      if (state.qrDockActive) registerWithQrDock();
      return;
    }
    if (d.type === 'agy-qr-dock-action' && d.id === 'story-platform') {
      const now = Date.now();
      if (now - lastDockActionTs < 140) return;
      lastDockActionTs = now;
      if (d.action === 'open') toggleOpen(true);
      else if (d.action === 'close') toggleOpen(false);
      else toggleOpen();
      return;
    }
    if (d.type === 'agy-cream-theme-sync') {
      syncCreamMessage(d);
      return;
    }
    if (d.type === 'agy-cream-theme-ping') {
      try { event.source?.postMessage({ type: 'agy-cream-theme-pong', app: 'story-platform-capsule', themeId: state.activeSkinId, skinPref: state.skinPref }, '*'); } catch { /* ignore */ }
      return;
    }
    if (d.type === 'story-platform-skin-change' && d.skin) {
      setSkinPref(d.skin, { persist: false });
      return;
    }
    if (d.type === 'story-platform-bridge-hello') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) state.bridgeWin = event.source;
      try {
        if (state.bridgeWin) {
          state.bridgeWin.postMessage({ type: 'story-platform-host-ready', version: '1.1.0' }, '*');
        }
      } catch { /* ignore */ }
      registerWithQrDock();
      return;
    }
    if (d.type === 'story-platform-sync') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) state.bridgeWin = event.source;
      state.data = d.state;
      registerWithQrDock();
      if (state.open) renderDrawer();
      return;
    }
    if (d.type === 'story-platform-action-result' && d.requestId) {
      const p = pendingActions.get(d.requestId);
      if (!p) return;
      clearTimeout(p.timer);
      pendingActions.delete(d.requestId);
      if (d.ok) p.resolve(d.result);
      else p.reject(new Error(d.error || '执行失败'));
    }
  }

  window.addEventListener('message', handleWindowMessage);
  if (HAS_UNSAFE_WIN) {
    try { PAGE_WIN.addEventListener('message', handleWindowMessage); } catch { /* ignore */ }
  }
  window.addEventListener('focus', requestCreamTheme);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) requestCreamTheme();
  });

  mountUi();
  if (PAGE_WIN.__AGY_CREAM_LATEST__ || window.__AGY_CREAM_LATEST__) {
    syncCreamMessage(PAGE_WIN.__AGY_CREAM_LATEST__ || window.__AGY_CREAM_LATEST__);
  }
  applyEffectiveSkin();
  requestCreamTheme();
  registerWithQrDock();
  queryQrDockStatus();
  pingBridge();
  setTimeout(() => {
    requestCreamTheme();
    registerWithQrDock();
    queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
  }, 500);
  setTimeout(() => {
    requestCreamTheme();
    registerWithQrDock();
    if (!state.bridgeWin) pingBridge();
  }, 1500);
  setInterval(() => {
    registerWithQrDock();
    if (!state.bridgeWin) pingBridge();
  }, 5000);

  setTimeout(() => {
    if (!state.qrDockActive && fabBtn) fabBtn.hidden = false;
  }, DOCK_FALLBACK_DELAY_MS);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开故事月台', () => toggleOpen(true));
  }
})();
