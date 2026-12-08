// ==UserScript==
// @name         RP 中控胶囊
// @namespace    rp-studio-rp-core-capsule
// @version      0.2.1
// @description  Antigravity 网页端 RP 中控浮层，接入底部胶囊栏快速切换模块、角色卡分支与预设。
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/rp-core-capsule.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/rp-core-capsule.user.js
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @match        https://antigravity.google.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  if (window.__RP_CORE_CAPSULE_LOADED__) return;
  window.__RP_CORE_CAPSULE_LOADED__ = true;

  const PROTOCOL_VERSION = '1.0.0';
  const ACTION_TIMEOUT_MS = 15000;
  const DOCK_FALLBACK_DELAY_MS = 3000;
  const DOCK_HEARTBEAT_MS = 5000;

  const KEY_FAB_POS = 'rp_core_capsule_fab_pos_v1';
  const KEY_ACTIVE_TAB = 'rp_core_capsule_active_tab_v1';
  const KEY_SWITCH_SCOPE = 'rp_core_capsule_switch_scope_v1';
  const KEY_THEME_PREF = 'rp_core_capsule_theme_pref_v1';

  const MODULE_SWITCH_GROUP = [
    {
      key: 'igs_stage',
      label: 'igs-stage',
      desc: 'Galgame 演出舞台',
      pending: false,
      defaultValue: false,
    },
    {
      key: 'trpg_table',
      label: 'trpg-table',
      desc: '跑团骰盘与行动条',
      pending: false,
      defaultValue: false,
    },
    {
      key: 'shujuku',
      label: 'shujuku',
      desc: '酒馆数据库表格与记忆',
      pending: false,
      defaultValue: false,
    },
    {
      key: 'tianyin_phone',
      label: '天音小手机',
      desc: '私聊、群聊与动态',
      pending: true,
      defaultValue: false,
    },
  ];

  const WRITING_SWITCH_GROUP = [
    {
      key: 'takeover_status_and_choices',
      label: '隐藏正文状态栏与选项',
      desc: '正文保持纯叙事',
      pending: false,
      defaultValue: true,
    },
    {
      key: 'anti_ai_words',
      label: '去 AI 八股',
      desc: '启用禁词检查',
      pending: false,
      defaultValue: true,
    },
    {
      key: 'parallel_life',
      label: '平行生活',
      desc: '推演场外人物动向',
      pending: false,
      defaultValue: false,
    },
  ];

  const ALL_SWITCH_ITEMS = [...MODULE_SWITCH_GROUP, ...WRITING_SWITCH_GROUP];

  const TABS = [
    { id: 'switches', label: '开关' },
    { id: 'cards', label: '角色卡' },
    { id: 'writing', label: '预设' },
    { id: 'peripherals', label: '扩展' },
  ];

  const SCOPES = [
    { id: 'branch', label: '当前分支' },
    { id: 'card', label: '本卡默认' },
    { id: 'global', label: '全局' },
  ];

  const OAT_THEMES = {
    sage: {
      id: 'sage',
      mode: 'light',
      bgPage: '#FAF6EE',
      bgCard: '#FDFBF6',
      bgSoft: '#F3EFE4',
      bgHover: '#EEE8D9',
      bgHoverStrong: '#E5DEC9',
      bgInput: 'rgba(232, 226, 210, 0.62)',
      bgInputFocus: 'rgba(232, 226, 210, 0.86)',
      border: 'rgba(118, 141, 113, 0.16)',
      borderStrong: 'rgba(118, 141, 113, 0.30)',
      fgPrimary: '#353835',
      fgStrong: '#232623',
      fgSecondary: '#788078',
      fgMuted: '#9EA69D',
      accent: '#768D71',
      accentHover: '#62785E',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(118, 141, 113, 0.16)',
      danger: '#A64632',
      backdrop: 'rgba(35, 38, 35, 0.22)',
      shadowFloat: '0 10px 30px rgba(45, 56, 44, 0.12)',
      toastBg: '#232623',
      toastFg: '#FFFFFF',
      toggleKnob: '#FFFFFF',
    },
    night: {
      id: 'night',
      mode: 'dark',
      bgPage: '#16181C',
      bgCard: '#1E2126',
      bgSoft: '#121418',
      bgHover: '#21252B',
      bgHoverStrong: '#2A2F37',
      bgInput: 'rgba(36, 40, 48, 0.80)',
      bgInputFocus: 'rgba(43, 48, 57, 0.94)',
      border: 'rgba(216, 224, 236, 0.09)',
      borderStrong: 'rgba(216, 224, 236, 0.20)',
      fgPrimary: '#D8DEE8',
      fgStrong: '#ECF0F6',
      fgSecondary: '#8E97A6',
      fgMuted: '#667080',
      accent: '#88A3B0',
      accentHover: '#9BB5C2',
      accentFg: '#121519',
      accentSoft: 'rgba(136, 163, 176, 0.18)',
      danger: '#D8776A',
      backdrop: 'rgba(6, 8, 12, 0.52)',
      shadowFloat: '0 12px 32px rgba(0, 0, 0, 0.44)',
      toastBg: '#2A2F37',
      toastFg: '#ECF0F6',
      toggleKnob: '#F2F5F9',
    },
    utopia: {
      id: 'utopia',
      mode: 'light',
      bgPage: '#FAF9F6',
      bgCard: '#FFFDFB',
      bgSoft: '#F3F5FB',
      bgHover: '#EDF2FA',
      bgHoverStrong: '#E2EBF8',
      bgInput: 'rgba(241, 245, 252, 0.80)',
      bgInputFocus: 'rgba(246, 249, 255, 0.94)',
      border: 'rgba(127, 165, 219, 0.18)',
      borderStrong: 'rgba(127, 165, 219, 0.30)',
      fgPrimary: '#3C4354',
      fgStrong: '#2A3142',
      fgSecondary: '#7F8AA1',
      fgMuted: '#A7B0C2',
      accent: '#7FA5DB',
      accentHover: '#6B92CA',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(127, 165, 219, 0.18)',
      danger: '#B25B78',
      backdrop: 'rgba(54, 62, 82, 0.22)',
      shadowFloat: '0 10px 28px rgba(96, 120, 162, 0.14)',
      toastBg: '#2A3142',
      toastFg: '#FFFFFF',
      toggleKnob: '#FFFFFF',
    },
    paperbook: {
      id: 'paperbook',
      mode: 'light',
      bgPage: '#EFE6D5',
      bgCard: '#F6EFE0',
      bgSoft: '#E8DEC8',
      bgHover: '#E7DEC9',
      bgHoverStrong: '#DDD2BA',
      bgInput: 'rgba(239, 228, 204, 0.74)',
      bgInputFocus: 'rgba(248, 241, 226, 0.92)',
      border: 'rgba(44, 48, 56, 0.14)',
      borderStrong: 'rgba(39, 82, 146, 0.30)',
      fgPrimary: '#26282B',
      fgStrong: '#16181A',
      fgSecondary: '#686D75',
      fgMuted: '#8D929A',
      accent: '#275292',
      accentHover: '#1F4378',
      accentFg: '#FAF5EB',
      accentSoft: 'rgba(39, 82, 146, 0.12)',
      danger: '#A64632',
      backdrop: 'rgba(30, 34, 40, 0.24)',
      shadowFloat: '0 8px 26px rgba(38, 42, 48, 0.14)',
      toastBg: '#16181A',
      toastFg: '#FAF5EB',
      toggleKnob: '#FFFFFF',
    },
    parchment: {
      id: 'parchment',
      mode: 'light',
      bgPage: '#F5ECD7',
      bgCard: '#FAF5E8',
      bgSoft: '#ECE2CA',
      bgHover: '#E9DEC4',
      bgHoverStrong: '#DFD3B5',
      bgInput: 'rgba(235, 224, 198, 0.64)',
      bgInputFocus: 'rgba(242, 232, 208, 0.88)',
      border: 'rgba(168, 66, 50, 0.15)',
      borderStrong: 'rgba(168, 66, 50, 0.28)',
      fgPrimary: '#2E3035',
      fgStrong: '#1D1F24',
      fgSecondary: '#70747D',
      fgMuted: '#969AA3',
      accent: '#A84232',
      accentHover: '#8F3628',
      accentFg: '#FDF9F2',
      accentSoft: 'rgba(168, 66, 50, 0.14)',
      danger: '#A84232',
      backdrop: 'rgba(32, 34, 40, 0.26)',
      shadowFloat: '0 10px 28px rgba(40, 42, 48, 0.13)',
      toastBg: '#1D1F24',
      toastFg: '#FDF9F2',
      toggleKnob: '#FFFFFF',
    },
    tavern: {
      id: 'tavern',
      mode: 'dark',
      bgPage: '#17181C',
      bgCard: '#212228',
      bgSoft: '#121317',
      bgHover: '#23252C',
      bgHoverStrong: '#2C2F38',
      bgInput: 'rgba(35, 37, 44, 0.82)',
      bgInputFocus: 'rgba(44, 47, 56, 0.94)',
      border: 'rgba(212, 168, 83, 0.12)',
      borderStrong: 'rgba(212, 168, 83, 0.24)',
      fgPrimary: '#E6E2D8',
      fgStrong: '#F6F2E8',
      fgSecondary: '#9599A3',
      fgMuted: '#6C707A',
      accent: '#D4A853',
      accentHover: '#E2B969',
      accentFg: '#16171B',
      accentSoft: 'rgba(212, 168, 83, 0.18)',
      danger: '#D8776A',
      backdrop: 'rgba(6, 7, 10, 0.58)',
      shadowFloat: '0 12px 32px rgba(0, 0, 0, 0.48)',
      toastBg: '#2C2F38',
      toastFg: '#F6F2E8',
      toggleKnob: '#F6F2E8',
    },
  };

  const THEME_CHOICES = [
    { id: 'auto', label: '跟随皮肤', swatch: 'linear-gradient(135deg, #FAF6EE 50%, #768D71 50%)', dot: '#768D71' },
    { id: 'sage', label: '燕麦鼠尾草', swatch: '#FAF6EE', dot: '#768D71' },
    { id: 'paperbook', label: '纸书黄页', swatch: '#EFE6D5', dot: '#275292' },
    { id: 'utopia', label: '少女乌托邦', swatch: '#FAF9F6', dot: '#7FA5DB' },
    { id: 'parchment', label: '羊皮手记', swatch: '#F5ECD7', dot: '#A84232' },
    { id: 'night', label: '雾夜冷灰', swatch: '#16181C', dot: '#88A3B0' },
    { id: 'tavern', label: '烛火酒馆', swatch: '#17181C', dot: '#D4A853' },
  ];

  const storedThemePref = String(loadStored(KEY_THEME_PREF, 'auto') || 'auto');

  const state = {
    bridgeWin: null,
    bridgeCaps: { message: true, serverTools: true },
    qrDockActive: false,
    qrDockWin: null,
    fallbackReady: false,
    open: false,
    activeTab: loadStored(KEY_ACTIVE_TAB, 'switches'),
    switchScope: loadStored(KEY_SWITCH_SCOPE, 'branch'),
    latestState: null,
    lastSyncAt: 0,
    busyAction: '',
    toastTimer: null,
    themePref: THEME_CHOICES.some((c) => c.id === storedThemePref) ? storedThemePref : 'auto',
    themeMenuOpen: false,
    activeThemeId: storedThemePref !== 'auto' && OAT_THEMES[storedThemePref] ? storedThemePref : 'sage',
    followedThemePayload: null,
    themeFromLiveSync: false,
    lastThemeSyncTs: 0,
    openingQuery: '',
    pendingOpeningId: '',
    pendingOpeningBranchName: '',
    forkNameInput: '',
    importCardPath: '',
    presetLoadingId: '',
    presetPromptQuery: '',
    presetOnlyEnabled: false,
    presetDetailCache: {},
    styleQuery: '',
    lastIgsSyncResult: null,
  };

  if (!TABS.some((t) => t.id === state.activeTab)) state.activeTab = 'switches';
  if (!SCOPES.some((s) => s.id === state.switchScope)) state.switchScope = 'branch';

  let reqSeq = 0;
  const pendingActions = new Map();

  let hostEl = null;
  let shadowRoot = null;
  let fabEl = null;
  let fabDotEl = null;
  let fabBadgeEl = null;
  let backdropEl = null;
  let drawerEl = null;
  let toastEl = null;
  let headerStatusEl = null;
  let headerSubEl = null;
  let themeBtnEl = null;
  let themeDotEl = null;
  let themePopoverEl = null;
  let tabBarEl = null;
  let bodyEl = null;
  let footerEl = null;
  let disconnectBannerEl = null;
  let fileInputEl = null;

  function loadStored(key, fallback) {
    try {
      const val = typeof GM_getValue === 'function' ? GM_getValue(key, fallback) : fallback;
      return val === undefined || val === null ? fallback : val;
    } catch {
      return fallback;
    }
  }

  function saveStored(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
    } catch {
      // ignore storage errors
    }
  }

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function trimShort(text, maxLen) {
    const s = String(text || '').trim();
    if (!s) return '';
    return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function createEl(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = String(v);
        else if (k === 'text') el.textContent = String(v);
        else if (k === 'value') el.value = String(v);
        else if (k === 'checked') el.checked = Boolean(v);
        else if (k === 'disabled') el.disabled = Boolean(v);
        else if (k === 'style') el.style.cssText = String(v);
        else if (k.startsWith('on') && typeof v === 'function') {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          el.setAttribute(k, v === true ? '' : String(v));
        }
      }
    }
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child === undefined || child === null || child === false) continue;
        el.appendChild(
          typeof child === 'string' || typeof child === 'number'
            ? document.createTextNode(String(child))
            : child,
        );
      }
    }
    return el;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  // ==================== State Adapter ====================

  function normalizeState(raw) {
    const r = isPlainObject(raw) ? raw : {};
    const activeSession = isPlainObject(r.activeSession) ? r.activeSession : {};

    const cards = Array.isArray(r.cards)
      ? r.cards.map((c) => ({
          id: String(c.id || ''),
          title: String(c.title || c.name || c.id || '未命名角色卡'),
          primaryChar: String(c.primaryChar || c.title || c.id || ''),
          defaultBranch: String(c.defaultBranch || 'main'),
          branches: Array.isArray(c.branches)
            ? c.branches.map((b) => {
                const rawStage = String(b.stage || '');
                let turnCount = 0;
                if (typeof b.turnCount === 'number' && Number.isFinite(b.turnCount)) {
                  turnCount = Math.max(0, Math.floor(b.turnCount));
                } else if (typeof b.turns === 'number' && Number.isFinite(b.turns)) {
                  turnCount = Math.max(0, Math.floor(b.turns));
                } else {
                  const m = rawStage.match(/第?\s*(\d+)\s*轮/);
                  if (m) turnCount = Number(m[1]) || 0;
                }
                const isFresh = typeof b.isFresh === 'boolean' ? b.isFresh : turnCount === 0;
                return {
                  name: String(b.name || b.id || ''),
                  time: String(b.time || ''),
                  location: String(b.location || ''),
                  stage: rawStage,
                  openingId: String(b.openingId || ''),
                  updatedAt: b.updatedAt || '',
                  turnCount,
                  isFresh,
                };
              }).filter((b) => b.name)
            : [],
          openings: Array.isArray(c.openings)
            ? c.openings.map((o, idx) => ({
                openingId: String(o.opening_id || o.openingId || o.id || `opening_${String(idx + 1).padStart(3, '0')}`),
                index: typeof o.index === 'number' ? o.index : idx + 1,
                title: String(o.title || o.name || o.opening_id || `开场白 #${idx + 1}`),
                summary: String(o.summary || o.catalog_summary || o.preview || ''),
                initialTime: String(o.initial_time || ''),
                initialLocation: String(o.initial_location || ''),
              }))
            : [],
        })).filter((c) => c.id)
      : [];

    const activeCardId = String(activeSession.cardId || r.activeCardId || cards[0]?.id || '');
    const activeCard = cards.find((c) => c.id === activeCardId) || null;
    const branches = activeCard ? activeCard.branches : [];
    const openings = activeCard ? activeCard.openings : [];
    const activeBranch = String(activeSession.branch || r.activeBranch || branches[0]?.name || '');
    const activeBranchObj = branches.find((b) => b.name === activeBranch) || null;

    const personas = Array.isArray(r.personas)
      ? r.personas.map((p) => ({
          id: String(p.id || p.name || ''),
          name: String(p.name || p.id || '默认人设'),
        })).filter((p) => p.id)
      : [];
    const activePersonaId = String(activeSession.personaId || r.defaultPersonaId || personas[0]?.id || '');

    const layers = isPlainObject(r.layers) ? r.layers : {};
    const globalSwitches = isPlainObject(layers.global?.switches) ? layers.global.switches : {};
    const cardSwitches = isPlainObject(layers.card?.switches) ? layers.card.switches : {};
    const branchSwitches = isPlainObject(layers.branch?.switches) ? layers.branch.switches : {};
    const effectiveSwitches = isPlainObject(r.effectiveSwitches) ? r.effectiveSwitches : {};
    const switchSources = isPlainObject(r.switchSources) ? r.switchSources : {};

    const effectiveWriting = isPlainObject(r.effectiveWriting) ? r.effectiveWriting : {};
    const writingMode = effectiveWriting.mode === 'pack_39' ? 'pack_39' : 'st_preset';
    const activeStyleId = String(effectiveWriting.styleId || '');
    const addonStyleId = String(effectiveWriting.addonStyleId || '');

    const presetsObj = isPlainObject(r.presets) ? r.presets : {};
    const presetsList = Array.isArray(presetsObj.presets)
      ? presetsObj.presets.map((p) => ({
          id: String(p.id || p.name || ''),
          name: String(p.name || p.id || '未命名预设'),
          totalPrompts: p.total_prompts ?? p.totalPrompts ?? p.promptCount ?? p.total ?? null,
          enabledPrompts: p.enabled_count ?? p.enabledPrompts ?? p.enabledCount ?? p.enabled ?? null,
        })).filter((p) => p.id)
      : [];
    const activePresetId = String(
      presetsObj.active_for_card || presetsObj.active_global || presetsList[0]?.id || '',
    );

    const styles39 = Array.isArray(r.styles39)
      ? r.styles39.map((s) => ({
          id: String(s.id || s.code || s.name || ''),
          code: String(s.code || s.id || ''),
          name: String(s.name || s.shortName || s.id || ''),
          category: String(s.category || ''),
          worldview: String(s.worldview || ''),
          vibe: String(s.vibe || ''),
        })).filter((s) => s.id)
      : [];

    const igsAssets = isPlainObject(r.igsAssets) ? r.igsAssets : {};
    const peripherals = isPlainObject(r.peripherals) ? r.peripherals : {};
    const extensions = isPlainObject(r.extensions) ? r.extensions : {};

    return {
      activeCardId,
      activeCard,
      activeBranch,
      activeBranchObj,
      activePersonaId,
      cards,
      branches,
      openings,
      personas,
      globalSwitches,
      cardSwitches,
      branchSwitches,
      effectiveSwitches,
      switchSources,
      hasBranchOverride: Boolean(r.hasBranchOverride),
      writing: {
        mode: writingMode,
        styleId: activeStyleId,
        addonStyleId,
      },
      presets: presetsList,
      activePresetId,
      activePresetDetail: isPlainObject(r.activePresetDetail) ? r.activePresetDetail : null,
      styles39,
      igsAssets,
      peripherals,
      extensions,
      canSendChat: state.bridgeCaps?.message !== false,
    };
  }

  function cacheActivePresetDetail(rawState) {
    if (!isPlainObject(rawState) || !isPlainObject(rawState.activePresetDetail)) return;
    const detail = rawState.activePresetDetail;
    const id = String(detail.id || rawState.presets?.active_for_card || rawState.presets?.active_global || '');
    if (id && Array.isArray(detail.prompts)) {
      state.presetDetailCache[id] = {
        prompts: normalizePresetPrompts(detail),
        loadedAt: Date.now(),
      };
    }
  }

  function getCurrentBadge() {
    if (!state.latestState) return '';
    const norm = normalizeState(state.latestState);
    if (!norm.activeCard) return '';
    return trimShort(norm.activeCard.primaryChar || norm.activeCard.title, 6);
  }

  // ==================== Dock & Bridge Channel ====================

  function registerWithQrDock() {
    const payload = {
      type: 'agy-qr-dock-register',
      id: 'rp-core',
      label: '中控',
      title: 'RP 中控',
      order: 35,
      online: Boolean(state.bridgeWin),
      badge: getCurrentBadge(),
      icon: '🎛️',
    };
    try {
      if (state.qrDockWin && state.qrDockWin !== window) {
        state.qrDockWin.postMessage(payload, '*');
      }
    } catch {
      // ignore cross-frame post error
    }
    try {
      window.postMessage(payload, '*');
    } catch {
      // ignore
    }
  }

  function postToChildFrames(msg, rootDoc, depth) {
    if (!rootDoc || depth > 3) return;
    const frames = rootDoc.querySelectorAll('iframe');
    frames.forEach((frame) => {
      try {
        const cw = frame.contentWindow;
        if (cw && cw !== window) {
          cw.postMessage(msg, '*');
          try {
            if (cw.document) postToChildFrames(msg, cw.document, depth + 1);
          } catch {
            // cross-origin child document
          }
        }
      } catch {
        // ignore cross-origin restriction
      }
    });
  }

  function queryQrDockStatus() {
    postToChildFrames({ type: 'agy-qr-dock-query' }, document, 0);
  }

  function pingBridgeFrames() {
    const msg = { type: 'rp-core-host-ready', version: PROTOCOL_VERSION };
    if (state.bridgeWin) {
      try {
        state.bridgeWin.postMessage(msg, '*');
      } catch {
        state.bridgeWin = null;
      }
    }
    postToChildFrames(msg, document, 0);
  }

  function sendBridgeAction(action, payload) {
    return new Promise((resolve, reject) => {
      if (!state.themeFromLiveSync) {
      requestOatCreamTheme();
    }
    if (!state.bridgeWin) {
        reject(new Error('请先在对话中打开一次「RP 中控」侧边栏以建立连接'));
        return;
      }
      const requestId = `rp_core_${Date.now()}_${++reqSeq}`;
      const timer = setTimeout(() => {
        if (!pendingActions.has(requestId)) return;
        pendingActions.delete(requestId);
        reject(new Error('请求超时，请重试'));
      }, ACTION_TIMEOUT_MS);

      pendingActions.set(requestId, { resolve, reject, timer, action });

      try {
        state.bridgeWin.postMessage({
          type: 'rp-core-action',
          requestId,
          action,
          payload: payload || {},
        }, '*');
      } catch (err) {
        clearTimeout(timer);
        pendingActions.delete(requestId);
        state.bridgeWin = null;
        updateConnectionIndicators();
        reject(new Error(err?.message || '连接已断开，请重新打开侧边栏'));
      }
    });
  }

  async function runAction(action, payload, options) {
    const opts = options || {};
    if (state.busyAction && !opts.allowConcurrent) return null;
    state.busyAction = action;
    if (!opts.silentRender && state.open) {
      renderBody();
      renderFooter();
    }
    try {
      const ack = await sendBridgeAction(action, payload);
      if (ack && isPlainObject(ack.state)) {
        state.latestState = ack.state;
        state.lastSyncAt = Date.now();
        cacheActivePresetDetail(ack.state);
        registerWithQrDock();
      }
      if (opts.successToast) {
        const msg = typeof opts.successToast === 'function' ? opts.successToast(ack) : opts.successToast;
        if (msg) showToast(msg, 'ok');
      }
      return ack;
    } catch (err) {
      showToast(err?.message || '操作未成功', 'error');
      return null;
    } finally {
      state.busyAction = '';
      updateConnectionIndicators();
      if (state.open && !opts.skipFinalRender) renderBody();
    }
  }

  function handleWindowMessage(ev) {
    const data = ev && ev.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

    if (data.type === 'agy-cream-theme-sync') {
      applyOatCreamTheme(data, true);
      return;
    }

    if (data.type === 'agy-cream-theme-ping') {
      if (ev.source && ev.source !== window) {
        try {
          ev.source.postMessage({
            type: 'agy-cream-theme-pong',
            reqId: data.reqId || null,
            app: 'rp-core-capsule',
            activeThemeId: state.activeThemeId,
          }, '*');
        } catch {
          // ignore
        }
      }
      return;
    }

    if (data.type === 'agy-qr-dock-status') {
      state.qrDockActive = Boolean(data.active);
      if (ev.source && ev.source !== window) state.qrDockWin = ev.source;
      updateFabVisibility();
      if (state.qrDockActive) registerWithQrDock();
      return;
    }

    if (data.type === 'agy-qr-dock-action' && data.id === 'rp-core') {
      if (data.action === 'open') openOverlay();
      else if (data.action === 'close') closeOverlay();
      else toggleOverlay();
      return;
    }

    if (data.type === 'rp-core-bridge-hello') {
      if (ev.source && ev.source !== window) state.bridgeWin = ev.source;
      if (isPlainObject(data.state)) {
        state.latestState = data.state;
        state.lastSyncAt = Date.now();
        cacheActivePresetDetail(data.state);
      }
      if (isPlainObject(data.caps)) {
        state.bridgeCaps = { ...state.bridgeCaps, ...data.caps };
      }
      try {
        if (state.bridgeWin) {
          state.bridgeWin.postMessage({
            type: 'rp-core-host-ready',
            version: PROTOCOL_VERSION,
          }, '*');
        }
      } catch {
        // ignore
      }
      updateConnectionIndicators();
      registerWithQrDock();
      if (state.open) renderAll();
      return;
    }

    if (data.type === 'rp-core-sync') {
      if (ev.source && ev.source !== window) state.bridgeWin = ev.source;
      if (isPlainObject(data.caps)) {
        state.bridgeCaps = { ...state.bridgeCaps, ...data.caps };
      }
      const nextState = isPlainObject(data.state) ? data.state : null;
      if (nextState) {
        const prevPreset = state.latestState ? normalizeState(state.latestState).activePresetId : '';
        state.latestState = nextState;
        state.lastSyncAt = Date.now();
        cacheActivePresetDetail(nextState);
        if (!state.themeFromLiveSync && isPlainObject(nextState.oatCreamPrefs)) {
          applyOatCreamPrefsFallback(nextState.oatCreamPrefs);
        }
        const nextPreset = normalizeState(nextState).activePresetId;
        if (prevPreset && nextPreset && prevPreset !== nextPreset) {
          state.presetPromptQuery = '';
        }
      }
      updateConnectionIndicators();
      registerWithQrDock();
      if (state.open) renderAll();
      return;
    }

    if (data.type === 'rp-core-action-ack') {
      const reqId = data.requestId;
      const pending = reqId ? pendingActions.get(reqId) : null;
      if (isPlainObject(data.state)) {
        state.latestState = data.state;
        state.lastSyncAt = Date.now();
        cacheActivePresetDetail(data.state);
        if (!state.themeFromLiveSync && isPlainObject(data.state.oatCreamPrefs)) {
          applyOatCreamPrefsFallback(data.state.oatCreamPrefs);
        }
        registerWithQrDock();
      }
      if (pending) {
        clearTimeout(pending.timer);
        pendingActions.delete(reqId);
        if (data.ok === false) {
          pending.reject(new Error(data.error || '操作失败'));
        } else {
          pending.resolve(data);
        }
      } else if (state.open) {
        if (data.ok === false && data.error) showToast(String(data.error), 'error');
        renderAll();
      }
    }
  }

  // ==================== Toast & Visibility ====================

  function showToast(message, tone) {
    if (!toastEl) return;
    const text = String(message || '').trim();
    if (!text) return;
    toastEl.textContent = text;
    toastEl.dataset.tone = tone || 'info';
    toastEl.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      if (toastEl) toastEl.classList.remove('is-visible');
    }, 2400);
  }

  function updateFabVisibility() {
    if (!fabEl) return;
    const shouldShow = !state.qrDockActive && state.fallbackReady && !state.open;
    fabEl.classList.toggle('is-hidden', !shouldShow);
  }

  function updateConnectionIndicators() {
    const online = Boolean(state.bridgeWin);
    if (fabDotEl) fabDotEl.classList.toggle('is-online', online);
    if (fabBadgeEl) {
      const badge = getCurrentBadge();
      fabBadgeEl.textContent = badge;
      fabBadgeEl.classList.toggle('is-hidden', !badge);
    }
    if (headerStatusEl) {
      headerStatusEl.textContent = online ? '已连接' : '未连接';
      headerStatusEl.classList.toggle('is-online', online);
    }
    if (headerSubEl) {
      if (online && state.latestState) {
        const norm = normalizeState(state.latestState);
        const cardLabel = norm.activeCard ? norm.activeCard.title : '未选角色卡';
        const branchLabel = norm.activeBranch || '未选分支';
        headerSubEl.textContent = `${cardLabel} · ${branchLabel}`;
      } else {
        headerSubEl.textContent = online ? '加载中...' : '未连接';
      }
    }
    if (disconnectBannerEl) {
      disconnectBannerEl.classList.toggle('is-hidden', online);
    }
    updateFabVisibility();
    if (footerEl) renderFooter();
  }

  function closeThemePopover() {
    if (!state.themeMenuOpen) return;
    state.themeMenuOpen = false;
    if (themePopoverEl) themePopoverEl.classList.add('is-hidden');
  }

  function openOverlay() {
    ensureMounted();
    state.open = true;
    closeThemePopover();
    backdropEl.classList.add('is-open');
    updateFabVisibility();
    renderAll();
    if (state.themePref === 'auto' && !state.themeFromLiveSync) {
      requestOatCreamTheme();
    }
    if (!state.bridgeWin) {
      pingBridgeFrames();
    } else if (!state.latestState) {
      runAction('refresh', {}, { allowConcurrent: true, silentRender: true });
    }
  }

  function closeOverlay() {
    if (!backdropEl) return;
    closeThemePopover();
    state.open = false;
    backdropEl.classList.remove('is-open');
    updateFabVisibility();
  }

  function toggleOverlay() {
    if (state.open) closeOverlay();
    else openOverlay();
  }

  // ==================== Theme Sync & Independent Theme Picker ====================

  function applyThemeVars(theme, customPalette) {
    const t = theme || OAT_THEMES.sage;
    state.activeThemeId = t.id;
    if (!hostEl) return;
    const p = isPlainObject(customPalette) ? customPalette : null;
    const s = hostEl.style;
    s.setProperty('--bg-page', (p && p.bgPage) || t.bgPage);
    s.setProperty('--bg-card', (p && (p.bgElevated || p.bgCard)) || t.bgCard);
    s.setProperty('--bg-soft', (p && p.bgSubtle) || t.bgSoft);
    s.setProperty('--bg-hover', (p && p.bgHover) || t.bgHover);
    s.setProperty('--bg-hover-strong', t.bgHoverStrong);
    s.setProperty('--bg-input', t.bgInput);
    s.setProperty('--bg-input-focus', t.bgInputFocus);
    s.setProperty('--border', (p && p.borderSubtle) || t.border);
    s.setProperty('--border-strong', (p && p.borderMain) || t.borderStrong);
    s.setProperty('--fg-primary', (p && p.fgPrimary) || t.fgPrimary);
    s.setProperty('--fg-strong', t.fgStrong);
    s.setProperty('--fg-secondary', (p && p.fgSecondary) || t.fgSecondary);
    s.setProperty('--fg-muted', (p && p.fgMuted) || t.fgMuted);
    s.setProperty('--accent', (p && p.accent) || t.accent);
    s.setProperty('--accent-hover', t.accentHover);
    s.setProperty('--accent-fg', (p && p.accentFg) || t.accentFg);
    s.setProperty('--accent-soft', (p && p.accentBg) || t.accentSoft);
    s.setProperty('--danger', t.danger);
    s.setProperty('--backdrop', t.backdrop);
    s.setProperty('--shadow-float', t.shadowFloat);
    s.setProperty('--toast-bg', t.toastBg);
    s.setProperty('--toast-fg', t.toastFg);
    s.setProperty('--toggle-knob', t.toggleKnob);
    s.setProperty('color-scheme', t.mode === 'dark' ? 'dark' : 'light');
    hostEl.setAttribute('data-oat-theme', t.id);
    hostEl.setAttribute('data-oat-mode', t.mode);
    if (themeDotEl) {
      themeDotEl.style.background = (p && p.accent) || t.accent;
    }
  }

  function resolveAndApplyActiveTheme() {
    if (state.themePref !== 'auto' && OAT_THEMES[state.themePref]) {
      applyThemeVars(OAT_THEMES[state.themePref], null);
      return;
    }
    const payload = state.followedThemePayload;
    if (!isPlainObject(payload)) {
      applyThemeVars(OAT_THEMES.sage, null);
      return;
    }
    if (payload.enabled === false) {
      applyThemeVars(OAT_THEMES.sage, null);
      return;
    }
    const rawId = String(payload.themeId || payload.theme || payload.prefs?.theme || 'sage').trim();
    if (OAT_THEMES[rawId]) {
      applyThemeVars(OAT_THEMES[rawId], null);
      return;
    }
    const fallbackBase = payload.mode === 'dark' ? OAT_THEMES.night : OAT_THEMES.sage;
    applyThemeVars(fallbackBase, payload.palette);
  }

  function selectThemePref(prefId) {
    const valid = THEME_CHOICES.some((c) => c.id === prefId) ? prefId : 'auto';
    state.themePref = valid;
    saveStored(KEY_THEME_PREF, valid);
    resolveAndApplyActiveTheme();
    if (valid === 'auto') {
      requestOatCreamTheme();
    }
    renderThemePopover();
    closeThemePopover();
    const chosen = THEME_CHOICES.find((c) => c.id === valid);
    if (chosen) showToast(`已切换皮肤：${chosen.label}`, 'ok');
  }

  function applyOatCreamTheme(payload, isLive) {
    if (!isPlainObject(payload)) return;
    if (isLive) {
      const ts = typeof payload.syncTs === 'number' && Number.isFinite(payload.syncTs) ? payload.syncTs : 0;
      if (ts && state.lastThemeSyncTs && ts < state.lastThemeSyncTs) return;
      if (ts > state.lastThemeSyncTs) state.lastThemeSyncTs = ts;
      state.themeFromLiveSync = true;
    }
    state.followedThemePayload = payload;
    if (state.themePref === 'auto') {
      resolveAndApplyActiveTheme();
    }
  }

  function applyOatCreamPrefsFallback(prefs) {
    if (!isPlainObject(prefs)) return;
    if (state.themeFromLiveSync) return;
    state.followedThemePayload = {
      enabled: prefs.enabled !== false,
      themeId: String(prefs.theme || prefs.themeId || 'sage').trim(),
    };
    if (state.themePref === 'auto') {
      resolveAndApplyActiveTheme();
    }
  }

  function requestOatCreamTheme() {
    try {
      if (isPlainObject(window.__AGY_CREAM_LATEST__)) {
        applyOatCreamTheme(window.__AGY_CREAM_LATEST__, true);
      }
    } catch {
      // ignore
    }
    const req = {
      type: 'agy-cream-theme-request',
      app: 'rp-core-capsule',
      origin: window.location.origin,
    };
    try { window.postMessage(req, '*'); } catch { /* ignore */ }
    postToChildFrames(req, document, 0);
  }

  // ==================== Shadow DOM Styles (6 Themes, Default Sage) ====================

  function buildStyles() {
    return `
      :host {
        all: initial;
        --bg-page: #FAF6EE;
        --bg-card: #FDFBF6;
        --bg-soft: #F3EFE4;
        --bg-hover: #EEE8D9;
        --bg-hover-strong: #E5DEC9;
        --bg-input: rgba(232, 226, 210, 0.62);
        --bg-input-focus: rgba(232, 226, 210, 0.86);
        --border: rgba(118, 141, 113, 0.16);
        --border-strong: rgba(118, 141, 113, 0.30);
        --fg-primary: #353835;
        --fg-strong: #232623;
        --fg-secondary: #788078;
        --fg-muted: #9EA69D;
        --accent: #768D71;
        --accent-hover: #62785E;
        --accent-fg: #FFFFFF;
        --accent-soft: rgba(118, 141, 113, 0.16);
        --danger: #A64632;
        --backdrop: rgba(35, 38, 35, 0.22);
        --shadow-float: 0 10px 30px rgba(45, 56, 44, 0.12);
        --toast-bg: #232623;
        --toast-fg: #FFFFFF;
        --toggle-knob: #FFFFFF;
        font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans SC", system-ui, -apple-system, sans-serif;
        color: var(--fg-primary);
        -webkit-font-smoothing: antialiased;
        color-scheme: light;
      }

      *, *::before, *::after {
        box-sizing: border-box;
      }

      .is-hidden {
        display: none !important;
      }

      .rp-fab {
        position: fixed;
        right: 14px;
        bottom: 84px;
        z-index: 2147483645;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-height: 40px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--border-strong);
        background: var(--bg-card);
        color: var(--fg-strong);
        box-shadow: var(--shadow-float);
        cursor: pointer;
        user-select: none;
        touch-action: none;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.02em;
        transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
      }

      .rp-fab:hover {
        background: var(--bg-page);
      }

      .rp-fab:active {
        transform: scale(0.97);
      }

      .rp-fab-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--fg-muted);
        flex-shrink: 0;
        transition: background 0.2s ease;
      }

      .rp-fab-dot.is-online {
        background: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-soft);
      }

      .rp-fab-badge {
        max-width: 72px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 11px;
        font-weight: 500;
        padding: 2px 7px;
        border-radius: 999px;
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      .rp-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        display: none;
        align-items: center;
        justify-content: flex-end;
        padding: 20px;
        background: var(--backdrop);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
      }

      .rp-backdrop.is-open {
        display: flex;
      }

      .rp-drawer {
        position: relative;
        width: min(460px, 94vw);
        max-height: 88vh;
        height: min(760px, 88vh);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        background: var(--bg-page);
        border: 1px solid var(--border-strong);
        border-radius: 18px;
        box-shadow: var(--shadow-float);
        animation: rpFadeIn 0.18s ease-out;
      }

      @keyframes rpFadeIn {
        from { opacity: 0; transform: translateY(10px) scale(0.985); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      @keyframes rpSlideUp {
        from { opacity: 0.72; transform: translateY(28px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .rp-handle-wrap {
        display: none;
        justify-content: center;
        padding: 8px 0 2px;
        background: var(--bg-page);
      }

      .rp-handle {
        width: 38px;
        height: 4px;
        border-radius: 999px;
        background: var(--border-strong);
      }

      @media (max-width: 639px) {
        .rp-backdrop {
          align-items: flex-end;
          justify-content: center;
          padding: 0;
        }

        .rp-drawer {
          width: 100%;
          max-width: 100%;
          height: 90vh;
          height: 90dvh;
          max-height: 90vh;
          max-height: 90dvh;
          border-radius: 20px 20px 0 0;
          border-left: none;
          border-right: none;
          border-bottom: none;
          animation: rpSlideUp 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }

        .rp-handle-wrap {
          display: flex;
        }
      }

      .rp-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px 16px 10px;
        background: var(--bg-page);
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
      }

      .rp-header-left {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }

      .rp-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .rp-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: var(--fg-strong);
        letter-spacing: 0.01em;
      }

      .rp-status-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        background: var(--bg-soft);
        color: var(--fg-secondary);
      }

      .rp-status-pill::before {
        content: "";
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--fg-muted);
      }

      .rp-status-pill.is-online {
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      .rp-status-pill.is-online::before {
        background: var(--accent);
      }

      .rp-subtitle {
        font-size: 12px;
        color: var(--fg-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rp-header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .rp-icon-btn {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-card);
        color: var(--fg-secondary);
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        font-size: 15px;
        line-height: 1;
        transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }

      .rp-icon-btn:hover {
        background: var(--bg-hover);
        color: var(--fg-strong);
        border-color: var(--border-strong);
      }

      .rp-tabs {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 6px;
        padding: 10px 14px;
        background: var(--bg-page);
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
      }

      .rp-tab-btn {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: var(--fg-secondary);
        height: 36px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }

      .rp-tab-btn:hover {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .rp-tab-btn.is-active {
        background: var(--bg-card);
        color: var(--accent-hover);
        border-color: var(--border-strong);
        box-shadow: 0 2px 6px rgba(45, 56, 44, 0.06);
      }

      .rp-toast {
        position: absolute;
        left: 50%;
        top: 62px;
        transform: translateX(-50%) translateY(-6px);
        z-index: 20;
        max-width: calc(100% - 32px);
        padding: 8px 14px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        background: var(--toast-bg);
        color: var(--toast-fg);
        box-shadow: var(--shadow-float);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.18s ease;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rp-toast.is-visible {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }

      .rp-toast[data-tone="ok"] {
        background: var(--accent);
        color: var(--accent-fg);
      }

      .rp-toast[data-tone="error"] {
        background: var(--danger);
        color: var(--accent-fg);
      }

      .rp-banner {
        margin: 12px 14px 0;
        padding: 11px 14px;
        border-radius: 14px;
        background: var(--bg-soft);
        border: 1px solid var(--border-strong);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-shrink: 0;
      }

      .rp-banner-text {
        margin: 0;
        font-size: 12.5px;
        line-height: 1.5;
        color: var(--fg-primary);
      }

      .rp-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 14px 14px calc(18px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        gap: 12px;
        -webkit-overflow-scrolling: touch;
      }

      .rp-body > * {
        flex: 0 0 auto;
      }

      .rp-body::-webkit-scrollbar {
        width: 6px;
      }

      .rp-body::-webkit-scrollbar-thumb {
        background: var(--border-strong);
        border-radius: 999px;
      }

      .rp-card {
        flex: 0 0 auto;
        background: var(--bg-card);
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }

      .rp-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-card-title {
        margin: 0;
        font-size: 13.5px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-card-hint {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--fg-secondary);
      }

      .rp-segment {
        display: flex;
        gap: 4px;
        padding: 4px;
        border-radius: 12px;
        background: var(--bg-hover);
      }

      .rp-seg-btn {
        flex: 1;
        appearance: none;
        border: none;
        background: transparent;
        color: var(--fg-secondary);
        min-height: 34px;
        padding: 6px 8px;
        border-radius: 9px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .rp-seg-btn:hover:not(.is-active):not(:disabled) {
        background: var(--bg-hover-strong);
        color: var(--fg-primary);
      }

      .rp-seg-btn.is-active {
        background: var(--bg-card);
        color: var(--accent-hover);
        box-shadow: 0 1px 4px rgba(45, 56, 44, 0.08);
      }

      .rp-switch-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-switch-list > * {
        flex: 0 0 auto;
      }

      .rp-switch-row {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 52px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--bg-page);
        cursor: pointer;
        transition: border-color 0.15s ease, background 0.15s ease;
        user-select: none;
      }

      .rp-switch-row:hover {
        border-color: var(--border-strong);
        background: var(--bg-card);
      }

      .rp-switch-row.is-pending {
        background: var(--bg-soft);
      }

      .rp-switch-row.is-disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      .rp-switch-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .rp-switch-title-line {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .rp-switch-name {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--fg-strong);
      }

      .rp-switch-desc {
        font-size: 11.5px;
        line-height: 1.4;
        color: var(--fg-secondary);
      }

      .rp-tag {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 600;
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      .rp-tag.is-muted {
        background: var(--bg-hover);
        color: var(--fg-muted);
      }

      .rp-toggle {
        position: relative;
        width: 44px;
        height: 26px;
        border-radius: 999px;
        background: var(--bg-hover-strong);
        flex-shrink: 0;
        transition: background 0.18s ease;
      }

      .rp-toggle::after {
        content: "";
        position: absolute;
        top: 3px;
        left: 3px;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: var(--toggle-knob);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.22);
        transition: transform 0.18s ease;
      }

      .rp-toggle.is-on {
        background: var(--accent);
      }

      .rp-toggle.is-on::after {
        transform: translateX(18px);
      }

      .rp-toggle.is-pending.is-on {
        background: var(--fg-muted);
      }

      .rp-btn {
        appearance: none;
        border: 1px solid var(--border-strong);
        background: var(--bg-card);
        color: var(--fg-primary);
        min-height: 38px;
        padding: 0 14px;
        border-radius: 11px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        transition: all 0.15s ease;
      }

      .rp-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .rp-btn:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }

      .rp-btn-primary {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
      }

      .rp-btn-primary:hover:not(:disabled) {
        background: var(--accent-hover);
        border-color: var(--accent-hover);
        color: var(--accent-fg);
      }

      .rp-btn-soft {
        background: var(--bg-soft);
        border-color: var(--border);
        color: var(--fg-primary);
      }

      .rp-btn-soft:hover:not(:disabled) {
        background: var(--bg-hover);
        border-color: var(--border-strong);
      }

      .rp-btn-active {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-hover);
      }

      .rp-btn-sm {
        min-height: 32px;
        padding: 0 10px;
        font-size: 12px;
        border-radius: 9px;
      }

      .rp-btn-full {
        width: 100%;
      }

      .rp-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .rp-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-secondary);
      }

      .rp-select, .rp-input {
        width: 100%;
        min-height: 40px;
        padding: 8px 12px;
        border-radius: 11px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--fg-primary);
        font-family: inherit;
        font-size: 13px;
        outline: none;
        transition: border-color 0.15s ease, background 0.15s ease;
      }

      .rp-select option {
        background: var(--bg-card);
        color: var(--fg-primary);
      }

      .rp-select:focus, .rp-input:focus {
        border-color: var(--accent);
        background: var(--bg-input-focus);
      }

      .rp-input::placeholder {
        color: var(--fg-muted);
      }

      .rp-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .rp-row > .rp-input,
      .rp-row > .rp-select {
        flex: 1;
        min-width: 0;
      }

      .rp-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-list > * {
        flex: 0 0 auto;
      }

      .rp-list-item {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--bg-page);
        transition: border-color 0.15s ease, background 0.15s ease;
      }

      .rp-list-item.is-clickable {
        cursor: pointer;
      }

      .rp-list-item.is-clickable:hover {
        border-color: var(--border-strong);
        background: var(--bg-card);
      }

      .rp-list-item.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .rp-item-main {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1;
      }

      .rp-item-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--fg-strong);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .rp-item-meta {
        font-size: 11.5px;
        color: var(--fg-secondary);
        line-height: 1.4;
      }

      .rp-preview-clamp {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .rp-style-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-auto-rows: max-content;
        gap: 8px;
        max-height: 360px;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 2px;
      }

      .rp-style-chip {
        flex: 0 0 auto;
        appearance: none;
        text-align: left;
        padding: 10px 11px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--bg-page);
        color: var(--fg-primary);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 3px;
        transition: all 0.15s ease;
      }

      .rp-style-chip:hover {
        border-color: var(--border-strong);
        background: var(--bg-hover);
      }

      .rp-style-chip.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .rp-style-name {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-style-cat {
        font-size: 11px;
        color: var(--fg-secondary);
      }

      .rp-ext-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-ext-list > * {
        flex: 0 0 auto;
      }

      .rp-ext-row {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 12px;
        border-radius: 11px;
        background: var(--bg-page);
        border: 1px solid var(--border);
      }

      .rp-ext-name {
        font-size: 13px;
        font-weight: 600;
        color: var(--fg-strong);
      }

      .rp-empty {
        flex: 0 0 auto;
        padding: 16px 12px;
        border-radius: 12px;
        background: var(--bg-soft);
        color: var(--fg-secondary);
        font-size: 12.5px;
        text-align: center;
        line-height: 1.5;
      }

      .rp-prompt-scroll {
        max-height: 320px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-right: 2px;
      }

      .rp-prompt-scroll > * {
        flex: 0 0 auto;
      }

      .rp-list-scroll {
        max-height: 300px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 2px;
      }

      .rp-list-scroll::-webkit-scrollbar,
      .rp-prompt-scroll::-webkit-scrollbar,
      .rp-style-grid::-webkit-scrollbar {
        width: 5px;
      }

      .rp-list-scroll::-webkit-scrollbar-thumb,
      .rp-prompt-scroll::-webkit-scrollbar-thumb,
      .rp-style-grid::-webkit-scrollbar-thumb {
        background: var(--border-strong);
        border-radius: 999px;
      }

      /* Theme Picker Button & Mini Popover */
      .rp-theme-btn {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-card);
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease;
      }

      .rp-theme-btn:hover {
        background: var(--bg-hover);
        border-color: var(--border-strong);
      }

      .rp-theme-dot {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--accent);
        box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 3.5px var(--border-strong);
      }

      .rp-theme-popover {
        position: absolute;
        top: 56px;
        right: 14px;
        z-index: 30;
        width: 176px;
        padding: 6px;
        border-radius: 14px;
        background: var(--bg-card);
        border: 1px solid var(--border-strong);
        box-shadow: var(--shadow-float);
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .rp-theme-item {
        flex: 0 0 auto;
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: var(--fg-primary);
        width: 100%;
        padding: 7px 9px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        text-align: left;
        transition: background 0.14s ease, border-color 0.14s ease;
      }

      .rp-theme-item:hover {
        background: var(--bg-hover);
      }

      .rp-theme-item.is-selected {
        background: var(--accent-soft);
        border-color: var(--border-strong);
        color: var(--accent-hover);
      }

      .rp-theme-item-left {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .rp-theme-swatch {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        border: 1.5px solid var(--border-strong);
        flex-shrink: 0;
        position: relative;
      }

      .rp-theme-swatch::after {
        content: "";
        position: absolute;
        inset: 3px;
        border-radius: 50%;
        background: var(--swatch-dot, transparent);
      }

      .rp-theme-check {
        font-size: 12px;
        color: var(--accent);
        flex-shrink: 0;
      }

      /* Global Persistent Launch Footer */
      .rp-footer {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px));
        background: var(--bg-card);
        border-top: 1px solid var(--border);
      }

      .rp-footer-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .rp-footer-summary {
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-strong);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rp-footer-note {
        font-size: 11px;
        color: var(--fg-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rp-launch-btn {
        flex-shrink: 0;
        min-height: 36px;
        padding: 0 14px;
        border-radius: 11px;
        font-size: 12.5px;
      }
    `;
  }

  // ==================== Shadow DOM Mounting & Dragging ====================

  function applySavedFabPosition() {
    if (!fabEl) return;
    const saved = loadStored(KEY_FAB_POS, null);
    if (saved && typeof saved === 'object' && typeof saved.right === 'number' && typeof saved.bottom === 'number') {
      const maxRight = Math.max(12, window.innerWidth - 110);
      const maxBottom = Math.max(12, window.innerHeight - 60);
      const r = Math.max(10, Math.min(maxRight, saved.right));
      const b = Math.max(12, Math.min(maxBottom, saved.bottom));
      fabEl.style.right = `${Math.round(r)}px`;
      fabEl.style.bottom = `${Math.round(b)}px`;
    } else {
      fabEl.style.right = '14px';
      fabEl.style.bottom = '84px';
    }
  }

  function setupFabDrag(el) {
    let startX = 0;
    let startY = 0;
    let baseRight = 14;
    let baseBottom = 84;
    let dragging = false;
    let skipClick = false;

    el.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      baseRight = parseFloat(el.style.right) || 14;
      baseBottom = parseFloat(el.style.bottom) || 84;
      dragging = false;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });

    el.addEventListener('pointermove', (e) => {
      if (!startX && !startY) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 10) {
        dragging = true;
      }
      if (dragging) {
        const nextRight = Math.max(10, Math.min(window.innerWidth - 110, baseRight - dx));
        const nextBottom = Math.max(12, Math.min(window.innerHeight - 60, baseBottom - dy));
        el.style.right = `${Math.round(nextRight)}px`;
        el.style.bottom = `${Math.round(nextBottom)}px`;
      }
    });

    const finishDrag = (e) => {
      if (dragging) {
        skipClick = true;
        saveStored(KEY_FAB_POS, {
          right: parseFloat(el.style.right) || 14,
          bottom: parseFloat(el.style.bottom) || 84,
        });
        setTimeout(() => { skipClick = false; }, 160);
      }
      startX = 0;
      startY = 0;
      dragging = false;
      try { if (e && e.pointerId !== undefined) el.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };

    el.addEventListener('pointerup', finishDrag);
    el.addEventListener('pointercancel', finishDrag);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (skipClick) return;
      openOverlay();
    });
  }

  function ensureMounted() {
    if (hostEl && document.documentElement.contains(hostEl)) return;

    hostEl = document.createElement('div');
    hostEl.id = 'rp-core-capsule-host';
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = buildStyles();
    shadowRoot.appendChild(styleEl);

    fabDotEl = createEl('span', { class: 'rp-fab-dot' });
    fabBadgeEl = createEl('span', { class: 'rp-fab-badge is-hidden' });
    fabEl = createEl('div', {
      class: 'rp-fab is-hidden',
      role: 'button',
      tabindex: '0',
      title: 'RP 中控',
      'aria-label': 'RP 中控',
    }, [
      fabDotEl,
      createEl('span', { text: '中控' }),
      fabBadgeEl,
    ]);
    applySavedFabPosition();
    setupFabDrag(fabEl);

    fileInputEl = createEl('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'is-hidden',
      onchange: handlePresetFileSelected,
    });

    headerStatusEl = createEl('span', { class: 'rp-status-pill', text: '未连接' });
    headerSubEl = createEl('div', { class: 'rp-subtitle', text: '未连接' });

    themeDotEl = createEl('span', { class: 'rp-theme-dot' });
    themeBtnEl = createEl('button', {
      type: 'button',
      class: 'rp-theme-btn',
      title: '切换皮肤',
      'aria-label': '切换皮肤',
      onclick: (e) => {
        e.stopPropagation();
        state.themeMenuOpen = !state.themeMenuOpen;
        if (state.themeMenuOpen) renderThemePopover();
        if (themePopoverEl) themePopoverEl.classList.toggle('is-hidden', !state.themeMenuOpen);
      },
    }, [themeDotEl]);

    themePopoverEl = createEl('div', {
      class: 'rp-theme-popover is-hidden',
      role: 'menu',
      'aria-label': '皮肤选择',
      onclick: (e) => e.stopPropagation(),
    });

    const headerEl = createEl('div', { class: 'rp-header' }, [
      createEl('div', { class: 'rp-header-left' }, [
        createEl('div', { class: 'rp-title-row' }, [
          createEl('h2', { class: 'rp-title', text: 'RP 中控' }),
          headerStatusEl,
        ]),
        headerSubEl,
      ]),
      createEl('div', { class: 'rp-header-actions' }, [
        themeBtnEl,
        createEl('button', {
          type: 'button',
          class: 'rp-icon-btn',
          title: '刷新',
          'aria-label': '刷新',
          text: '↻',
          onclick: () => {
            if (state.themePref === 'auto' && !state.themeFromLiveSync) {
              requestOatCreamTheme();
            }
            if (!state.bridgeWin) {
              pingBridgeFrames();
              showToast('正在检测连接…', 'info');
            } else {
              runAction('refresh', {}, { successToast: '已刷新' });
            }
          },
        }),
        createEl('button', {
          type: 'button',
          class: 'rp-icon-btn',
          title: '关闭',
          'aria-label': '关闭',
          text: '✕',
          onclick: closeOverlay,
        }),
      ]),
    ]);

    tabBarEl = createEl('div', { class: 'rp-tabs', role: 'tablist' });
    toastEl = createEl('div', { class: 'rp-toast', role: 'status', 'aria-live': 'polite' });

    disconnectBannerEl = createEl('div', { class: 'rp-banner' }, [
      createEl('p', {
        class: 'rp-banner-text',
        text: '请先在对话中打开一次「RP 中控」侧边栏以建立连接。',
      }),
      createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '重新检测',
        onclick: () => {
          pingBridgeFrames();
          registerWithQrDock();
          showToast('正在检测连接…', 'info');
        },
      }),
    ]);

    bodyEl = createEl('div', { class: 'rp-body' });
    footerEl = createEl('div', { class: 'rp-footer' });

    drawerEl = createEl('div', {
      class: 'rp-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'RP 中控',
      onclick: (e) => {
        e.stopPropagation();
        closeThemePopover();
      },
    }, [
      createEl('div', { class: 'rp-handle-wrap' }, [createEl('div', { class: 'rp-handle' })]),
      headerEl,
      themePopoverEl,
      tabBarEl,
      toastEl,
      disconnectBannerEl,
      bodyEl,
      footerEl,
      fileInputEl,
    ]);

    backdropEl = createEl('div', {
      class: 'rp-backdrop',
      onclick: () => closeOverlay(),
    }, [drawerEl]);

    shadowRoot.appendChild(fabEl);
    shadowRoot.appendChild(backdropEl);
    (document.body || document.documentElement).appendChild(hostEl);

    resolveAndApplyActiveTheme();
    updateConnectionIndicators();
    renderTabs();
    renderFooter();
  }

  // ==================== Rendering ====================

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopyText(text));
    }
    return Promise.resolve(fallbackCopyText(text));
  }

  function fallbackCopyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function renderThemePopover() {
    if (!themePopoverEl) return;
    clearNode(themePopoverEl);
    for (const item of THEME_CHOICES) {
      const selected = state.themePref === item.id;
      const swatchEl = createEl('span', {
        class: 'rp-theme-swatch',
        style: `background:${item.swatch};--swatch-dot:${item.id === 'auto' ? 'transparent' : item.dot};`,
      });
      themePopoverEl.appendChild(createEl('button', {
        type: 'button',
        role: 'menuitemradio',
        'aria-checked': selected ? 'true' : 'false',
        class: `rp-theme-item${selected ? ' is-selected' : ''}`,
        onclick: (e) => {
          e.stopPropagation();
          selectThemePref(item.id);
        },
      }, [
        createEl('span', { class: 'rp-theme-item-left' }, [
          swatchEl,
          createEl('span', { text: item.label }),
        ]),
        selected ? createEl('span', { class: 'rp-theme-check', text: '✓' }) : null,
      ]));
    }
  }

  function renderFooter() {
    if (!footerEl) return;
    clearNode(footerEl);
    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);
    const canDirectSend = online && norm.canSendChat;

    const cardName = norm.activeCard ? norm.activeCard.title : '未选角色卡';
    const branchName = norm.activeBranch || '未选分支';
    const isFresh = norm.activeBranchObj ? (norm.activeBranchObj.isFresh || norm.activeBranchObj.turnCount === 0) : true;
    const turnCount = norm.activeBranchObj ? norm.activeBranchObj.turnCount : 0;
    const progressLabel = isFresh ? '全新开局' : `续档 · 已玩 ${turnCount} 轮`;
    const summaryText = state.latestState
      ? `${cardName} · ${branchName} · ${progressLabel}`
      : (online ? '加载中...' : '未连接');

    const infoChildren = [
      createEl('div', { class: 'rp-footer-summary', text: summaryText }),
    ];
    if (!canDirectSend) {
      infoChildren.push(createEl('div', { class: 'rp-footer-note', text: '粘贴到新对话即可开始' }));
    }

    const launchBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-primary rp-launch-btn',
      text: canDirectSend
        ? (state.busyAction === 'send_chat_message' ? '正在发送…' : '发送游玩指令')
        : '复制游玩指令',
      disabled: canDirectSend && Boolean(state.busyAction),
      onclick: async () => {
        const cmd = buildApplyMessage(norm);
        if (canDirectSend) {
          await runAction('send_chat_message', { text: cmd }, {
            successToast: '已发送游玩指令',
          });
        } else {
          const copied = await copyTextToClipboard(cmd);
          showToast(copied ? '已复制游玩指令，粘贴到新对话即可开始' : '复制失败，请手动重试', copied ? 'ok' : 'error');
        }
      },
    });

    footerEl.appendChild(createEl('div', { class: 'rp-footer-info' }, infoChildren));
    footerEl.appendChild(launchBtn);
  }

  function renderAll() {
    updateConnectionIndicators();
    renderTabs();
    renderBody();
    renderFooter();
  }

  function renderTabs() {
    if (!tabBarEl) return;
    clearNode(tabBarEl);
    for (const tab of TABS) {
      tabBarEl.appendChild(createEl('button', {
        type: 'button',
        role: 'tab',
        class: `rp-tab-btn${state.activeTab === tab.id ? ' is-active' : ''}`,
        'aria-selected': state.activeTab === tab.id ? 'true' : 'false',
        text: tab.label,
        onclick: () => {
          if (state.activeTab === tab.id) return;
          state.activeTab = tab.id;
          saveStored(KEY_ACTIVE_TAB, tab.id);
          renderTabs();
          renderBody(true);
        },
      }));
    }
  }

  function renderBody(resetScroll) {
    if (!bodyEl) return;
    const prevScrollTop = resetScroll ? 0 : bodyEl.scrollTop;
    clearNode(bodyEl);

    const norm = normalizeState(state.latestState);
    if (state.activeTab === 'switches') {
      renderSwitchesTab(bodyEl, norm);
    } else if (state.activeTab === 'cards') {
      renderCardsTab(bodyEl, norm);
    } else if (state.activeTab === 'writing') {
      renderWritingTab(bodyEl, norm);
    } else if (state.activeTab === 'peripherals') {
      renderPeripheralsTab(bodyEl, norm);
    }

    bodyEl.scrollTop = prevScrollTop;
  }

  // ==================== Tab 1: 开关 ====================

  function getSwitchDisplayState(norm, def) {
    const scope = state.switchScope;
    const gVal = norm.globalSwitches[def.key];
    const cVal = norm.cardSwitches[def.key];
    const bVal = norm.branchSwitches[def.key];
    const eVal = norm.effectiveSwitches[def.key];
    const src = norm.switchSources[def.key];

    if (scope === 'global') {
      return {
        checked: typeof gVal === 'boolean' ? gVal : (typeof eVal === 'boolean' ? eVal : def.defaultValue),
        tag: '',
      };
    }
    if (scope === 'card') {
      const hasCard = typeof cVal === 'boolean';
      const val = hasCard ? cVal : (typeof gVal === 'boolean' ? gVal : (typeof eVal === 'boolean' ? eVal : def.defaultValue));
      return {
        checked: val,
        tag: hasCard ? '本卡' : '',
      };
    }
    const hasBranch = typeof bVal === 'boolean' || src === 'branch';
    const val = typeof eVal === 'boolean'
      ? eVal
      : (typeof bVal === 'boolean' ? bVal : (typeof cVal === 'boolean' ? cVal : (typeof gVal === 'boolean' ? gVal : def.defaultValue)));
    return {
      checked: val,
      tag: hasBranch ? '分支' : '',
    };
  }

  function buildApplyMessage(norm) {
    const enabledNames = [];
    for (const def of ALL_SWITCH_ITEMS) {
      if (def.pending) continue;
      const isOn = typeof norm.effectiveSwitches[def.key] === 'boolean'
        ? norm.effectiveSwitches[def.key]
        : def.defaultValue;
      if (isOn) enabledNames.push(def.label);
    }
    const cardId = norm.activeCardId || (norm.activeCard ? norm.activeCard.id : '');
    const cardTitle = norm.activeCard ? norm.activeCard.title : (cardId || '当前角色卡');
    const branch = norm.activeBranch || 'main';
    const sessionKey = cardId && branch ? `${cardId}__${branch}` : (cardId || branch);
    const isFresh = norm.activeBranchObj ? (norm.activeBranchObj.isFresh || norm.activeBranchObj.turnCount === 0) : true;
    const turnCount = norm.activeBranchObj ? norm.activeBranchObj.turnCount : 0;
    const modeTag = isFresh ? '【全新开局】' : '【续档继承】';
    const presetPart = norm.writing.mode === 'pack_39'
      ? `配置包${norm.writing.styleId ? `（${norm.writing.styleId}）` : ''}`
      : `酒馆预设${norm.activePresetId ? `（${norm.activePresetId}）` : ''}${norm.writing.addonStyleId ? ` + 叠加文风 ${norm.writing.addonStyleId}` : ''}`;
    const enabledPart = enabledNames.length ? enabledNames.join('、') : '无';
    const nextAction = isFresh ? '从开场白正式开始' : `承接第 ${turnCount} 轮进度继续`;
    return `${modeTag}请锁定独立存档坐标：cardId=${cardId}，branch=${branch}，sessionKey=${sessionKey}（角色卡：${cardTitle}，预设：${presetPart}，启用项：${enabledPart}）。本对话窗口仅绑定以上存档分支，不串读或覆盖其他对话窗口与其他分支的进度。请按该坐标读取状态并${nextAction}。`;
  }

  function suggestUniqueBranchName(opening, branches) {
    const cleanBase = String(opening.title || opening.openingId || '存档')
      .replace(/[\\/:*?"<>|丨【】\s]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18) || opening.openingId || 'branch';
    const existing = new Set((branches || []).map((b) => String(b.name || '')));
    if (!existing.has(cleanBase)) return cleanBase;
    let num = 2;
    while (existing.has(`${cleanBase}_${String(num).padStart(2, '0')}`)) {
      num += 1;
    }
    return `${cleanBase}_${String(num).padStart(2, '0')}`;
  }

  function renderSwitchGroupCard(title, items, norm, online) {
    const listEl = createEl('div', { class: 'rp-switch-list' });
    for (const def of items) {
      const info = getSwitchDisplayState(norm, def);
      const rowDisabled = !online || Boolean(state.busyAction);
      const tags = [];
      if (def.pending) tags.push(createEl('span', { class: 'rp-tag is-muted', text: '待接入' }));
      else if (info.tag) tags.push(createEl('span', { class: 'rp-tag', text: info.tag }));

      const toggleEl = createEl('div', {
        class: `rp-toggle${info.checked ? ' is-on' : ''}${def.pending ? ' is-pending' : ''}`,
        'aria-hidden': 'true',
      });

      listEl.appendChild(createEl('div', {
        class: `rp-switch-row${def.pending ? ' is-pending' : ''}${rowDisabled ? ' is-disabled' : ''}`,
        role: 'switch',
        tabindex: rowDisabled ? '-1' : '0',
        'aria-checked': info.checked ? 'true' : 'false',
        onclick: () => {
          if (rowDisabled) return;
          const nextVal = !info.checked;
          runAction('set_switch', {
            scope: state.switchScope,
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
            key: def.key,
            value: nextVal,
          }, {
            successToast: `${def.label}已${nextVal ? '开启' : '关闭'}`,
          });
        },
      }, [
        createEl('div', { class: 'rp-switch-info' }, [
          createEl('div', { class: 'rp-switch-title-line' }, [
            createEl('span', { class: 'rp-switch-name', text: def.label }),
            ...tags,
          ]),
          createEl('div', { class: 'rp-switch-desc', text: def.desc }),
        ]),
        toggleEl,
      ]));
    }

    return createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: title }),
      ]),
      listEl,
    ]);
  }

  function renderSwitchesTab(container, norm) {
    const online = Boolean(state.bridgeWin);

    const segBar = createEl('div', { class: 'rp-segment', role: 'radiogroup', 'aria-label': '作用域' });
    for (const sc of SCOPES) {
      segBar.appendChild(createEl('button', {
        type: 'button',
        class: `rp-seg-btn${state.switchScope === sc.id ? ' is-active' : ''}`,
        text: sc.label,
        onclick: () => {
          state.switchScope = sc.id;
          saveStored(KEY_SWITCH_SCOPE, sc.id);
          renderBody();
        },
      }));
    }

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '作用域' }),
        createEl('button', {
          type: 'button',
          class: 'rp-btn rp-btn-soft rp-btn-sm',
          text: '恢复默认',
          disabled: !online || !norm.activeBranch || !norm.hasBranchOverride || Boolean(state.busyAction),
          onclick: () => {
            runAction('reset_branch_overrides', {
              cardId: norm.activeCardId,
              branch: norm.activeBranch,
            }, {
              successToast: '已恢复默认设置',
            });
          },
        }),
      ]),
      segBar,
    ]));

    container.appendChild(renderSwitchGroupCard('扩展模块', MODULE_SWITCH_GROUP, norm, online));
    container.appendChild(renderSwitchGroupCard('写作选项', WRITING_SWITCH_GROUP, norm, online));
  }

  // ==================== Tab 2: 角色卡 ====================

  function renderCardsTab(container, norm) {
    const online = Boolean(state.bridgeWin);

    const cardSelect = createEl('select', {
      class: 'rp-select',
      disabled: !online || norm.cards.length === 0 || Boolean(state.busyAction),
      onchange: (e) => {
        const nextCardId = e.target.value;
        const targetCard = norm.cards.find((c) => c.id === nextCardId);
        const nextBranch = targetCard?.branches?.[0]?.name || targetCard?.defaultBranch || '';
        runAction('select_card_branch', {
          cardId: nextCardId,
          branch: nextBranch,
          personaId: norm.activePersonaId,
        }, {
          successToast: '已切换角色卡',
        });
      },
    }, norm.cards.length > 0
      ? norm.cards.map((c) => createEl('option', {
          value: c.id,
          text: c.title,
          selected: c.id === norm.activeCardId ? 'selected' : null,
        }))
      : [createEl('option', { value: '', text: online ? '暂无角色卡' : '未连接' })]);

    const personaSelect = createEl('select', {
      class: 'rp-select',
      disabled: !online || norm.personas.length === 0 || Boolean(state.busyAction),
      onchange: (e) => {
        runAction('select_card_branch', {
          cardId: norm.activeCardId,
          branch: norm.activeBranch,
          personaId: e.target.value,
        }, {
          successToast: '已切换主角人设',
        });
      },
    }, norm.personas.length > 0
      ? norm.personas.map((p) => createEl('option', {
          value: p.id,
          text: p.name,
          selected: p.id === norm.activePersonaId ? 'selected' : null,
        }))
      : [createEl('option', { value: '', text: online ? '默认人设' : '未连接' })]);

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '当前会话' }),
      ]),
      createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '角色卡' }),
        cardSelect,
      ]),
      createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '主角人设' }),
        personaSelect,
      ]),
    ]));

    // 存档分支
    const branchListEl = createEl('div', { class: 'rp-list' });
    if (norm.branches.length === 0) {
      branchListEl.appendChild(createEl('div', {
        class: 'rp-empty',
        text: online ? '暂无存档分支' : '连接后显示存档分支',
      }));
    } else {
      for (const b of norm.branches) {
        const isCurrent = b.name === norm.activeBranch;
        const metaParts = [];
        if (b.stage) metaParts.push(b.stage);
        if (b.location) metaParts.push(b.location);
        if (b.updatedAt) metaParts.push(formatDateTime(b.updatedAt));

        const progressBadgeText = (b.isFresh || b.turnCount === 0) ? '新开局' : `已玩 ${b.turnCount} 轮`;

        branchListEl.appendChild(createEl('div', {
          class: `rp-list-item is-clickable${isCurrent ? ' is-active' : ''}`,
          onclick: () => {
            if (!online || isCurrent || state.busyAction) return;
            runAction('select_card_branch', {
              cardId: norm.activeCardId,
              branch: b.name,
              personaId: norm.activePersonaId,
            }, {
              successToast: `已切换至「${b.name}」`,
            });
          },
        }, [
          createEl('div', { class: 'rp-item-main' }, [
            createEl('div', { class: 'rp-switch-title-line' }, [
              createEl('span', { class: 'rp-item-title', text: b.name }),
              createEl('span', { class: `rp-tag${b.isFresh || b.turnCount === 0 ? '' : ' is-muted'}`, text: progressBadgeText }),
            ]),
            metaParts.length > 0 ? createEl('div', { class: 'rp-item-meta', text: metaParts.join(' · ') }) : null,
          ]),
          isCurrent
            ? createEl('span', { class: 'rp-tag', text: '当前' })
            : createEl('span', { class: 'rp-tag is-muted', text: '切换' }),
        ]));
      }
    }

    const forkInput = createEl('input', {
      type: 'text',
      class: 'rp-input',
      placeholder: '新分支名（留空自动命名）',
      value: state.forkNameInput,
      oninput: (e) => { state.forkNameInput = e.target.value; },
    });

    const forkBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-soft',
      text: '新建分叉',
      disabled: !online || !norm.activeCardId || Boolean(state.busyAction),
      onclick: async () => {
        const fromBranch = norm.activeBranch || 'initial';
        const stamp = String(Date.now()).slice(-4);
        const toBranch = state.forkNameInput.trim() || `${fromBranch}_fork_${stamp}`;
        const ack = await runAction('fork_branch', {
          cardId: norm.activeCardId,
          fromBranch,
          at: 'latest',
          toBranch,
        }, {
          successToast: `已创建分叉「${toBranch}」`,
        });
        if (ack) {
          state.forkNameInput = '';
          renderBody();
        }
      },
    });

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '存档分支' }),
        createEl('span', { class: 'rp-card-hint', text: `${norm.branches.length} 条` }),
      ]),
      branchListEl,
      createEl('div', { class: 'rp-row' }, [forkInput, forkBtn]),
    ]));

    // 开场白
    const openingsListEl = createEl('div', { class: 'rp-list rp-list-scroll' });
    const renderOpeningsList = () => {
      clearNode(openingsListEl);
      const q = state.openingQuery.trim().toLowerCase();
      const filtered = norm.openings.filter((o) => {
        if (!q) return true;
        return o.title.toLowerCase().includes(q)
          || o.summary.toLowerCase().includes(q)
          || o.openingId.toLowerCase().includes(q)
          || o.initialLocation.toLowerCase().includes(q);
      });
      if (filtered.length === 0) {
        openingsListEl.appendChild(createEl('div', {
          class: 'rp-empty',
          text: norm.openings.length === 0
            ? (online ? '暂无可选开场白' : '连接后显示开场白')
            : '无匹配开场白',
        }));
        return;
      }
      for (const o of filtered.slice(0, 30)) {
        const subLine = [o.initialTime, o.initialLocation, o.summary].filter(Boolean).join(' · ');
        const isPending = state.pendingOpeningId === o.openingId;
        const itemChildren = [
          createEl('div', { class: 'rp-row', style: 'width:100%;justify-content:space-between;align-items:flex-start;' }, [
            createEl('div', { class: 'rp-item-main' }, [
              createEl('div', { class: 'rp-item-title', text: `${o.index}. ${o.title}` }),
              subLine ? createEl('div', { class: 'rp-item-meta rp-preview-clamp', text: subLine }) : null,
            ]),
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-soft rp-btn-sm',
              text: isPending ? '收起' : '新建独立存档',
              disabled: !online || !norm.activeCardId || Boolean(state.busyAction),
              onclick: () => {
                if (isPending) {
                  state.pendingOpeningId = '';
                  state.pendingOpeningBranchName = '';
                } else {
                  state.pendingOpeningId = o.openingId;
                  state.pendingOpeningBranchName = suggestUniqueBranchName(o, norm.branches);
                }
                renderOpeningsList();
              },
            }),
          ]),
        ];

        if (isPending) {
          const branchInput = createEl('input', {
            type: 'text',
            class: 'rp-input',
            placeholder: '输入独立存档分支名',
            value: state.pendingOpeningBranchName,
            oninput: (e) => { state.pendingOpeningBranchName = e.target.value; },
          });
          const confirmBtn = createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-primary rp-btn-sm',
            text: state.busyAction === 'start_opening' ? '创建中...' : '新建独立存档',
            disabled: !online || !norm.activeCardId || Boolean(state.busyAction),
            onclick: async () => {
              const targetName = state.pendingOpeningBranchName.trim() || suggestUniqueBranchName(o, norm.branches);
              const ack = await runAction('start_opening', {
                cardId: norm.activeCardId,
                openingId: o.openingId,
                branch: targetName,
              }, {
                successToast: `已新建独立存档「${targetName}」`,
              });
              if (ack) {
                state.pendingOpeningId = '';
                state.pendingOpeningBranchName = '';
                renderBody();
              }
            },
          });
          itemChildren.push(createEl('div', { class: 'rp-row', style: 'width:100%;margin-top:8px;' }, [branchInput, confirmBtn]));
        }

        openingsListEl.appendChild(createEl('div', {
          class: 'rp-list-item',
          style: 'flex-direction:column;align-items:stretch;gap:0;',
        }, itemChildren));
      }
    };

    const openingSearchInput = createEl('input', {
      type: 'search',
      class: 'rp-input',
      placeholder: '搜索开场白...',
      value: state.openingQuery,
      oninput: (e) => {
        state.openingQuery = e.target.value;
        renderOpeningsList();
      },
    });
    renderOpeningsList();

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '开场白' }),
        createEl('span', { class: 'rp-card-hint', text: `${norm.openings.length} 个` }),
      ]),
      openingSearchInput,
      openingsListEl,
    ]));

    // 导入角色卡
    const importInput = createEl('input', {
      type: 'text',
      class: 'rp-input',
      placeholder: '粘贴 PNG / JSON 角色卡路径',
      value: state.importCardPath,
      oninput: (e) => { state.importCardPath = e.target.value; },
    });

    const importBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-primary',
      text: '导入',
      disabled: !online || !norm.canSendChat || Boolean(state.busyAction),
      onclick: async () => {
        const cardPath = state.importCardPath.trim();
        const text = cardPath
          ? `请导入角色卡「${cardPath}」并完成解析与开局建档。`
          : '请引导我导入一张新的 PNG 或 JSON 角色卡并完成建档。';
        const ack = await runAction('send_chat_message', { text }, {
          successToast: '已发送导入指令',
        });
        if (ack && cardPath) {
          state.importCardPath = '';
          renderBody();
        }
      },
    });

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '导入角色卡' }),
      ]),
      createEl('div', { class: 'rp-row' }, [importInput, importBtn]),
    ]));
  }

  // ==================== Tab 3: 预设 ====================

  function normalizePresetPrompts(rawData) {
    if (!rawData) return [];
    const list = Array.isArray(rawData) ? rawData
      : (Array.isArray(rawData.prompts) ? rawData.prompts : []);
    return list.map((item, idx) => ({
      index: typeof item.index === 'number' ? item.index : idx,
      identifier: String(item.identifier ?? item.id ?? idx),
      name: String(item.name ?? item.identifier ?? `条目 #${idx + 1}`),
      role: String(item.role ?? ''),
      enabled: item.enabled !== undefined ? Boolean(item.enabled) : true,
      marker: Boolean(item.marker),
      preview: String(item.preview ?? item.content ?? '').slice(0, 80),
    }));
  }

  async function loadPresetDetail(presetId, force) {
    if (!presetId || !state.bridgeWin) return;
    if (!force && (state.presetDetailCache[presetId] || state.presetLoadingId === presetId)) return;
    state.presetLoadingId = presetId;
    if (state.open) renderBody();
    try {
      const ack = await sendBridgeAction('get_preset_detail', { presetId });
      const detailObj = ack?.data ?? ack ?? {};
      state.presetDetailCache[presetId] = {
        prompts: normalizePresetPrompts(detailObj),
        loadedAt: Date.now(),
      };
    } catch (err) {
      showToast(err?.message || '读取条目失败', 'error');
    } finally {
      if (state.presetLoadingId === presetId) state.presetLoadingId = '';
      if (state.open) renderBody();
    }
  }

  function handlePresetFileSelected(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (fileInputEl) fileInputEl.value = '';
    if (!file) return;
    if (!state.themeFromLiveSync) {
      requestOatCreamTheme();
    }
    if (!state.bridgeWin) {
      showToast('请先建立连接后再导入', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      try {
        JSON.parse(text);
      } catch {
        showToast('文件不是有效的 JSON 格式', 'error');
        return;
      }
      const norm = normalizeState(state.latestState);
      const baseName = file.name.replace(/\.json$/i, '');
      runAction('import_preset', {
        name: baseName,
        jsonData: text,
        activate: true,
        cardId: norm.activeCardId,
      }, {
        successToast: `已导入「${baseName}」`,
      });
    };
    reader.onerror = () => {
      showToast('读取文件失败', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }

  function renderWritingTab(container, norm) {
    const online = Boolean(state.bridgeWin);
    const isPackMode = norm.writing.mode === 'pack_39';

    const modeSeg = createEl('div', { class: 'rp-segment', role: 'radiogroup', 'aria-label': '预设模式' }, [
      createEl('button', {
        type: 'button',
        class: `rp-seg-btn${!isPackMode ? ' is-active' : ''}`,
        text: '酒馆预设',
        disabled: !online || Boolean(state.busyAction),
        onclick: () => {
          if (!isPackMode) return;
          runAction('set_writing_mode', {
            scope: 'global',
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
            mode: 'st_preset',
            addonStyleId: norm.writing.addonStyleId,
          }, {
            successToast: '已切换为酒馆预设',
          });
        },
      }),
      createEl('button', {
        type: 'button',
        class: `rp-seg-btn${isPackMode ? ' is-active' : ''}`,
        text: '配置包',
        disabled: !online || Boolean(state.busyAction),
        onclick: () => {
          if (isPackMode) return;
          runAction('set_writing_mode', {
            scope: 'global',
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
            mode: 'pack_39',
            styleId: norm.writing.styleId,
          }, {
            successToast: '已切换为配置包',
          });
        },
      }),
    ]);

    container.appendChild(createEl('div', { class: 'rp-card' }, [modeSeg]));

    if (!isPackMode) {
      const activePresetId = norm.activePresetId;
      const cachedDetail = activePresetId ? state.presetDetailCache[activePresetId] : null;
      if (online && activePresetId && !cachedDetail && state.presetLoadingId !== activePresetId) {
        setTimeout(() => loadPresetDetail(activePresetId, false), 0);
      }

      const presetSelect = createEl('select', {
        class: 'rp-select',
        disabled: !online || norm.presets.length === 0 || Boolean(state.busyAction),
        onchange: async (e) => {
          const nextId = e.target.value;
          const ack = await runAction('select_preset', {
            presetId: nextId,
            cardId: norm.activeCardId,
          }, {
            successToast: '已切换预设',
          });
          if (ack) {
            loadPresetDetail(nextId, true);
          }
        },
      }, norm.presets.length > 0
        ? norm.presets.map((p) => {
            const suffix = p.enabledPrompts !== null && p.totalPrompts !== null
              ? ` (${p.enabledPrompts}/${p.totalPrompts})`
              : '';
            return createEl('option', {
              value: p.id,
              text: `${p.name}${suffix}`,
              selected: p.id === activePresetId ? 'selected' : null,
            });
          })
        : [createEl('option', { value: '', text: online ? '暂无预设' : '未连接' })]);

      const importBtn = createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '导入 JSON',
        disabled: !online || Boolean(state.busyAction),
        onclick: () => {
          if (fileInputEl) fileInputEl.click();
        },
      });

      const promptListWrap = createEl('div', { class: 'rp-prompt-scroll' });

      const renderPromptList = () => {
        clearNode(promptListWrap);
        if (!online) {
          promptListWrap.appendChild(createEl('div', { class: 'rp-empty', text: '连接后显示预设条目' }));
          return;
        }
        if (state.presetLoadingId === activePresetId && !cachedDetail) {
          promptListWrap.appendChild(createEl('div', { class: 'rp-empty', text: '正在加载条目...' }));
          return;
        }
        const prompts = cachedDetail ? cachedDetail.prompts : [];
        const q = state.presetPromptQuery.trim().toLowerCase();
        const filtered = prompts.filter((item) => {
          if (state.presetOnlyEnabled && !item.enabled) return false;
          if (!q) return true;
          return item.name.toLowerCase().includes(q)
            || item.identifier.toLowerCase().includes(q)
            || item.role.toLowerCase().includes(q)
            || item.preview.toLowerCase().includes(q);
        });
        if (filtered.length === 0) {
          promptListWrap.appendChild(createEl('div', {
            class: 'rp-empty',
            text: prompts.length === 0 ? '暂无预设条目' : '无匹配条目',
          }));
          return;
        }
        for (const item of filtered) {
          const disabled = !online || Boolean(state.busyAction);
          promptListWrap.appendChild(createEl('div', {
            class: `rp-switch-row${disabled ? ' is-disabled' : ''}`,
            role: 'switch',
            'aria-checked': item.enabled ? 'true' : 'false',
            onclick: async () => {
              if (disabled) return;
              const nextEnabled = !item.enabled;
              const ack = await runAction('toggle_preset_prompt', {
                presetId: activePresetId,
                identifier: item.identifier,
                enabled: nextEnabled,
                cardId: norm.activeCardId,
              }, {
                successToast: `「${trimShort(item.name, 14)}」已${nextEnabled ? '启用' : '关闭'}`,
              });
              if (ack) {
                item.enabled = nextEnabled;
                renderBody();
              }
            },
          }, [
            createEl('div', { class: 'rp-switch-info' }, [
              createEl('div', { class: 'rp-switch-title-line' }, [
                createEl('span', { class: 'rp-switch-name', text: item.name }),
                item.role ? createEl('span', { class: 'rp-tag is-muted', text: item.role }) : null,
                item.marker ? createEl('span', { class: 'rp-tag is-muted', text: '占位' }) : null,
              ]),
              item.preview ? createEl('div', { class: 'rp-switch-desc rp-preview-clamp', text: item.preview }) : null,
            ]),
            createEl('div', { class: `rp-toggle${item.enabled ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
          ]));
        }
      };

      const promptSearch = createEl('input', {
        type: 'search',
        class: 'rp-input',
        placeholder: '搜索条目...',
        value: state.presetPromptQuery,
        oninput: (e) => {
          state.presetPromptQuery = e.target.value;
          renderPromptList();
        },
      });

      const onlyEnabledBtn = createEl('button', {
        type: 'button',
        class: `rp-btn rp-btn-sm${state.presetOnlyEnabled ? ' rp-btn-active' : ' rp-btn-soft'}`,
        text: '仅看已启用',
        onclick: () => {
          state.presetOnlyEnabled = !state.presetOnlyEnabled;
          onlyEnabledBtn.className = `rp-btn rp-btn-sm${state.presetOnlyEnabled ? ' rp-btn-active' : ' rp-btn-soft'}`;
          renderPromptList();
        },
      });

      renderPromptList();

      const countHint = cachedDetail
        ? `${cachedDetail.prompts.filter((x) => x.enabled).length} / ${cachedDetail.prompts.length}`
        : '';

      container.appendChild(createEl('div', { class: 'rp-card' }, [
        createEl('div', { class: 'rp-card-head' }, [
          createEl('h3', { class: 'rp-card-title', text: '酒馆预设' }),
          countHint ? createEl('span', { class: 'rp-card-hint', text: countHint }) : null,
        ]),
        createEl('div', { class: 'rp-row' }, [presetSelect, importBtn]),
        createEl('div', { class: 'rp-row' }, [promptSearch, onlyEnabledBtn]),
        promptListWrap,
      ]));

      // 叠加文风
      const overlaySelect = createEl('select', {
        class: 'rp-select',
        disabled: !online || Boolean(state.busyAction),
        onchange: (e) => {
          const nextAddon = e.target.value;
          runAction('set_writing_mode', {
            scope: 'global',
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
            mode: 'st_preset',
            addonStyleId: nextAddon,
          }, {
            successToast: nextAddon ? `已叠加文风 #${nextAddon}` : '已取消叠加文风',
          });
        },
      }, [
        createEl('option', {
          value: '',
          text: '无',
          selected: !norm.writing.addonStyleId ? 'selected' : null,
        }),
        ...norm.styles39.map((s) => createEl('option', {
          value: s.code || s.id,
          text: `${s.code ? `${s.code} · ` : ''}${s.name}${s.category ? `（${s.category}）` : ''}`,
          selected: (s.code === norm.writing.addonStyleId || s.id === norm.writing.addonStyleId) ? 'selected' : null,
        })),
      ]);

      container.appendChild(createEl('div', { class: 'rp-card' }, [
        createEl('div', { class: 'rp-card-head' }, [
          createEl('h3', { class: 'rp-card-title', text: '叠加文风' }),
        ]),
        overlaySelect,
      ]));
    } else {
      const styleGridWrap = createEl('div', { class: 'rp-style-grid' });
      const renderStyleGrid = () => {
        clearNode(styleGridWrap);
        const q = state.styleQuery.trim().toLowerCase();
        const filtered = norm.styles39.filter((s) => {
          if (!q) return true;
          return s.name.toLowerCase().includes(q)
            || s.code.toLowerCase().includes(q)
            || s.category.toLowerCase().includes(q)
            || s.worldview.toLowerCase().includes(q)
            || s.vibe.toLowerCase().includes(q);
        });
        if (filtered.length === 0) {
          styleGridWrap.style.display = 'block';
          styleGridWrap.appendChild(createEl('div', {
            class: 'rp-empty',
            text: norm.styles39.length === 0
              ? (online ? '暂无文风列表' : '连接后显示文风列表')
              : '无匹配文风',
          }));
          return;
        }
        styleGridWrap.style.display = 'grid';
        for (const s of filtered) {
          const active = s.code === norm.writing.styleId || s.id === norm.writing.styleId || s.name === norm.writing.styleId;
          styleGridWrap.appendChild(createEl('button', {
            type: 'button',
            class: `rp-style-chip${active ? ' is-active' : ''}`,
            disabled: !online || Boolean(state.busyAction),
            onclick: () => {
              runAction('set_writing_mode', {
                scope: 'global',
                cardId: norm.activeCardId,
                branch: norm.activeBranch,
                mode: 'pack_39',
                styleId: s.code || s.id,
              }, {
                successToast: `已选用「${s.name}」`,
              });
            },
          }, [
            createEl('span', { class: 'rp-style-name', text: `${s.code ? `${s.code} · ` : ''}${s.name}` }),
            createEl('span', { class: 'rp-style-cat', text: s.vibe || s.category || (active ? '已选中' : '') }),
          ]));
        }
      };

      const styleSearch = createEl('input', {
        type: 'search',
        class: 'rp-input',
        placeholder: '搜索文风...',
        value: state.styleQuery,
        oninput: (e) => {
          state.styleQuery = e.target.value;
          renderStyleGrid();
        },
      });

      const clearBtn = createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '清除',
        disabled: !online || !norm.writing.styleId || Boolean(state.busyAction),
        onclick: () => {
          runAction('set_writing_mode', {
            scope: 'global',
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
            mode: 'pack_39',
            styleId: '',
          }, {
            successToast: '已清除文风选择',
          });
        },
      });

      renderStyleGrid();

      container.appendChild(createEl('div', { class: 'rp-card' }, [
        createEl('div', { class: 'rp-row' }, [styleSearch, clearBtn]),
        styleGridWrap,
      ]));
    }
  }

  // ==================== Tab 4: 扩展 ====================

  function renderPeripheralsTab(container, norm) {
    const online = Boolean(state.bridgeWin);
    const igs = norm.igsAssets;
    const p = norm.peripherals;

    const filesCount = typeof igs.sourceFilesCount === 'number' ? igs.sourceFilesCount : 0;
    const imagesCount = typeof igs.sourceImagesCount === 'number' ? igs.sourceImagesCount : 0;
    const igsInstalled = Boolean(igs.igsPluginInstalled ?? p.igsStage?.installed);
    const isLinked = Boolean(
      igs.linked ?? igs.isLinked ?? (igs.filesLinked && igs.imagesLinked) ?? (igs.mode === 'linked' || igs.mode === 'junction'),
    );

    const statusLabel = isLinked ? '已直连' : (igsInstalled ? '已安装' : '未安装');
    const statusMuted = !isLinked && !igsInstalled;

    const igsCardChildren = [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: 'igs-stage' }),
        createEl('span', {
          class: `rp-tag${statusMuted ? ' is-muted' : ''}`,
          text: statusLabel,
        }),
      ]),
      createEl('p', {
        class: 'rp-card-hint',
        text: online
          ? `配置与字体 ${filesCount} 项 · 立绘图片 ${imagesCount} 张`
          : '配置与字体 — 项 · 立绘图片 — 张',
      }),
      createEl('p', {
        class: 'rp-card-hint',
        text: isLinked
          ? '已通过目录直连挂载给 igs-stage，不占额外空间'
          : '通过目录直连挂载给 igs-stage，不复制文件、不占额外空间',
      }),
      isLinked
        ? createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-soft rp-btn-full',
            text: state.busyAction === 'unlink_igs_assets' ? '正在断开…' : '断开直连',
            disabled: !online || Boolean(state.busyAction),
            onclick: async () => {
              const ack = await runAction('unlink_igs_assets', {}, {
                successToast: '已断开素材直连',
              });
              if (ack) {
                state.lastIgsSyncResult = null;
                renderBody();
              }
            },
          })
        : createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-primary rp-btn-full',
            text: state.busyAction === 'sync_igs_assets' ? '正在直连…' : '直连工作区素材',
            disabled: !online || Boolean(state.busyAction),
            onclick: async () => {
              const ack = await runAction('sync_igs_assets', {}, {
                successToast: '已直连工作区素材',
              });
              if (ack && ack.data) {
                state.lastIgsSyncResult = ack.data;
                renderBody();
              }
            },
          }),
    ];

    if (state.lastIgsSyncResult && typeof state.lastIgsSyncResult.total === 'number') {
      const r = state.lastIgsSyncResult;
      igsCardChildren.push(createEl('p', {
        class: 'rp-card-hint',
        text: `本次共检查 ${r.total} 项，更新 ${r.copied} 项，跳过 ${r.skipped ?? 0} 项。`,
      }));
    }

    container.appendChild(createEl('div', { class: 'rp-card' }, igsCardChildren));

    const extEntries = [
      { name: 'igs-stage', info: norm.extensions.igsStage || p.igsStage },
      { name: 'trpg-table', info: norm.extensions.trpgTable || p.trpgTable },
      { name: 'shujuku-agy', info: norm.extensions.shujukuAgy || p.shujukuAgy || norm.extensions.shujuku || p.shujuku },
      { name: 'oat-cream', info: norm.extensions.oatCream || p.oatCream },
    ];

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '已检测扩展' }),
      ]),
      createEl('div', { class: 'rp-ext-list' }, extEntries.map((item) => {
        const installed = Boolean(item.info?.installed);
        return createEl('div', { class: 'rp-ext-row' }, [
          createEl('span', { class: 'rp-ext-name', text: item.name }),
          createEl('span', {
            class: `rp-tag${installed ? '' : ' is-muted'}`,
            text: installed ? '已安装' : '未安装',
          }),
        ]);
      })),
    ]));
  }

  // ==================== Global Events & Startup ====================

  window.addEventListener('message', handleWindowMessage);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.open) {
      if (state.themeMenuOpen) closeThemePopover();
      else closeOverlay();
    }
  });

  window.addEventListener('resize', () => {
    applySavedFabPosition();
  });

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开 / 关闭 RP 中控', toggleOverlay);
    GM_registerMenuCommand('刷新 RP 中控状态', () => {
      registerWithQrDock();
      if (state.bridgeWin) {
        runAction('refresh', {}, { successToast: '已刷新' });
      } else {
        pingBridgeFrames();
      }
    });
    GM_registerMenuCommand('重置悬浮球位置', () => {
      saveStored(KEY_FAB_POS, null);
      applySavedFabPosition();
    });
  }

  function init() {
    ensureMounted();
    registerWithQrDock();
    queryQrDockStatus();
    pingBridgeFrames();
    requestOatCreamTheme();

    setTimeout(() => {
      registerWithQrDock();
      queryQrDockStatus();
      if (!state.bridgeWin) pingBridgeFrames();
      if (!state.themeFromLiveSync) requestOatCreamTheme();
    }, 500);

    setTimeout(() => {
      registerWithQrDock();
      if (!state.bridgeWin) pingBridgeFrames();
      if (!state.themeFromLiveSync) requestOatCreamTheme();
    }, 1500);

    setTimeout(() => {
      state.fallbackReady = true;
      updateFabVisibility();
      registerWithQrDock();
    }, DOCK_FALLBACK_DELAY_MS);

    setInterval(() => {
      registerWithQrDock();
      if (!state.bridgeWin) pingBridgeFrames();
      if (!state.themeFromLiveSync) requestOatCreamTheme();
    }, DOCK_HEARTBEAT_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
