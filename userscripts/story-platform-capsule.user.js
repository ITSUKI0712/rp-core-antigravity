// ==UserScript==
// @name         故事月台
// @namespace    agy-rp-story-platform-capsule
// @version      0.2.10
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
  const inlineViewportTargets = new Set();
  let viewportSyncTimer = null;
  let lastDockActionTs = 0;

  const ACTION_TIMEOUT_MS = 18000;

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props && typeof props === 'object') {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class' || k === 'className') {
          el.className = String(v);
        } else if (k === 'style') {
          if (typeof v === 'string') el.style.cssText = v;
          else if (typeof v === 'object') Object.assign(el.style, v);
        } else if (k === 'dataset' && typeof v === 'object') {
          for (const [dk, dv] of Object.entries(v)) {
            if (dv !== undefined && dv !== null) el.dataset[dk] = String(dv);
          }
        } else if (k === 'checked') {
          el.checked = Boolean(v);
          if (v) el.defaultChecked = true;
        } else if (k === 'selected') {
          el.selected = Boolean(v);
          if (v) el.defaultSelected = true;
        } else if (k === 'open' || k === 'hidden' || k === 'disabled') {
          el[k] = Boolean(v);
        } else if (k === 'value') {
          el.value = String(v);
          if (tag === 'input' || tag === 'option') el.setAttribute('value', String(v));
        } else if (v === true) {
          el.setAttribute(k, '');
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    const appendChildItem = (item) => {
      if (item === undefined || item === null || item === false) return;
      if (Array.isArray(item)) {
        for (const sub of item) appendChildItem(sub);
      } else if (typeof item === 'object' && typeof item.nodeType === 'number') {
        el.appendChild(item);
      } else {
        el.appendChild(document.createTextNode(String(item)));
      }
    };
    for (const c of children) appendChildItem(c);
    return el;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function setNodeChildren(node, ...children) {
    if (!node) return;
    clearNode(node);
    const appendItem = (item) => {
      if (item === undefined || item === null || item === false) return;
      if (Array.isArray(item)) {
        for (const sub of item) appendItem(sub);
      } else if (typeof item === 'object' && typeof item.nodeType === 'number') {
        node.appendChild(item);
      } else {
        node.appendChild(document.createTextNode(String(item)));
      }
    };
    for (const c of children) appendItem(c);
  }

  function makeCloseSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    svg.appendChild(path);
    return svg;
  }

  function makeSearchSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '7.2');
    circle.setAttribute('cy', '7.2');
    circle.setAttribute('r', '4.6');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '1.5');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M10.8 10.8L13.8 13.8');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function makePlusSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M8 3.2V12.8M3.2 8H12.8');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    return svg;
  }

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
  const FAB_POS_KEY = 'story_platform_fab_pos_v1';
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
    wardrobeFilter: 'card',
    wardrobeSearchOpen: false,
    wardrobeSearch: '',
    creatingOutfit: false,
    outfitEditScope: 'card',
    editingOutfit: null,
    probeState: null,
    openFolds: { cg: true, nsfwCg: false, waitCg: false },
    lastSyncSig: '',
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

  async function copyTextReliable(text) {
    const str = String(text || '');
    if (!str) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch { /* fallback below */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', 'readonly');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  async function dispatchChatAction(text, label = '生图') {
    const str = String(text || '').trim();
    if (!str) return;
    if (state.bridgeWin) {
      try {
        const res = await sendBridgeAction('sendChat', { text: str });
        if (res && res.mode === 'sent') {
          toggleOpen(false);
          showToast(`已发送${label}指令到当前对话`);
          return;
        }
      } catch { /* fallback to clipboard */ }
    }
    const copied = await copyTextReliable(str);
    if (copied) {
      toggleOpen(false);
      showToast(`已复制${label}指令，直接粘贴发送即可`);
      return;
    }
    try {
      window.prompt(`请复制以下${label}指令并发送：`, str);
    } catch {
      showToast('复制失败，请在侧栏操作');
    }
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

  function sendBridgeAction(action, payload = {}, timeoutMs = ACTION_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!state.bridgeWin) {
        pingBridge();
        return reject(new Error('请先打开一次故事月台侧栏'));
      }
      const requestId = `sp_${Date.now()}_${++reqSeq}`;
      const timer = setTimeout(() => {
        pendingActions.delete(requestId);
        reject(new Error('操作超时，请重试'));
      }, timeoutMs);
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

  function measureChatVisibleHeight() {
    const vh = Math.round(window.visualViewport?.height || window.innerHeight || 0);
    const vw = Math.round(window.visualViewport?.width || window.innerWidth || 0);
    if (!vh) return { viewportWidth: vw, viewportHeight: vh, chatVisibleHeight: 0 };

    let bottomLimit = vh;
    try {
      const inputs = document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]');
      for (const el of inputs) {
        const r = el.getBoundingClientRect();
        if (r.width >= 200 && r.height >= 18 && r.top > vh * 0.45 && r.top < vh) {
          let boxTop = r.top;
          let cur = el.parentElement;
          for (let i = 0; i < 4 && cur; i += 1) {
            const cr = cur.getBoundingClientRect();
            if (cr.height > r.height && cr.height < vh * 0.36 && cr.top > vh * 0.42 && cr.top < boxTop) {
              boxTop = cr.top;
            }
            cur = cur.parentElement;
          }
          const dockEl = document.querySelector('#agy-qr-dock, [data-agy-qr-dock], .agy-qr-dock');
          if (dockEl) {
            const dr = dockEl.getBoundingClientRect();
            if (dr.height > 0 && dr.top > vh * 0.42 && dr.top < boxTop) {
              boxTop = dr.top;
            }
          } else {
            boxTop -= 36;
          }
          if (boxTop < bottomLimit) bottomLimit = boxTop;
        }
      }
    } catch { /* ignore */ }

    let topLimit = 52;
    try {
      const header = document.querySelector('header, [role="banner"]');
      if (header) {
        const hr = header.getBoundingClientRect();
        if (hr.height >= 28 && hr.height <= 96 && hr.top <= 8) {
          topLimit = Math.max(topLimit, Math.round(hr.bottom));
        }
      }
    } catch { /* ignore */ }

    let chatVisibleHeight = Math.round(bottomLimit - topLimit);
    const fallbackHeight = Math.round(vh - 196);
    if (!Number.isFinite(chatVisibleHeight) || chatVisibleHeight < 220 || chatVisibleHeight > vh - 160) {
      chatVisibleHeight = fallbackHeight;
    }
    chatVisibleHeight = Math.max(240, Math.min(chatVisibleHeight, vh - 175));
    return { viewportWidth: vw, viewportHeight: vh, chatVisibleHeight };
  }

  function broadcastInlineViewport(targetWin = null) {
    const metrics = measureChatVisibleHeight();
    if (!metrics.viewportHeight) return;
    const msg = {
      type: 'story-platform-viewport-sync',
      viewportWidth: metrics.viewportWidth,
      viewportHeight: metrics.viewportHeight,
      chatVisibleHeight: metrics.chatVisibleHeight,
    };
    if (targetWin && targetWin !== window && targetWin !== PAGE_WIN) {
      try { targetWin.postMessage(msg, '*'); } catch { /* ignore */ }
      return;
    }
    for (const win of Array.from(inlineViewportTargets)) {
      try {
        if (!win || win.closed) {
          inlineViewportTargets.delete(win);
          continue;
        }
        win.postMessage(msg, '*');
      } catch {
        inlineViewportTargets.delete(win);
      }
    }
    postToChildFrames(msg);
  }

  function scheduleViewportBroadcast() {
    clearTimeout(viewportSyncTimer);
    viewportSyncTimer = setTimeout(() => broadcastInlineViewport(), 70);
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
    setNodeChildren(menu, SKIN_ITEMS.map((item) => {
      const active = item.id === pref;
      const sw = item.id === 'auto' ? liveAccent : CREAM_THEMES[item.id].accent;
      const sub = item.id === 'auto'
        ? `${liveShort}${active ? ' ✓' : ''}`
        : (active ? '✓' : '');
      return h('button', {
        type: 'button',
        className: `igs-skin-option${active ? ' is-active' : ''}`,
        'data-pick-skin': item.id,
      },
        h('span', { className: 'igs-skin-swatch', style: { background: sw } }),
        h('span', null, item.name),
        sub ? h('span', { className: 'igs-skin-option-sub' }, sub) : null,
      );
    }));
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

  function syncFabVisibility() {
    if (!fabBtn) return;
    fabBtn.style.display = state.qrDockActive ? 'none' : 'inline-flex';
    const dot = shadowRoot?.getElementById('spFabDot');
    if (dot) dot.classList.toggle('is-online', Boolean(state.bridgeWin));
  }

  function toggleOpen(force) {
    ensureHostMounted();
    const nextOpen = typeof force === 'boolean' ? force : !state.open;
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

  function igsSwitchNode(id, checked, label, note = '') {
    return h('label', { className: 'igs-switch' },
      h('input', { id, type: 'checkbox', checked: Boolean(checked) }),
      h('i'),
      h('span', null, label),
      note ? h('span', { className: 'igs-switch-note' }, note) : null,
    );
  }

  function artistOptionNodes(artists, selectedName, selectedId, emptyLabel = '使用全局画师') {
    const out = [h('option', { value: '' }, emptyLabel)];
    for (const a of artists || []) {
      const sel = (selectedId !== null && selectedId !== undefined && Number(selectedId) === Number(a.id))
        || (selectedName && selectedName === a.name);
      out.push(h('option', { value: `${a.id}::${a.name}`, selected: Boolean(sel) }, a.name));
    }
    return out;
  }

  function modelOptionNodes(models, selected) {
    const out = [h('option', { value: '' }, '跟随默认模型')];
    for (const m of models || []) {
      out.push(h('option', { value: m, selected: selected === m }, m));
    }
    return out;
  }

  function sizeOptionNodes(sizes, selected) {
    const all = Array.from(new Set([...(sizes || []), ...(selected ? [selected] : [])]));
    return all.map((s) => h('option', { value: s, selected: selected === s }, s));
  }

  function renderDrawerBody() {
    const d = state.data;
    if (!d) {
      return h('div', { className: 'igs-source-filter', style: { textAlign: 'center', padding: '24px 16px' } },
        h('div', { className: 'igs-source-filter-title' }, state.bridgeWin ? '正在同步故事月台数据…' : '等待连接故事月台'),
        h('div', { className: 'igs-source-filter-note' }, '请确认已启用「故事月台」插件并在侧栏打开一次建立连接。'),
        h('div', null, h('button', { className: 'igs-settings-action is-active', 'data-retry': '1', type: 'button' }, '重新连接')),
      );
    }
    if (state.module === 'tts') {
      return h('div', { className: 'igs-source-filter' },
        h('div', { className: 'igs-source-filter-title' }, '语音朗读（TTS）'),
        h('div', { className: 'igs-source-filter-note' }, '即将推出'),
      );
    }

    const cfg = d.config || d.globalConfig || {};
    if (state.cgTab === 'control') {
      const ov = cfg.overrides || { cg: {}, nsfwCg: {}, waitCg: {} };
      const saveTitle = d.activeSave ? `当前存档 · ${d.activeSave}` : '当前存档';
      const kinds = [['cg', '日常剧情 CG'], ['nsfwCg', '亲密剧情 CG'], ['waitCg', '过场等待 CG']];
      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title', title: saveTitle }, saveTitle),
            h('span', { className: 'igs-source-filter-note' }, d.nai?.installed ? '已就绪' : '未连接'),
          ),
          igsSwitchNode('mEnabled', cfg.enabled, '本存档开启自动剧情 CG'),
          h('div', { className: 'igs-stats-hero-actions' },
            h('button', { className: 'igs-settings-action is-active', 'data-quick': 'drawFloor', type: 'button' }, '为本楼补画 CG'),
            h('button', { className: 'igs-settings-action', 'data-quick': 'drawWait', type: 'button' }, '画一张过场图'),
          ),
        ),
        h('div', { className: 'igs-section-label' }, h('span', null, '全局生图设置')),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, '触发频率与张数'),
          igsSwitchNode('mDefaultNewSave', cfg.defaultNewSaveEnabled, '新开存档默认开启自动剧情 CG'),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            igsSwitchNode('mInterlude', cfg.interludeEnabled, '日常过场出图'),
            igsSwitchNode('mNsfw', cfg.nsfwEnabled, '亲密剧情出图'),
          ),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '日常概率（%）'), h('input', { id: 'mProb', type: 'number', min: 0, max: 100, value: Number(cfg.interludeProbability ?? 100) })),
            h('label', { className: 'igs-settings-field' }, h('span', null, '日常每楼张数'), h('input', { id: 'mMax', type: 'number', min: 1, max: 16, value: Number(cfg.interludeMaxCount ?? 1) })),
            h('label', { className: 'igs-settings-field' }, h('span', null, '亲密每楼张数'), h('input', { id: 'mNsfwCount', type: 'number', min: 1, max: 16, value: Number(cfg.nsfwCount ?? 1) })),
            h('label', { className: 'igs-settings-field' }, h('span', null, '最少字数门槛'), h('input', { id: 'mMinChars', type: 'number', min: 0, max: 2000, value: Number(cfg.minBodyChars ?? 50) })),
          ),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('button', { id: 'mSaveCtrlNums', className: 'igs-settings-action is-active', type: 'button' }, '保存数值'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '画师与模型'),
            h('button', { className: 'igs-review-link is-primary', 'data-jump-tab': 'connect', type: 'button' }, '连接与参数设置'),
          ),
          h('label', { className: 'igs-settings-field' },
            h('span', null, '全局画师串'),
            h('select', { id: 'mGlobalArtist' }, artistOptionNodes(d.nai?.artists, '', d.nai?.defaultArtistId, '不使用画师串')),
          ),
          igsSwitchNode('mPart', cfg.partitionEnabled, '分区画师串与模型'),
          h('div', { id: 'mPartList', className: 'igs-fold-list', hidden: !cfg.partitionEnabled },
            kinds.map(([k, title]) => {
              const row = ov[k] || {};
              const isOpen = Boolean(state.openFolds[k]);
              return h('div', { className: `igs-fold-card${isOpen ? ' is-open' : ''}`, 'data-fold': k },
                h('button', { className: 'igs-fold-head', 'data-fold-toggle': k, type: 'button', 'aria-expanded': isOpen ? 'true' : 'false' },
                  h('span', null, title),
                  h('span', { className: 'igs-switch-note' }, row.artistName || '跟随全局'),
                ),
                h('div', { className: 'igs-adv-body', hidden: !isOpen },
                  h('label', { className: 'igs-settings-field' },
                    h('span', null, '画师串'),
                    h('select', { 'data-ov-artist': k }, artistOptionNodes(d.nai?.artists, row.artistName, row.artistId, '使用全局画师')),
                  ),
                  h('div', { className: 'igs-source-filter-grid is-wide' },
                    h('label', { className: 'igs-settings-field' }, h('span', null, '模型'), h('select', { 'data-ov-model': k }, modelOptionNodes(d.models, row.model))),
                    h('label', { className: 'igs-settings-field' }, h('span', null, '尺寸'), h('select', { 'data-ov-size': k }, sizeOptionNodes(d.sizes, row.size || '1216x832'))),
                  ),
                ),
              );
            }),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, '构图方案、等待图与重绘'),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' },
              h('span', null, '构图方案'),
              h('select', { id: 'mScheme' },
                h('option', { value: 'standard', selected: cfg.scheme === 'standard' }, '标准方案'),
                h('option', { value: 'lively', selected: cfg.scheme === 'lively' }, '灵动方案'),
              ),
            ),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '灵动偏向'),
              h('select', { id: 'mSubj' },
                h('option', { value: 'character', selected: cfg.cgSubject === 'character' }, '偏向角色'),
                h('option', { value: 'user', selected: cfg.cgSubject === 'user' }, '偏向主角'),
              ),
            ),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '重绘模型'),
              h('select', { id: 'mConsModel' }, (d.consistencyModels || []).map((m) => h('option', { value: m.id, selected: cfg.consistencyModel === m.id }, m.label))),
            ),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '重绘强度'),
              h('input', { id: 'mConsStr', type: 'number', step: '0.05', min: '0.1', max: '1', value: Number(cfg.consistencyStrength ?? 0.6) }),
            ),
          ),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            igsSwitchNode('mWaitOn', cfg.waitCg?.enabled, '开启过场等待图'),
            h('label', { className: 'igs-settings-field' },
              h('select', { id: 'mWaitWv' }, (d.worldviews || []).map((w) => h('option', { value: w.id, selected: cfg.waitCg?.worldview === w.id }, w.label))),
            ),
          ),
          igsSwitchNode('mAutoAdopt', cfg.autoAdoptNewOutfits, '剧情新衣服自动收入固定衣柜'),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('button', { id: 'mSaveConsStr', className: 'igs-settings-action is-active', type: 'button' }, '保存重绘强度'),
          ),
        ),
      );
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
      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, 'NovelAI 接口与连通'),
            h('span', { className: 'igs-source-filter-note' }, keySummary),
          ),
          h('label', { className: 'igs-settings-field' },
            h('span', { className: 'igs-field-head-row' },
              h('span', null, '接口地址'),
              h('button', { id: 'mFillOfficialUrl', className: 'igs-review-link is-primary', type: 'button' }, '填入官方地址'),
            ),
            h('input', { id: 'mNaiBaseUrl', value: nai.baseUrl || 'https://image.novelai.net', placeholder: 'https://image.novelai.net' }),
          ),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '网络代理'), h('input', { id: 'mNaiProxy', value: nai.proxy || '', placeholder: '留空直连' })),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '响应解码'),
              h('select', { id: 'mNaiDecode' }, [['auto', '自动识别'], ['json', 'JSON'], ['zip', 'ZIP']].map(([v, label]) => h('option', { value: v, selected: (nai.decode || 'auto') === v }, label))),
            ),
          ),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('div', { className: 'igs-inline-actions' },
              h('button', { id: 'mSaveConnectEndpoint', className: 'igs-settings-action', type: 'button' }, '保存地址'),
              h('button', { id: 'mProbeNai', className: 'igs-settings-action is-active', type: 'button' }, probe?.loading ? '探测中…' : '测连通与查额度'),
            ),
          ),
          probe && !probe.loading ? h('div', { className: `igs-settings-result${probe.ok ? '' : ' is-error'}` },
            h('div', { className: 'igs-settings-result-main' }, probe.summary || (probe.ok ? '连接正常' : '连接失败')),
            probe.detail ? h('div', null, probe.detail) : null,
          ) : null,
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, '默认生图参数'),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '默认模型'), h('select', { id: 'mNaiDefModel' }, (d.models || []).map((m) => h('option', { value: m, selected: nai.defaultModel === m }, m)))),
            h('label', { className: 'igs-settings-field' }, h('span', null, '默认采样器'), h('select', { id: 'mNaiDefSampler' }, samplers.map((s) => h('option', { value: s, selected: (nai.defaultSampler || 'k_euler_ancestral') === s }, s)))),
          ),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '默认步数'), h('input', { id: 'mNaiDefSteps', type: 'number', min: 1, max: 50, value: Number(nai.defaultSteps ?? 28) })),
            h('label', { className: 'igs-settings-field' }, h('span', null, '引导强度'), h('input', { id: 'mNaiDefScale', type: 'number', step: '0.5', min: 1, max: 20, value: Number(nai.defaultScale ?? 5) })),
          ),
          igsSwitchNode('mNaiQuality', nai.qualityToggle !== false, '自动附加官方质量词'),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('button', { id: 'mSaveConnectParams', className: 'igs-settings-action is-active', type: 'button' }, '保存步数与引导'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, 'API Key'),
            nai.hasToken && !keys.length ? h('span', { className: 'igs-source-filter-note' }, nai.tokenMask) : null,
          ),
          keys.length
            ? h('div', { className: 'igs-edit-card' }, keys.map((k) => h('div', { className: 'igs-edit-row' },
                h('div', { className: 'igs-edit-main' },
                  h('b', null, k.label || '未命名', h('span', { className: 'igs-scope-tag' }, k.enabled === false ? '已停用' : '启用中')),
                  h('span', null, k.mask || ''),
                ),
                h('div', { className: 'igs-edit-ops' },
                  h('button', { className: 'igs-settings-action', 'data-key-toggle': k.id, 'data-key-enabled': k.enabled === false ? '1' : '0', type: 'button' }, k.enabled === false ? '启用' : '停用'),
                  h('button', { className: 'igs-settings-action is-danger', 'data-key-del': k.id, type: 'button' }, '删除'),
                ),
              )))
            : (!nai.hasToken ? h('div', { className: 'igs-source-filter-note' }, '尚未添加 Key') : null),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '备注'), h('input', { id: 'mNewKeyLabel', placeholder: '主力账号' })),
            h('label', { className: 'igs-settings-field' }, h('span', null, 'API Token'), h('input', { id: 'mNewKeyToken', type: 'password', autocomplete: 'off', placeholder: 'pst-...' })),
          ),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('button', { id: 'mAddKey', className: 'igs-settings-action is-active', type: 'button' }, '添加 Key'),
          ),
        ),
      );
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
      const curDefaultOutfit = curKey
        ? String((curScope === 'global' ? d.globalAssets : d.cardAssets)?.characterDefaultOutfits?.[curKey] || '')
        : '';
      const wardrobeNames = Array.from(new Set([
        ...Object.keys(d.cardAssets?.wardrobe || {}),
        ...Object.keys(d.globalAssets?.wardrobe || {}),
        ...(curDefaultOutfit ? [curDefaultOutfit] : []),
      ]));
      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '角色外貌'),
            h('div', { className: 'igs-text-links' },
              h('button', { id: 'mNewChar', className: 'igs-review-link is-primary', type: 'button' }, '新建'),
              h('span', null, '·'),
              h('button', { id: 'mImportIgs', className: 'igs-review-link', type: 'button' }, '导入'),
            ),
          ),
          h('div', { className: 'igs-segmented' },
            [['all', '全部'], ['card', '本卡'], ['global', '全局']].map(([v, lbl]) => h('button', { className: `igs-segmented-btn${filter === v ? ' is-active' : ''}`, 'data-dna-filter': v, type: 'button' }, lbl)),
          ),
          h('div', { className: 'igs-trait-row' },
            entries.length
              ? entries.map((item) => {
                  const isActive = item.key === curKey && item.scope === curScope;
                  const tag = item.both && filter === 'all' ? '本卡覆盖' : (item.scope === 'global' ? '全局' : '本卡');
                  return h('button', { className: `igs-trait-chip${isActive ? ' is-active' : ''}`, 'data-pick-char': item.key, 'data-pick-char-scope': item.scope, type: 'button' },
                    `${item.key}${item.isUser ? ' · 主角' : ''}`,
                    h('span', { className: 'igs-scope-tag' }, tag),
                  );
                })
              : h('span', { className: 'igs-source-filter-note' }, '暂无角色'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            curKey
              ? h('div', { className: 'igs-source-filter-title' }, curKey, h('span', { className: 'igs-scope-tag' }, curScope === 'global' ? '全局' : '本卡'))
              : h('div', { className: 'igs-source-filter-title' }, '新增角色'),
            curKey
              ? h('div', { className: 'igs-text-links' },
                  h('button', { id: 'mMoveCharScope', className: 'igs-review-link is-primary', 'data-from-scope': curScope, 'data-to-scope': curScope === 'global' ? 'card' : 'global', type: 'button' }, curScope === 'global' ? '移入本卡' : '设为全局'),
                  h('span', null, '·'),
                  h('button', { id: 'mDelChar', className: 'igs-review-link', style: { color: 'var(--igs-settings-danger)' }, 'data-del-scope': curScope, type: 'button' }, '删除'),
                )
              : h('div', { className: 'igs-segmented' },
                  h('button', { className: `igs-segmented-btn${saveScope === 'card' ? ' is-active' : ''}`, 'data-dna-save-scope': 'card', type: 'button' }, '本卡'),
                  h('button', { className: `igs-segmented-btn${saveScope === 'global' ? ' is-active' : ''}`, 'data-dna-save-scope': 'global', type: 'button' }, '全局'),
                ),
          ),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '角色名'), h('input', { id: 'mDnaName', value: curKey, placeholder: '如：林见微' })),
            h('label', { className: 'igs-settings-field' }, h('span', null, '别名'), h('input', { id: 'mDnaAlias', value: (activeItem?.aliases || []).join(', ') })),
          ),
          h('div', { className: 'igs-source-filter-grid is-wide' },
            h('label', { className: 'igs-settings-field' }, h('span', null, '稳定性格'), h('input', { id: 'mDnaPers', value: cur.personality || '' })),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '默认穿着'),
              h('select', { id: 'mDnaDefaultOutfit' },
                h('option', { value: '', selected: !curDefaultOutfit }, '不指定'),
                wardrobeNames.map((n) => h('option', { value: n, selected: n === curDefaultOutfit }, n)),
              ),
            ),
          ),
          igsSwitchNode('mDnaUser', Boolean(activeItem?.isUser), '设为主角'),
          [['full_body', '全身外貌'], ['half_body', '半身外貌'], ['portrait', '头像外貌']].map(([v, lbl]) => h('div', { className: 'igs-settings-field' },
            h('span', null, lbl),
            h('textarea', { 'data-dna-subj': v, rows: 2, value: views[v]?.subject || '' }),
            h('input', { 'data-dna-neg': v, value: views[v]?.negative || '', placeholder: '排除项' }),
          )),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('div', { className: 'igs-inline-actions' },
              curKey
                ? [
                    h('button', { id: 'mResetDna', className: 'igs-settings-action', type: 'button' }, '取消修改'),
                    h('button', { id: 'mSaveDna', className: 'igs-settings-action is-active', type: 'button' }, '保存修改'),
                  ]
                : [
                    h('button', { id: 'mCancelNewChar', className: 'igs-settings-action', type: 'button' }, '取消'),
                    h('button', { id: 'mSaveDna', className: 'igs-settings-action is-active', type: 'button' }, '添加角色'),
                  ],
            ),
          ),
        ),
      );
    }

    function renderWardrobeWallNode(d) {
      const filter = state.wardrobeFilter === 'global' ? 'global' : 'card';
      const srcMap = (filter === 'global' ? d.globalAssets?.wardrobe : d.cardAssets?.wardrobe) || {};
      const q = String(state.wardrobeSearch || '').trim().toLowerCase();
      const outfits = [];
      for (const [name, entry] of Object.entries(srcMap)) {
        const row = {
          name: String(entry?.name || name).trim(),
          prompt: String(entry?.prompt ?? entry?.description ?? '').trim(),
          promptHalfBody: String(entry?.promptHalfBody ?? entry?.descriptionHalfBody ?? '').trim(),
          _scope: filter,
        };
        if (q && !row.name.toLowerCase().includes(q) && !row.prompt.toLowerCase().includes(q)) continue;
        outfits.push(row);
      }
      const activeName = state.editingOutfit && state.editingOutfit.origScope === filter && !state.creatingOutfit
        ? state.editingOutfit.origName
        : '';
      if (!outfits.length) {
        return h('div', { className: 'igs-source-filter-note' }, q ? '没有匹配的衣装' : '暂无衣装，点右上角 + 添加');
      }
      return h('div', { className: 'igs-wardrobe-wall' }, outfits.map((o) => h('button', {
        className: `igs-wardrobe-chip${o.name === activeName ? ' is-active' : ''}`,
        'data-pick-o': o.name,
        'data-pick-scope': o._scope,
        type: 'button',
      }, o.name)));
    }

    if (state.cgTab === 'wardrobe') {
      const filter = state.wardrobeFilter === 'global' ? 'global' : 'card';
      const pending = (d.candidates || []).filter((c) => c.status === 'pending');
      const saveScope = state.outfitEditScope === 'global' ? 'global' : 'card';
      const editing = state.editingOutfit;
      const creating = Boolean(state.creatingOutfit);

      return h('div', { className: 'igs-settings-grid' },
        pending.length ? h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, `待确认服装词（${pending.length}）`),
          h('div', { className: 'igs-edit-card' }, pending.map((c) => h('div', { className: 'igs-edit-row' },
            h('div', { className: 'igs-edit-main' },
              h('b', null, c.name, c.characterKey ? h('span', { className: 'igs-scope-tag' }, c.characterKey) : null),
              h('span', null, c.description),
            ),
            h('div', { className: 'igs-edit-ops' },
              h('button', { className: 'igs-settings-action is-active', 'data-cand-adopt': c.id, type: 'button' }, '收入'),
              h('button', { className: 'igs-settings-action', 'data-cand-discard': c.id, type: 'button' }, '忽略'),
            ),
          ))),
        ) : null,
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '衣柜提示词'),
            h('div', { className: 'igs-wardrobe-head-ops' },
              h('div', { className: 'igs-segmented' },
                [['card', '本卡'], ['global', '全局']].map(([v, lbl]) => h('button', {
                  className: `igs-segmented-btn${filter === v ? ' is-active' : ''}`,
                  'data-wardrobe-filter': v,
                  type: 'button',
                }, lbl)),
              ),
              h('button', {
                id: 'mToggleWardrobeSearch',
                className: `igs-icon-btn${state.wardrobeSearchOpen ? ' is-active' : ''}`,
                type: 'button',
                title: '搜索衣装',
                'aria-label': '搜索衣装',
              }, makeSearchSvg()),
              h('button', {
                id: 'mToggleAddOutfit',
                className: `igs-icon-btn${creating ? ' is-active' : ''}`,
                type: 'button',
                title: '新增衣装',
                'aria-label': '新增衣装',
              }, makePlusSvg()),
            ),
          ),
          state.wardrobeSearchOpen
            ? h('input', { id: 'mWardrobeSearch', className: 'igs-wardrobe-search', value: state.wardrobeSearch || '', placeholder: '输入衣装名筛选…' })
            : null,
          h('div', { id: 'mWardrobeChipWall' }, renderWardrobeWallNode(d)),
        ),
        creating ? h('div', { id: 'mWardrobeInlinePanel', className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '新增衣装'),
            h('div', { className: 'igs-segmented' },
              h('button', { className: `igs-segmented-btn${saveScope === 'card' ? ' is-active' : ''}`, 'data-outfit-save-scope': 'card', type: 'button' }, '本卡'),
              h('button', { className: `igs-segmented-btn${saveScope === 'global' ? ' is-active' : ''}`, 'data-outfit-save-scope': 'global', type: 'button' }, '全局'),
            ),
          ),
          h('label', { className: 'igs-settings-field' }, h('span', null, '衣装名称'), h('input', { id: 'mOwName', placeholder: '冬日大衣' })),
          h('label', { className: 'igs-settings-field' }, h('span', null, '完整衣装'), h('textarea', { id: 'mOwDesc', rows: 3 })),
          h('label', { className: 'igs-settings-field' }, h('span', null, '半身衣装'), h('textarea', { id: 'mOwHalf', rows: 2 })),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('div', { className: 'igs-inline-actions' },
              h('button', { id: 'mCancelAddOutfit', className: 'igs-settings-action', type: 'button' }, '取消'),
              h('button', { id: 'mSaveOutfit', className: 'igs-settings-action is-active', type: 'button' }, '添加衣装'),
            ),
          ),
        ) : null,
        !creating && editing ? h('div', { id: 'mWardrobeInlinePanel', className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, editing.origName),
            h('div', { className: 'igs-text-links' },
              h('button', {
                className: 'igs-review-link is-primary',
                'data-move-o': editing.origName,
                'data-from-scope': editing.origScope,
                'data-to-scope': editing.origScope === 'global' ? 'card' : 'global',
                type: 'button',
              }, editing.origScope === 'global' ? '移入本卡' : '设为全局'),
              h('span', null, '·'),
              h('button', {
                className: 'igs-review-link is-danger',
                'data-del-o': editing.origName,
                'data-del-scope': editing.origScope,
                type: 'button',
              }, '删除'),
            ),
          ),
          h('label', { className: 'igs-settings-field' }, h('span', null, '衣装名称'), h('input', { id: 'mEditOwName', value: editing.name || '' })),
          h('label', { className: 'igs-settings-field' }, h('span', null, '完整衣装'), h('textarea', { id: 'mEditOwDesc', rows: 4, value: editing.description || '' })),
          h('label', { className: 'igs-settings-field' }, h('span', null, '半身衣装'), h('textarea', { id: 'mEditOwHalf', rows: 2, value: editing.descriptionHalfBody || '' })),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('div', { className: 'igs-inline-actions' },
              h('button', { id: 'mCancelEditOutfit', className: 'igs-settings-action', type: 'button' }, '收起'),
              h('button', { id: 'mSaveEditOutfit', className: 'igs-settings-action is-active', type: 'button' }, '保存修改'),
            ),
          ),
        ) : null,
      );
    }

    if (state.cgTab === 'gallery') {
      const list = d.gallery || [];
      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, 'CG 库'),
          list.length
            ? h('div', { className: 'igs-image-cg-grid' }, list.map((g) => h('div', { className: 'igs-image-cg-tile' },
                h('img', { 'data-g-thumb': g.id, alt: g.analysis || 'CG' }),
                h('div', { className: 'igs-image-cg-title' }, g.analysis || '剧情画面'),
                h('div', { className: 'igs-image-cg-ops' },
                  h('button', { 'data-g-reroll': g.id, type: 'button' }, '重画'),
                  h('button', { className: 'is-danger', 'data-g-del': g.id, type: 'button' }, '删除'),
                ),
              )))
            : h('div', { className: 'igs-source-filter-note' }, '暂无 CG'),
        ),
      );
    }

    const logs = d.logs || [];
    return h('div', { className: 'igs-settings-grid' },
      h('div', { className: 'igs-source-filter' },
        h('div', { className: 'igs-source-filter-title' }, '提示词补充'),
        h('label', { className: 'igs-settings-field' }, h('span', null, '亲密温和附加词'), h('textarea', { id: 'mNsfwExtra', rows: 2, value: cfg.nsfwExtra || '' })),
        h('label', { className: 'igs-settings-field' }, h('span', null, '写词补充要求'), h('textarea', { id: 'mAppendix', rows: 2, value: cfg.customSystemAppendix || '' })),
        h('div', { className: 'igs-settings-row' },
          h('span'),
          h('button', { id: 'mSavePresets', className: 'igs-settings-action is-active', type: 'button' }, '保存补充词'),
        ),
      ),
      h('div', { className: 'igs-source-filter' },
        h('div', { className: 'igs-source-filter-title' }, '生图日志'),
        logs.length
          ? h('div', { className: 'igs-image-log-list' }, logs.slice(0, 20).map((l) => h('div', { className: 'igs-image-log-item' },
              h('div', null, l.message || ''),
              h('div', { className: 'igs-image-log-time' }, String(l.time || '').replace('T', ' ').slice(0, 19)),
            )))
          : h('div', { className: 'igs-source-filter-note' }, '暂无日志'),
      ),
    );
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
      const saves = state.data.saves || [];
      setNodeChildren(sel, saves.length
        ? saves.map((s) => h('option', { value: s.saveName, selected: s.saveName === state.data.activeSave }, s.saveName))
        : [h('option', { value: '' }, '无周目')]);
    }
    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.mod === state.module));
    const subNav = shadowRoot.getElementById('spSubNav');
    if (subNav) subNav.hidden = state.module !== 'cg';
    shadowRoot.querySelectorAll('.igs-page-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === state.cgTab));
    const body = shadowRoot.getElementById('spBody');
    const scroller = shadowRoot.querySelector('.igs-settings-content');
    const prevScroll = scroller ? scroller.scrollTop : 0;
    if (body) {
      setNodeChildren(body, renderDrawerBody());
      if (state.module === 'cg' && state.cgTab === 'gallery') hydrateDrawerThumbs();
    }
    if (scroller && prevScroll > 0) scroller.scrollTop = prevScroll;
  }

  const SHADOW_CSS = `
        :host { --igs-settings-shell-bg:#FAF6EE; --igs-settings-panel:#F3EFE4; --igs-settings-surface:#F1ECE0; --igs-settings-field:#E9E3D3; --igs-settings-highlight:#E1DAC7; --igs-settings-raised:#FDFBF6; --igs-settings-paper:#EAE4D4; --igs-settings-line:rgba(118,141,113,.14); --igs-settings-line-strong:rgba(118,141,113,.28); --igs-settings-ink:#232623; --igs-settings-ink-2:#353835; --igs-settings-ink-3:#788078; --igs-settings-ink-4:#969E95; --igs-settings-accent:#768D71; --igs-settings-on-accent:#fff; --igs-settings-knob:#FDFBF6; --igs-settings-danger:#A64632; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; }
        * { box-sizing:border-box; box-shadow:none !important; }
        [hidden] { display:none !important; }
        .sp-fab { position:fixed; right:14px; bottom:calc(56px + env(safe-area-inset-bottom, 0px)); z-index:2; pointer-events:auto; display:inline-flex; align-items:center; gap:5px; border:0; background:var(--igs-settings-raised); color:var(--igs-settings-ink); border-radius:999px; padding:5px 11px; font:inherit; font-size:11.5px; font-weight:500; line-height:1.35; cursor:pointer; touch-action:none; -webkit-tap-highlight-color:transparent; }
        .sp-fab-dot { width:6px; height:6px; border-radius:50%; background:var(--igs-settings-ink-4); flex-shrink:0; }
        .sp-fab-dot.is-online { background:var(--igs-settings-accent); }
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
        .igs-settings-content { flex:1; min-width:0; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:4px 14px 48px; }
        .igs-page-tabs { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:2px; margin:0 0 12px; padding:3px; border:0; border-radius:999px; background:var(--igs-settings-field); }
        .igs-page-tab { height:28px; padding:0 4px; border:0; border-radius:999px; background:transparent; color:var(--igs-settings-ink-3); font:inherit; font-size:12px; text-align:center; white-space:nowrap; cursor:pointer; }
        .igs-page-tab.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-settings-grid { display:flex; flex-direction:column; gap:12px; }
        .igs-section-label { display:flex; align-items:center; justify-content:space-between; padding:4px 4px 0; font-size:11.5px; font-weight:600; letter-spacing:.04em; color:var(--igs-settings-ink-3); }
        .igs-source-filter { padding:14px 15px; border:0; border-radius:6px; background:var(--igs-settings-surface); display:flex; flex-direction:column; gap:11px; }
        .igs-source-filter-head { display:flex; align-items:center; justify-content:space-between; flex-wrap:nowrap; gap:6px 8px; min-width:0; }
        .igs-source-filter-title { font-size:13px; font-weight:600; letter-spacing:.04em; color:var(--igs-settings-ink); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .igs-source-filter-note { font-size:11.5px; color:var(--igs-settings-ink-4); flex-shrink:0; word-break:break-word; }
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
        .igs-review-link.is-danger { color:var(--igs-settings-danger); }
        .igs-wardrobe-head-ops { display:inline-flex; align-items:center; gap:6px; flex-shrink:0; }
        .igs-icon-btn { width:30px; height:30px; padding:0; border:0; border-radius:999px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; }
        .igs-icon-btn.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .igs-wardrobe-wall { display:flex; flex-wrap:wrap; gap:8px; }
        .igs-wardrobe-chip { height:32px; padding:0 12px; border:0; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink); font:inherit; font-size:12.5px; font-weight:500; cursor:pointer; display:inline-flex; align-items:center; max-width:100%; }
        .igs-wardrobe-chip.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .igs-wardrobe-search { width:100%; border:0; outline:none; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink); font:inherit; font-size:12.5px; line-height:1.45; padding:8px 10px; }
        .igs-wardrobe-search:focus { background:var(--igs-settings-raised); }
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
        .igs-fold-list { display:flex; flex-direction:column; gap:10px; }
        .igs-fold-card, details.igs-settings-advanced { display:block; border:0; border-radius:6px; background:var(--igs-settings-field); }
        .igs-fold-card.is-open, details.igs-settings-advanced[open] { padding-bottom:12px; }
        .igs-fold-head, details.igs-settings-advanced > summary { width:100%; border:0; background:transparent; display:flex; align-items:center; gap:8px; padding:9px 12px; font:inherit; font-size:12.5px; font-weight:500; color:var(--igs-settings-ink-2); text-align:left; cursor:pointer; list-style:none; }
        details.igs-settings-advanced > summary::-webkit-details-marker { display:none; }
        .igs-fold-head::after, details.igs-settings-advanced > summary::after { content:""; flex-shrink:0; width:6px; height:6px; margin-left:6px; border-right:1.5px solid var(--igs-settings-ink-3); border-bottom:1.5px solid var(--igs-settings-ink-3); transform:rotate(-45deg); transition:transform .15s; }
        .igs-fold-card.is-open > .igs-fold-head::after, details.igs-settings-advanced[open] > summary::after { transform:rotate(45deg); }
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
        .igs-edit-card .igs-settings-action.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .igs-inline-actions { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
        .igs-inline-editor { display:flex; flex-direction:column; gap:10px; padding:2px 0; }
        .igs-inline-editor .igs-settings-field input, .igs-inline-editor .igs-settings-field select, .igs-inline-editor .igs-settings-field textarea, .igs-inline-editor .igs-switch, .igs-inline-editor .igs-segmented { background:var(--igs-settings-surface); }
        .igs-inline-editor .igs-settings-field input:focus, .igs-inline-editor .igs-settings-field select:focus, .igs-inline-editor .igs-settings-field textarea:focus { background:var(--igs-settings-raised); }
        .igs-inline-editor .igs-switch:has(input:checked) { background:var(--igs-settings-highlight); }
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
  `;

  function readFabPos() {
    let raw = null;
    try { if (typeof GM_getValue === 'function') raw = GM_getValue(FAB_POS_KEY, null); } catch { /* ignore */ }
    if (!raw) {
      try { raw = localStorage.getItem(FAB_POS_KEY); } catch { /* ignore */ }
    }
    if (!raw) return null;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return null; }
    }
    return typeof raw === 'object' ? raw : null;
  }

  function writeFabPos(pos) {
    const str = JSON.stringify(pos);
    try { if (typeof GM_setValue === 'function') GM_setValue(FAB_POS_KEY, str); } catch { /* ignore */ }
    try { localStorage.setItem(FAB_POS_KEY, str); } catch { /* ignore */ }
  }

  function makeFabDraggable(el) {
    if (!el) return;
    const saved = readFabPos();
    if (saved && typeof saved.right === 'number' && typeof saved.bottom === 'number') {
      el.style.right = `${Math.max(8, Math.min(window.innerWidth - 72, saved.right))}px`;
      el.style.bottom = `${Math.max(12, Math.min(window.innerHeight - 44, saved.bottom))}px`;
    }
    let startX = 0; let startY = 0; let origRight = 0; let origBottom = 0; let moved = false;
    el.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      startY = e.clientY;
      const rect = el.getBoundingClientRect();
      origRight = window.innerWidth - rect.right;
      origBottom = window.innerHeight - rect.bottom;
      moved = false;
      try { el.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      if (!startX && !startY) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
      if (!moved) return;
      el.style.right = `${Math.max(8, Math.min(window.innerWidth - 72, origRight - dx))}px`;
      el.style.bottom = `${Math.max(12, Math.min(window.innerHeight - 44, origBottom - dy))}px`;
    });
    el.addEventListener('pointerup', () => {
      if (moved) {
        const rect = el.getBoundingClientRect();
        writeFabPos({
          right: Math.round(window.innerWidth - rect.right),
          bottom: Math.round(window.innerHeight - rect.bottom),
        });
        el._justDragged = true;
        setTimeout(() => { el._justDragged = false; }, 120);
      }
      startX = 0;
      startY = 0;
    });
  }

  function mountUi() {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.setAttribute('data-ag-rewrite-ignore', '1');
    applyHostStyles();
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_CSS;

    const fabNode = h('button', { id: 'spFab', className: 'sp-fab', type: 'button' },
      h('span', { id: 'spFabDot', className: 'sp-fab-dot' }),
      h('span', null, '月台'),
    );

    const backdropNode = h('div', { id: 'spBackdrop', className: 'sp-backdrop' },
      h('div', { id: 'spSheet', className: 'igs-settings-shell', 'data-igs-nav': 'closed' },
        h('div', { className: 'igs-settings-head' },
          h('button', { id: 'spNavBtn', type: 'button', className: 'igs-settings-nav-toggle', 'aria-label': '分类菜单' }, h('i')),
          h('button', { id: 'spTitleBtn', type: 'button', className: 'igs-title-btn' },
            h('span', { className: 'igs-settings-title' }, '故事月台'),
          ),
          h('div', { style: { flex: '1' } }),
          h('select', { id: 'spSaveSel', className: 'sp-head-sel', style: 'flex:0 1 124px;min-width:68px;max-width:124px;height:30px;padding:0 8px;font-size:12px;' }),
          h('div', { className: 'igs-skin-wrap' },
            h('button', { id: 'spSkinBtn', className: 'igs-skin-btn', type: 'button', title: '切换皮肤' },
              h('span', { id: 'spSkinDot', className: 'igs-skin-dot' }),
            ),
            h('div', { id: 'spSkinMenu', className: 'igs-skin-menu', hidden: true }),
          ),
          h('button', { id: 'spClose', className: 'igs-settings-close', type: 'button', 'aria-label': '关闭' }, makeCloseSvg()),
        ),
        h('div', { className: 'igs-settings-main' },
          h('nav', { className: 'igs-settings-nav' },
            h('div', { className: 'igs-settings-nav-group' }, '平行模块'),
            h('button', { className: 'igs-settings-nav-item is-active', 'data-mod': 'cg', type: 'button' }, '剧情 CG'),
            h('button', { className: 'igs-settings-nav-item', 'data-mod': 'tts', type: 'button' },
              h('span', null, '语音（TTS）'),
              h('span', { style: 'font-size:10px;opacity:.6;' }, '待开发'),
            ),
          ),
          h('div', { id: 'spNavMask', className: 'igs-settings-nav-mask' }),
          h('div', { className: 'igs-settings-content' },
            h('div', { id: 'spSubNav', className: 'igs-page-tabs' },
              [['control', '生图'], ['connect', '连接'], ['dna', '角色'], ['wardrobe', '衣柜'], ['gallery', 'CG库'], ['presets', '日志']].map(([tab, label], idx) =>
                h('button', { className: `igs-page-tab${idx === 0 ? ' is-active' : ''}`, 'data-tab': tab, type: 'button' }, label),
              ),
            ),
            h('div', { id: 'spBody' }),
          ),
        ),
      ),
    );

    const fileInput = h('input', { id: 'spFile', type: 'file', accept: '.json,application/json', hidden: true });
    const toastNode = h('div', { id: 'spToast', className: 'sp-toast', hidden: true });

    shadowRoot.appendChild(styleEl);
    shadowRoot.appendChild(fabNode);
    shadowRoot.appendChild(backdropNode);
    shadowRoot.appendChild(fileInput);
    shadowRoot.appendChild(toastNode);

    document.body.appendChild(hostEl);
    applyThemeVars();

    fabBtn = fabNode;
    drawerBackdrop = backdropNode;
    makeFabDraggable(fabBtn);
    syncFabVisibility();

    fabBtn.addEventListener('click', () => {
      if (fabBtn._justDragged) return;
      toggleOpen();
    });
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

    let saveQueue = Promise.resolve();
    let latestSaveSeq = 0;
    function enqueueSave(runner) {
      const mySeq = ++latestSaveSeq;
      const p = saveQueue.then(() => runner(mySeq));
      saveQueue = p.catch(() => {});
      return p;
    }

    shadowRoot.getElementById('spSaveSel').addEventListener('change', async (e) => {
      try {
        await saveQueue;
        state.data = await sendBridgeAction('getState', { saveName: e.target.value });
        state.selectedChar = '';
        state.creatingOutfit = false;
        state.editingOutfit = null;
        renderDrawer();
      } catch (err) { showToast(err.message); }
    });

    const q = (id) => shadowRoot.getElementById(id);

    function parseFiniteNum(el, label, min, max) {
      const raw = String(el?.value ?? '').trim();
      if (raw === '') throw new Error(`请填写${label}`);
      const val = Number(raw);
      if (!Number.isFinite(val) || (min !== undefined && val < min) || (max !== undefined && val > max)) {
        throw new Error(`${label}数值超出有效范围`);
      }
      return val;
    }

    function saveControlDiscreteNow(opts = {}) {
      if (!q('mEnabled')) return Promise.resolve();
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
      const patch = {
        globalArtistId: Number.isFinite(globalArtistId) ? globalArtistId : -1,
        enabled: Boolean(q('mEnabled')?.checked),
        defaultNewSaveEnabled: Boolean(q('mDefaultNewSave')?.checked),
        interludeEnabled: Boolean(q('mInterlude')?.checked),
        nsfwEnabled: Boolean(q('mNsfw')?.checked),
        partitionEnabled: Boolean(q('mPart')?.checked),
        overrides,
        scheme: q('mScheme')?.value || 'standard',
        cgSubject: q('mSubj')?.value || 'character',
        consistencyModel: q('mConsModel')?.value || 'nai-diffusion-5-full-inpainting',
        waitCg: { enabled: Boolean(q('mWaitOn')?.checked), mode: 'library', worldview: q('mWaitWv')?.value || 'modern' },
        autoAdoptNewOutfits: Boolean(q('mAutoAdopt')?.checked),
      };
      return enqueueSave(async (mySeq) => {
        const res = await sendBridgeAction('saveConfig', { saveName, scope: 'global', patch });
        if (mySeq === latestSaveSeq) {
          state.data = res;
          registerWithQrDock();
          if (opts.rerender && state.cgTab === 'control') {
            renderDrawer();
          } else {
            for (const k of ['cg', 'nsfwCg', 'waitCg']) {
              const noteEl = shadowRoot.querySelector(`.igs-fold-card[data-fold="${k}"] > .igs-fold-head .igs-switch-note`);
              if (noteEl) noteEl.textContent = overrides[k]?.artistName || '跟随全局';
            }
          }
        }
        if (!opts.silentToast) showToast('已保存');
      });
    }

    function saveControlPatchExplicit(patch, toastText = '已保存') {
      const saveName = state.data?.activeSave || '';
      return enqueueSave(async (mySeq) => {
        const res = await sendBridgeAction('saveConfig', { saveName, scope: 'global', patch });
        if (mySeq === latestSaveSeq) {
          state.data = res;
          registerWithQrDock();
        }
        if (toastText) showToast(toastText);
      });
    }

    function saveNaiPatchNow(patch, opts = {}) {
      const saveName = state.data?.activeSave || '';
      return enqueueSave(async (mySeq) => {
        const res = await sendBridgeAction('saveNaiConfig', { saveName, patch });
        if (mySeq === latestSaveSeq) {
          state.data = res;
          if (opts.rerender && state.cgTab === 'connect') renderDrawer();
        }
        if (!opts.silentToast) showToast(opts.toastText || (res.naiSaveResult?.refreshed ? '已保存并刷新' : '已保存'));
      });
    }

    function syncInlineOutfitDraftFromDom() {
      if (!state.editingOutfit) return;
      if (q('mEditOwName')) state.editingOutfit.name = q('mEditOwName').value;
      if (q('mEditOwDesc')) state.editingOutfit.description = q('mEditOwDesc').value;
      if (q('mEditOwHalf')) state.editingOutfit.descriptionHalfBody = q('mEditOwHalf').value;
    }

    function saveDnaNow() {
      if (!q('mDnaName')) return Promise.resolve();
      const key = q('mDnaName')?.value.trim();
      if (!key) {
        showToast('请填写角色名');
        return Promise.resolve();
      }
      const saveName = state.data?.activeSave || '';
      const isCreating = Boolean(state.creatingChar || !state.selectedChar);
      const prevKey = isCreating ? '' : state.selectedChar;
      const targetScope = isCreating ? (state.dnaEditScope || 'card') : (state.selectedCharScope || 'card');
      const views = {};
      for (const v of ['full_body', 'half_body', 'portrait']) {
        views[v] = {
          subject: shadowRoot.querySelector(`[data-dna-subj="${v}"]`)?.value.trim() || '',
          negative: shadowRoot.querySelector(`[data-dna-neg="${v}"]`)?.value.trim() || '',
        };
      }
      const aliases = (q('mDnaAlias')?.value || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      const payload = {
        views,
        aliases,
        personality: q('mDnaPers')?.value.trim() || '',
        defaultOutfit: q('mDnaDefaultOutfit')?.value || '',
        isUserCharacter: Boolean(q('mDnaUser')?.checked),
      };
      return enqueueSave(async (mySeq) => {
        const res = await sendBridgeAction('saveDna', {
          saveName,
          characterKey: key,
          previousCharacterKey: prevKey && prevKey !== key ? prevKey : undefined,
          scope: targetScope,
          payload,
        });
        if (mySeq === latestSaveSeq) {
          state.data = res;
          state.creatingChar = false;
          state.selectedChar = key;
          state.selectedCharScope = targetScope;
          if (state.cgTab === 'dna') renderDrawer();
        }
        showToast(isCreating
          ? (targetScope === 'global' ? '已添加至全局角色' : '已添加至本卡角色')
          : '已保存角色修改');
      });
    }

    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => {
      b.addEventListener('click', () => { state.module = b.dataset.mod; setNavOpen(false); renderDrawer(); });
    });
    shadowRoot.querySelectorAll('.igs-page-tab').forEach((b) => {
      b.addEventListener('click', () => { state.cgTab = b.dataset.tab; renderDrawer(); });
    });

    const spBody = shadowRoot.getElementById('spBody');
    spBody.addEventListener('input', (e) => {
      const el = e.target;
      if (el?.id === 'mWardrobeSearch' && state.data) {
        state.wardrobeSearch = el.value;
        const wallWrap = shadowRoot.getElementById('mWardrobeChipWall');
        if (wallWrap) {
          const filter = state.wardrobeFilter === 'global' ? 'global' : 'card';
          const srcMap = (filter === 'global' ? state.data.globalAssets?.wardrobe : state.data.cardAssets?.wardrobe) || {};
          const qText = String(state.wardrobeSearch || '').trim().toLowerCase();
          const outfits = [];
          for (const [name, entry] of Object.entries(srcMap)) {
            const row = {
              name: String(entry?.name || name).trim(),
              prompt: String(entry?.prompt ?? entry?.description ?? '').trim(),
              _scope: filter,
            };
            if (qText && !row.name.toLowerCase().includes(qText) && !row.prompt.toLowerCase().includes(qText)) continue;
            outfits.push(row);
          }
          const activeName = state.editingOutfit && state.editingOutfit.origScope === filter && !state.creatingOutfit
            ? state.editingOutfit.origName
            : '';
          setNodeChildren(
            wallWrap,
            outfits.length
              ? h('div', { className: 'igs-wardrobe-wall' }, outfits.map((o) => h('button', {
                  className: `igs-wardrobe-chip${o.name === activeName ? ' is-active' : ''}`,
                  'data-pick-o': o.name,
                  'data-pick-scope': o._scope,
                  type: 'button',
                }, o.name)))
              : h('div', { className: 'igs-source-filter-note' }, qText ? '没有匹配的衣装' : '暂无衣装，点右上角 + 添加'),
          );
        }
      }
    });
    spBody.addEventListener('toggle', (e) => {
      const det = e.target;
      if (det?.tagName === 'DETAILS' && det.dataset.fold) state.openFolds[det.dataset.fold] = det.open;
    }, true);

    // 统一保存规范（路线 B）：仅开关与下拉即时保存，所有键盘输入框显式点击「保存」落盘
    spBody.addEventListener('change', (e) => {
      const el = e.target;
      if (!el || !state.data) return;
      if (state.cgTab === 'control') {
        const isDiscreteCtrl = el.id === 'mGlobalArtist' || el.id === 'mEnabled' || el.id === 'mDefaultNewSave' || el.id === 'mInterlude' || el.id === 'mNsfw'
          || el.id === 'mPart' || el.id === 'mScheme' || el.id === 'mSubj' || el.id === 'mConsModel'
          || el.id === 'mWaitOn' || el.id === 'mWaitWv' || el.id === 'mAutoAdopt'
          || el.hasAttribute('data-ov-artist') || el.hasAttribute('data-ov-model') || el.hasAttribute('data-ov-size');
        if (isDiscreteCtrl) {
          if (el.id === 'mPart') {
            const listEl = q('mPartList');
            if (listEl) listEl.hidden = !el.checked;
          }
          saveControlDiscreteNow({
            fromGlobalArtist: el.id === 'mGlobalArtist',
            rerender: el.id === 'mGlobalArtist',
          }).catch((err) => showToast(err?.message || String(err)));
        }
        return;
      }
      if (state.cgTab === 'connect') {
        if (['mNaiDecode', 'mNaiDefModel', 'mNaiDefSampler', 'mNaiQuality'].includes(el.id)) {
          const patch = {};
          if (el.id === 'mNaiDecode') patch.decode = el.value;
          else if (el.id === 'mNaiDefModel') patch.defaultModel = el.value;
          else if (el.id === 'mNaiDefSampler') patch.defaultSampler = el.value;
          else if (el.id === 'mNaiQuality') patch.qualityToggle = Boolean(el.checked);
          saveNaiPatchNow(patch).catch((err) => showToast(err?.message || String(err)));
        }
      }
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
        if (t.dataset.foldToggle) {
          const key = t.dataset.foldToggle;
          const nextOpen = !state.openFolds[key];
          state.openFolds[key] = nextOpen;
          const card = t.closest('.igs-fold-card');
          if (card) {
            card.classList.toggle('is-open', nextOpen);
            t.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
            const body = card.querySelector('.igs-adv-body');
            if (body) body.hidden = !nextOpen;
          }
          return;
        }
        if (t.dataset.retry) {
          pingBridge();
          state.data = await sendBridgeAction('getState', {});
          renderDrawer();
          return;
        }
        if (t.dataset.quick === 'drawFloor') {
          await dispatchChatAction(`请使用 cg-director 为当前周目「${saveName}」的上一楼完整正文手动补画剧情 CG（加 --manual），收到 cgIds 后直接调用 present_story_cg 在对话内联展示（严禁贴本地路径链接）。`, '补画');
          return;
        }
        if (t.dataset.quick === 'drawWait') {
          await dispatchChatAction(`请为周目「${saveName}」生成一张过场等待 CG（先运行 cg-bridge.mjs wait-cg ${saveName} 再调 nai_generate），出图后直接调用 present_story_cg 在对话内联展示（严禁贴本地路径链接）。`, '过场图');
          return;
        }
        if (t.dataset.jumpTab) { state.cgTab = t.dataset.jumpTab; renderDrawer(); return; }
        if (t.id === 'mSaveCtrlNums') {
          const patch = {
            interludeProbability: parseFiniteNum(q('mProb'), '日常概率', 0, 100),
            interludeMaxCount: parseFiniteNum(q('mMax'), '日常每楼张数', 1, 16),
            nsfwCount: parseFiniteNum(q('mNsfwCount'), '亲密每楼张数', 1, 16),
            minBodyChars: parseFiniteNum(q('mMinChars'), '最少字数门槛', 0, 2000),
          };
          await saveControlPatchExplicit(patch, '已保存触发数值');
          return;
        }
        if (t.id === 'mSaveConsStr') {
          const consistencyStrength = parseFiniteNum(q('mConsStr'), '重绘强度', 0.1, 1);
          await saveControlPatchExplicit({ consistencyStrength }, '已保存重绘强度');
          return;
        }
        if (t.id === 'mFillOfficialUrl') {
          const inp = q('mNaiBaseUrl');
          if (inp) inp.value = 'https://image.novelai.net';
          await saveNaiPatchNow({ baseUrl: 'https://image.novelai.net' }, { toastText: '已填入并保存官方地址' });
          return;
        }
        if (t.id === 'mSaveConnectEndpoint') {
          const baseUrl = q('mNaiBaseUrl')?.value.trim() || '';
          if (!baseUrl) return showToast('请填写接口地址');
          const proxy = q('mNaiProxy')?.value.trim() || '';
          await saveNaiPatchNow({ baseUrl, proxy }, { toastText: '已保存接口与代理' });
          return;
        }
        if (t.id === 'mSaveConnectParams') {
          const defaultSteps = parseFiniteNum(q('mNaiDefSteps'), '默认步数', 1, 50);
          const defaultScale = parseFiniteNum(q('mNaiDefScale'), '引导强度', 1, 20);
          await saveNaiPatchNow({ defaultSteps, defaultScale }, { toastText: '已保存默认参数' });
          return;
        }
        if (t.id === 'mProbeNai') {
          await saveQueue;
          state.probeState = { loading: true };
          renderDrawer();
          const res = await sendBridgeAction('probeNai', {
            baseUrl: q('mNaiBaseUrl')?.value.trim() || state.data?.nai?.baseUrl || '',
            proxy: q('mNaiProxy')?.value.trim() || state.data?.nai?.proxy || '',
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
        if (t.id === 'mCancelNewChar') {
          state.creatingChar = false;
          renderDrawer();
          return;
        }
        if (t.id === 'mResetDna') {
          renderDrawer();
          showToast('已取消修改');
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
          await saveDnaNow();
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
          const nextFilter = t.dataset.wardrobeFilter === 'global' ? 'global' : 'card';
          state.wardrobeFilter = nextFilter;
          state.outfitEditScope = nextFilter;
          if (state.editingOutfit && state.editingOutfit.origScope !== nextFilter) {
            state.editingOutfit = null;
          }
          renderDrawer();
          return;
        }
        if (t.id === 'mToggleWardrobeSearch') {
          state.wardrobeSearchOpen = !state.wardrobeSearchOpen;
          if (!state.wardrobeSearchOpen) state.wardrobeSearch = '';
          renderDrawer();
          if (state.wardrobeSearchOpen) q('mWardrobeSearch')?.focus();
          return;
        }
        if (t.id === 'mToggleAddOutfit') {
          state.creatingOutfit = !state.creatingOutfit;
          if (state.creatingOutfit) {
            state.editingOutfit = null;
            state.outfitEditScope = state.wardrobeFilter === 'global' ? 'global' : 'card';
          }
          renderDrawer();
          if (state.creatingOutfit) {
            q('mWardrobeInlinePanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            q('mOwName')?.focus();
          }
          return;
        }
        if (t.id === 'mCancelAddOutfit') {
          state.creatingOutfit = false;
          renderDrawer();
          return;
        }
        if (t.dataset.pickO) {
          const pickScope = t.dataset.pickScope === 'global' ? 'global' : 'card';
          const pickName = t.dataset.pickO;
          if (state.editingOutfit && state.editingOutfit.origName === pickName && state.editingOutfit.origScope === pickScope && !state.creatingOutfit) {
            state.editingOutfit = null;
            renderDrawer();
            return;
          }
          const src = pickScope === 'global' ? state.data?.globalAssets : state.data?.cardAssets;
          const o = src?.wardrobe?.[pickName] || state.data?.assets?.wardrobe?.[pickName];
          if (!o) return;
          state.creatingOutfit = false;
          state.editingOutfit = {
            origName: o.name || pickName,
            origScope: pickScope,
            name: o.name || pickName,
            scope: pickScope,
            description: o.prompt ?? o.description ?? '',
            descriptionHalfBody: o.promptHalfBody ?? o.descriptionHalfBody ?? '',
          };
          renderDrawer();
          q('mWardrobeInlinePanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }
        if (t.dataset.outfitSaveScope) {
          state.outfitEditScope = t.dataset.outfitSaveScope === 'global' ? 'global' : 'card';
          renderDrawer();
          return;
        }
        if (t.dataset.moveO) {
          const fromScope = t.dataset.fromScope === 'global' ? 'global' : 'card';
          const toScope = t.dataset.toScope === 'global' ? 'global' : 'card';
          const movedName = t.dataset.moveO;
          state.data = await sendBridgeAction('moveOutfitScope', {
            saveName,
            outfitName: movedName,
            fromScope,
            toScope,
          });
          state.wardrobeFilter = toScope;
          state.outfitEditScope = toScope;
          const movedSrc = toScope === 'global' ? state.data?.globalAssets : state.data?.cardAssets;
          const movedItem = movedSrc?.wardrobe?.[movedName];
          state.editingOutfit = movedItem ? {
            origName: movedItem.name || movedName,
            origScope: toScope,
            name: movedItem.name || movedName,
            scope: toScope,
            description: movedItem.prompt ?? movedItem.description ?? '',
            descriptionHalfBody: movedItem.promptHalfBody ?? movedItem.descriptionHalfBody ?? '',
          } : null;
          renderDrawer();
          showToast(toScope === 'global' ? '已设为全局衣装' : '已移入本卡衣装');
          return;
        }
        if (t.id === 'mCancelEditOutfit') {
          state.editingOutfit = null;
          renderDrawer();
          return;
        }
        if (t.id === 'mSaveEditOutfit' && state.editingOutfit) {
          const orig = state.editingOutfit;
          const name = q('mEditOwName')?.value.trim() || '';
          if (!name) return showToast('请填写衣装名');
          const targetScope = orig.scope === 'global' ? 'global' : 'card';
          state.data = await sendBridgeAction('saveOutfit', {
            saveName,
            scope: targetScope,
            previousOutfitName: orig.origName,
            previousScope: orig.origScope,
            outfit: {
              name,
              description: q('mEditOwDesc')?.value.trim() || '',
              descriptionHalfBody: q('mEditOwHalf')?.value.trim() || '',
            },
          });
          state.wardrobeFilter = targetScope;
          state.editingOutfit = {
            origName: name,
            origScope: targetScope,
            name,
            scope: targetScope,
            description: q('mEditOwDesc')?.value.trim() || '',
            descriptionHalfBody: q('mEditOwHalf')?.value.trim() || '',
          };
          renderDrawer();
          showToast('已更新衣装');
          return;
        }
        if (t.dataset.delO) {
          const delScope = t.dataset.delScope === 'global' ? 'global' : 'card';
          state.editingOutfit = null;
          state.data = await sendBridgeAction('deleteOutfit', { saveName, outfitName: t.dataset.delO, scope: delScope });
          renderDrawer();
          showToast('已删除衣装');
          return;
        }
        if (t.id === 'mSaveOutfit') {
          const name = q('mOwName')?.value.trim();
          if (!name) return showToast('请填写衣装名');
          const targetScope = state.outfitEditScope === 'global' ? 'global' : 'card';
          state.data = await sendBridgeAction('saveOutfit', {
            saveName,
            scope: targetScope,
            outfit: { name, description: q('mOwDesc')?.value.trim() || '', descriptionHalfBody: q('mOwHalf')?.value.trim() || '' },
          });
          state.creatingOutfit = false;
          state.editingOutfit = null;
          state.wardrobeFilter = targetScope;
          renderDrawer();
          showToast(targetScope === 'global' ? '已添加至全局衣柜' : '已添加至本卡衣柜');
          return;
        }
        if (t.id === 'mSavePresets') {
          await saveControlPatchExplicit({
            nsfwExtra: q('mNsfwExtra')?.value.trim() || '',
            customSystemAppendix: q('mAppendix')?.value.trim() || '',
          }, '已保存提示词补充');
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
          if (!g?.imageBlock) return;
          const oldText = t.textContent;
          t.disabled = true;
          t.textContent = '重画中…';
          try {
            const res = await sendBridgeAction('rerollCg', { saveName, cgId: g.id }, 240000);
            if (res?.ok) {
              if (res.state) state.data = res.state;
              renderDrawer();
              showToast('重画完成');
            } else {
              showToast(res?.error || '重画失败');
            }
          } finally {
            t.disabled = false;
            t.textContent = oldText;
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
      syncFabVisibility();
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
    if (d.type === 'story-platform-inline-viewport-request' || (d.type === 'agy-cream-theme-request' && d.app === 'story-platform-inline')) {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) {
        inlineViewportTargets.add(event.source);
        broadcastInlineViewport(event.source);
      }
      if (d.type === 'story-platform-inline-viewport-request') return;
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
      syncFabVisibility();
      registerWithQrDock();
      return;
    }
    if (d.type === 'story-platform-sync') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) state.bridgeWin = event.source;
      const hadData = Boolean(state.data);
      const nextSig = (() => { try { return JSON.stringify(d.state); } catch { return String(Date.now()); } })();
      state.data = d.state;
      syncFabVisibility();
      registerWithQrDock();
      const activeEl = shadowRoot?.activeElement;
      const editingNow = Boolean(state.editingOutfit || state.creatingOutfit || state.wardrobeSearchOpen) || (activeEl && /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName));
      if (state.open && (!hadData || (nextSig !== state.lastSyncSig && !editingNow))) {
        state.lastSyncSig = nextSig;
        renderDrawer();
      } else {
        state.lastSyncSig = nextSig;
      }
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
  window.addEventListener('focus', () => {
    requestCreamTheme();
    scheduleViewportBroadcast();
  });
  window.addEventListener('resize', scheduleViewportBroadcast);
  try { window.visualViewport?.addEventListener('resize', scheduleViewportBroadcast); } catch { /* ignore */ }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      requestCreamTheme();
      scheduleViewportBroadcast();
    }
  });

  mountUi();
  if (PAGE_WIN.__AGY_CREAM_LATEST__ || window.__AGY_CREAM_LATEST__) {
    syncCreamMessage(PAGE_WIN.__AGY_CREAM_LATEST__ || window.__AGY_CREAM_LATEST__);
  }
  applyEffectiveSkin();
  syncFabVisibility();
  requestCreamTheme();
  registerWithQrDock();
  queryQrDockStatus();
  pingBridge();
  [500, 1400, 3000, 6000].forEach((ms) => setTimeout(() => {
    ensureHostMounted();
    syncFabVisibility();
    requestCreamTheme();
    broadcastInlineViewport();
    registerWithQrDock();
    queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
  }, ms));
  setInterval(() => {
    ensureHostMounted();
    syncFabVisibility();
    registerWithQrDock();
    if (!state.qrDockActive) queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
  }, 6000);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开故事月台', () => toggleOpen(true));
  }
})();
