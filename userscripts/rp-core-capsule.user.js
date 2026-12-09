// ==UserScript==
// @name         RP 月台胶囊
// @namespace    rp-studio-rp-core-capsule
// @version      0.6.1
// @description  Antigravity 网页端 RP 月台浮层，接入底部胶囊栏管理多对话绑定、模块开关、RP 罗盘、角色卡细调、写作模块预览改名与重 Roll 翻页。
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
  const KEY_SWIPE_FOLD = 'rp_core_capsule_swipe_fold_v1';

  const MODULE_SWITCH_GROUP = [
    {
      key: 'igs_stage',
      label: '演出舞台',
      desc: 'Galgame 立绘与逐句演出',
      pending: false,
      defaultValue: false,
    },
    {
      key: 'trpg_table',
      label: 'RP 罗盘',
      desc: '状态速览、掷骰检定与行动条',
      pending: false,
      defaultValue: false,
    },
    {
      key: 'shujuku',
      label: '轻忆数据库',
      desc: '表格与长期记忆',
      pending: false,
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
    { id: 'writing', label: '写作' },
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
    swipeFoldEnabled: loadStored(KEY_SWIPE_FOLD, true) !== false,
    rerollPanelOpen: false,
    rerollDirection: '',
    rerollRollbackDb: true,
    rerollBusy: false,
    bindConvId: '',
    bindCardId: '',
    bindBranch: '',
    bindMode: 'resume',
    bindNewBranchName: '',
    bindDisplayTitle: '',
    bindTitleTouched: false,
    renamingConvId: '',
    renamingDraft: '',
    moduleQuery: '',
    moduleOnlyEnabled: false,
    moduleScope: 'branch',
    moduleResetConfirm: false,
    expandedModuleGroups: new Set(['00_核心底线', 'styles_39']),
    previewModuleId: '',
    previewModuleCache: {},
    previewModuleLoadingId: '',
    renamingModuleId: '',
    renamingModuleDraft: '',
    diceOpen: false,
    diceExpr: '1d100',
    diceTarget: '',
    diceHistory: [],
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
  let rerollCardEl = null;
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

    const rawReroll = isPlainObject(r.rerollState) ? r.rerollState : {};
    const rerollVersions = Array.isArray(rawReroll.versions)
      ? rawReroll.versions.map((v, idx) => ({
          index: idx,
          text: String(v?.text || ''),
          note: String(v?.note || ''),
          createdAt: String(v?.createdAt || ''),
        }))
      : [];
    const rerollActiveIndex = rerollVersions.length > 0
      ? Math.max(0, Math.min(rerollVersions.length - 1, Number(rawReroll.activeIndex) || 0))
      : 0;
    const rerollState = {
      turnId: String(rawReroll.turnId || ''),
      activeIndex: rerollActiveIndex,
      versions: rerollVersions,
      hasDbSnapshot: Boolean(rawReroll.hasDbSnapshot),
      latestDbSnapshotId: String(rawReroll.latestDbSnapshotId || ''),
    };

    const conversations = Array.isArray(r.conversations)
      ? r.conversations.map((c) => ({
          id: String(c?.id || ''),
          title: String(c?.title || ''),
          updatedAt: String(c?.updatedAt || ''),
        })).filter((c) => c.id)
      : [];
    const conversationBindings = isPlainObject(r.conversationBindings) ? r.conversationBindings : {};
    const rawBindingList = Array.isArray(r.conversationBindingList)
      ? r.conversationBindingList
      : Object.values(conversationBindings);
    const conversationBindingList = rawBindingList
      .filter((b) => isPlainObject(b) && (b.conversationId || b.id))
      .map((b) => {
        const cid = String(b.conversationId || b.id || '');
        const cId = String(b.cardId || '');
        const br = String(b.branch || '');
        return {
          conversationId: cid,
          conversationTitle: String(b.conversationTitle || ''),
          displayTitle: String(b.displayTitle || ''),
          cardId: cId,
          branch: br,
          sessionKey: String(b.sessionKey || (cId && br ? `${cId}__${br}` : '')),
          bindMode: b.bindMode === 'new_branch' ? 'new_branch' : 'resume',
          memoryEnabled: b.memoryEnabled !== false,
          slotNumber: Number(b.slotNumber) || 0,
          resumeSeq: Number(b.resumeSeq) || 1,
          customTitle: Boolean(b.customTitle),
          titleSynced: Boolean(b.titleSynced),
          titleSyncError: String(b.titleSyncError || ''),
        };
      });
    const branchSlots = isPlainObject(r.branchSlots) ? r.branchSlots : {};
    const lastActiveBinding = isPlainObject(r.lastActiveBinding) && r.lastActiveBinding.cardId && r.lastActiveBinding.branch
      ? {
          cardId: String(r.lastActiveBinding.cardId || ''),
          cardName: String(r.lastActiveBinding.cardName || r.lastActiveBinding.cardId || ''),
          branch: String(r.lastActiveBinding.branch || ''),
          displayTitle: String(r.lastActiveBinding.displayTitle || ''),
          updatedAt: String(r.lastActiveBinding.updatedAt || ''),
        }
      : null;
    const rawWm = isPlainObject(r.writingModules) ? r.writingModules : {};
    const writingModules = {
      stats: isPlainObject(rawWm.stats)
        ? {
            total: Number(rawWm.stats.total) || 0,
            enabledCount: Number(rawWm.stats.enabledCount) || 0,
            activeStyleTitle: String(rawWm.stats.activeStyleTitle || ''),
          }
        : { total: 0, enabledCount: 0, activeStyleTitle: '' },
      groups: Array.isArray(rawWm.groups)
        ? rawWm.groups.map((g) => ({
            key: String(g.key || ''),
            label: String(g.label || g.key || ''),
            order: Number(g.order) || 0,
            enabledCount: Number(g.enabledCount) || 0,
            totalCount: Number(g.totalCount) || 0,
            items: Array.isArray(g.items)
              ? g.items.map((m) => ({
                  id: String(m.id || ''),
                  title: String(m.title || ''),
                  group: String(m.group || g.key || ''),
                  selection: String(m.selection || 'multi'),
                  singleKey: String(m.singleKey || ''),
                  defaultEnabled: Boolean(m.defaultEnabled),
                  enabled: Boolean(m.enabled),
                  source: String(m.source || 'default'),
                  order: Number(m.order) || 0,
                }))
              : [],
          }))
        : [],
    };

    return {
      activeCardId,
      activeCard,
      activeBranch,
      activeBranchObj,
      activePersonaId,
      lastActiveBinding,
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
      writingModules,
      presets: presetsList,
      activePresetId,
      activePresetDetail: isPlainObject(r.activePresetDetail) ? r.activePresetDetail : null,
      styles39,
      igsAssets,
      peripherals,
      extensions,
      rerollState,
      conversations,
      conversationBindings,
      conversationBindingList,
      branchSlots,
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
      label: '月台',
      title: 'RP 月台',
      order: 35,
      online: Boolean(state.bridgeWin),
      badge: getCurrentBadge(),
      icon: '',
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
        reject(new Error('请先在对话中打开一次「RP 月台」侧边栏以建立连接'));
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
    syncAllSwipeThemeStyles();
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
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        border: none;
        background: var(--bg-card);
        background: color-mix(in srgb, var(--bg-card) 96%, transparent);
        color: var(--fg-primary);
        box-shadow: var(--cream-panel-shadow, 0 6px 18px rgba(0, 0, 0, 0.13));
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        cursor: pointer;
        user-select: none;
        touch-action: none;
        -webkit-tap-highlight-color: transparent;
        font-size: 11.5px;
        font-weight: 500;
        line-height: 1.4;
        transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
      }

      .rp-fab:hover {
        background: var(--bg-page);
      }

      .rp-fab:active {
        transform: scale(0.97);
      }

      .rp-fab-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--fg-muted);
        flex-shrink: 0;
        transition: background 0.2s ease;
      }

      .rp-fab-dot.is-online {
        background: var(--accent);
        box-shadow: 0 0 0 2px var(--accent-soft);
      }

      .rp-fab-badge {
        max-width: 68px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 10px;
        font-weight: 500;
        line-height: 1.2;
        padding: 1px 6px;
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
        min-width: 34px;
        height: 34px;
        padding: 0 10px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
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
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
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
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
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
        line-height: 1;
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
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--accent);
        flex-shrink: 0;
      }

      /* In-Drawer Reroll Hand-Journal Card */
      .rp-reroll-panel {
        flex-shrink: 0;
        max-height: 54%;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 12px 14px;
        background: var(--bg-soft);
        border-top: 1px solid var(--border-strong);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .rp-reroll-panel::-webkit-scrollbar {
        width: 5px;
      }

      .rp-reroll-panel::-webkit-scrollbar-thumb {
        background: var(--border-strong);
        border-radius: 999px;
      }

      .rp-reroll-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-reroll-title {
        font-size: 13.5px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-reroll-textarea {
        width: 100%;
        min-height: 62px;
        max-height: 120px;
        resize: vertical;
        padding: 9px 11px;
        border-radius: 11px;
        border: 1px solid var(--border-strong);
        background: var(--bg-card);
        color: var(--fg-strong);
        font-family: inherit;
        font-size: 12.5px;
        line-height: 1.5;
        outline: none;
        transition: border-color 0.15s ease, background 0.15s ease;
      }

      .rp-reroll-textarea:focus {
        border-color: var(--accent);
        background: var(--bg-page);
      }

      .rp-reroll-textarea::placeholder {
        color: var(--fg-muted);
      }

      .rp-reroll-check-wrap {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .rp-reroll-check-row {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 500;
        color: var(--fg-primary);
        cursor: pointer;
        user-select: none;
      }

      .rp-reroll-check-row.is-disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .rp-reroll-check-row input[type="checkbox"] {
        width: 15px;
        height: 15px;
        margin: 0;
        accent-color: var(--accent);
        cursor: inherit;
      }

      .rp-reroll-hint {
        font-size: 11px;
        color: var(--fg-secondary);
        padding-left: 23px;
      }

      .rp-reroll-btn-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .rp-reroll-btn-row .rp-btn {
        min-height: 36px;
        padding: 0 10px;
        font-size: 12.5px;
      }

      .rp-swipe-history {
        padding: 10px 11px;
        border-radius: 12px;
        background: var(--bg-card);
        border: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-swipe-history-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-swipe-history-title {
        font-size: 12px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-swipe-pager {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .rp-swipe-nav-btn {
        appearance: none;
        width: 26px;
        height: 26px;
        padding: 0;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--bg-soft);
        color: var(--fg-primary);
        font-size: 11px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.15s ease, color 0.15s ease;
      }

      .rp-swipe-nav-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .rp-swipe-nav-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .rp-swipe-counter {
        min-width: 44px;
        text-align: center;
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-strong);
        font-variant-numeric: tabular-nums;
      }

      .rp-swipe-note {
        font-size: 11px;
        color: var(--accent-hover);
        background: var(--accent-soft);
        padding: 3px 8px;
        border-radius: 8px;
        line-height: 1.4;
      }

      .rp-swipe-preview {
        font-size: 12px;
        line-height: 1.5;
        color: var(--fg-secondary);
        background: var(--bg-page);
        border: 1px solid var(--border);
        border-radius: 9px;
        padding: 8px 9px;
        max-height: 82px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .rp-swipe-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-swipe-actions .rp-btn {
        min-height: 32px;
        padding: 0 11px;
        font-size: 12px;
      }

      /* Conversation Binding Management */
      .rp-bind-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-bind-list > * {
        flex: 0 0 auto;
      }

      .rp-bind-item {
        padding: 10px 11px;
        border-radius: 12px;
        background: var(--bg-page);
        border: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-bind-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-bind-info {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        flex: 1;
      }

      .rp-bind-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--fg-strong);
        word-break: break-all;
        line-height: 1.35;
      }

      .rp-bind-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
        font-size: 11.5px;
        color: var(--fg-secondary);
      }

      .rp-bind-btns {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
      }

      .rp-bind-rename-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .rp-bind-rename-row .rp-input {
        flex: 1;
        min-width: 0;
      }

      .rp-bind-mem-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 6px;
        border-top: 1px dashed var(--border);
      }

      .rp-bind-mem-switch {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        user-select: none;
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-primary);
      }

      .rp-bind-mem-switch.is-disabled {
        opacity: 0.52;
        cursor: not-allowed;
      }

      .rp-bind-form {
        display: flex;
        flex-direction: column;
        gap: 9px;
        padding: 11px;
        border-radius: 12px;
        background: var(--bg-soft);
        border: 1px solid var(--border);
      }

      .rp-bind-form-title {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-bind-title-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .rp-bind-submit-btn {
        width: 100%;
      }

      /* 一键续玩上一分支快捷条 */
      .rp-quick-resume-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 11px;
        border-radius: 12px;
        border: 1px solid var(--border-strong);
        background: var(--accent-soft);
      }

      .rp-quick-resume-info {
        min-width: 0;
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .rp-quick-resume-title {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--fg-strong);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .rp-quick-resume-sub {
        font-size: 11px;
        color: var(--fg-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* 极简写作模块热插拔面板 */
      .rp-mod-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .rp-mod-stat {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11.5px;
        color: var(--fg-secondary);
      }

      .rp-mod-hint {
        font-size: 11px;
        color: var(--fg-muted);
        line-height: 1.45;
      }

      .rp-mod-confirm {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 10px;
        border: 1px solid var(--border-strong);
        background: var(--bg-soft);
        font-size: 12px;
        color: var(--fg-strong);
      }

      .rp-mod-confirm-btns {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .rp-mod-group-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-mod-group {
        border: 1px solid var(--border);
        border-radius: 12px;
        background: var(--bg-card);
        overflow: hidden;
      }

      .rp-mod-group-head {
        width: 100%;
        border: none;
        background: var(--bg-soft);
        color: var(--fg-strong);
        padding: 10px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
        font-family: inherit;
        text-align: left;
      }

      .rp-mod-group-head:hover {
        background: var(--bg-hover);
      }

      .rp-mod-group-left {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .rp-mod-group-arrow {
        font-size: 10px;
        color: var(--fg-secondary);
        width: 12px;
        text-align: center;
        flex-shrink: 0;
      }

      .rp-mod-group-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .rp-mod-chip-grid {
        padding: 10px;
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        border-top: 1px solid var(--border);
      }

      .rp-mod-chip {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-soft);
        color: var(--fg-primary);
        border-radius: 999px;
        padding: 6px 11px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.2;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
        max-width: 100%;
        transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      }

      .rp-mod-chip:hover:not(:disabled) {
        background: var(--bg-hover);
        border-color: var(--border-strong);
      }

      .rp-mod-chip.is-on {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
        font-weight: 600;
      }

      .rp-mod-chip.is-on:hover:not(:disabled) {
        background: var(--accent-hover);
        border-color: var(--accent-hover);
      }

      .rp-mod-chip:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .rp-mod-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        border: 1.5px solid currentColor;
        flex-shrink: 0;
        opacity: 0.72;
      }

      .rp-mod-chip.is-on .rp-mod-dot {
        background: currentColor;
        opacity: 1;
      }

      /* 写作模块双操作列表 + 预览改名卡片 */
      .rp-mod-item-list {
        display: flex;
        flex-direction: column;
        border-top: 1px solid var(--border);
      }

      .rp-mod-item-wrap {
        border-bottom: 1px solid var(--border);
      }

      .rp-mod-item-wrap:last-child {
        border-bottom: none;
      }

      .rp-mod-item-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        background: var(--bg-card);
      }

      .rp-mod-item-row.is-on {
        background: var(--accent-soft);
      }

      .rp-mod-mini-toggle {
        appearance: none;
        border: 1.5px solid var(--border-strong);
        background: var(--bg-card);
        width: 20px;
        height: 20px;
        border-radius: 6px;
        padding: 0;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: transparent;
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
      }

      .rp-mod-mini-toggle.is-single {
        border-radius: 50%;
      }

      .rp-mod-mini-toggle.is-on {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
      }

      .rp-mod-mini-toggle:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .rp-mod-name-btn {
        appearance: none;
        border: none;
        background: transparent;
        padding: 2px 0;
        flex: 1 1 auto;
        min-width: 0;
        text-align: left;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 500;
        color: var(--fg-primary);
        cursor: pointer;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .rp-mod-item-row.is-on .rp-mod-name-btn {
        font-weight: 600;
        color: var(--fg-strong);
      }

      .rp-mod-preview-card {
        margin: 0 10px 10px;
        padding: 10px;
        border-radius: 11px;
        border: 1px solid var(--border-strong);
        background: var(--bg-soft);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-mod-preview-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-mod-preview-title {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--fg-strong);
        word-break: break-word;
      }

      .rp-mod-preview-body {
        padding: 9px 10px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--bg-card);
        font-size: 12px;
        line-height: 1.55;
        color: var(--fg-primary);
        white-space: pre-wrap;
        word-break: break-word;
        max-height: 220px;
        overflow-y: auto;
      }

      /* RP 罗盘内置掷骰折叠卡 */
      .rp-dice-card {
        border: 1px solid var(--border);
        border-radius: 14px;
        background: var(--bg-card);
        overflow: hidden;
      }

      .rp-dice-head {
        width: 100%;
        border: none;
        background: var(--bg-soft);
        color: var(--fg-strong);
        padding: 10px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
        font-family: inherit;
        text-align: left;
      }

      .rp-dice-body {
        padding: 11px;
        border-top: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .rp-dice-quick-row {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 6px;
      }

      .rp-dice-result {
        padding: 10px;
        border-radius: 11px;
        border: 1px solid var(--border-strong);
        background: var(--accent-soft);
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .rp-dice-result-top {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }

      .rp-dice-result-num {
        font-size: 19px;
        font-weight: 700;
        color: var(--fg-strong);
        font-variant-numeric: tabular-nums;
      }

      .rp-dice-hist-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 5px 8px;
        border-radius: 8px;
        background: var(--bg-soft);
        font-size: 11.5px;
        color: var(--fg-secondary);
      }

      .rp-dice-hist-num {
        font-weight: 700;
        color: var(--fg-strong);
        font-variant-numeric: tabular-nums;
      }

      /* Global Persistent Launch Footer */
      .rp-footer {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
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

      .rp-footer-actions {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        flex-shrink: 0;
      }

      .rp-reroll-trigger-btn {
        flex-shrink: 0;
        min-height: 36px;
        padding: 0 12px;
        border-radius: 11px;
        font-size: 12.5px;
      }

      .rp-launch-btn {
        flex-shrink: 0;
        min-height: 36px;
        padding: 0 14px;
        border-radius: 11px;
        font-size: 12.5px;
      }

      @media (max-width: 420px) {
        .rp-reroll-btn-row {
          grid-template-columns: 1fr;
        }
        .rp-footer {
          flex-wrap: wrap;
        }
        .rp-footer-actions {
          width: 100%;
          justify-content: flex-end;
        }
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
      title: 'RP 月台',
      'aria-label': 'RP 月台',
    }, [
      fabDotEl,
      createEl('span', { text: '月台' }),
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
          createEl('h2', { class: 'rp-title', text: 'RP 月台' }),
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
          text: '刷新',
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
          text: '关闭',
          onclick: closeOverlay,
        }),
      ]),
    ]);

    tabBarEl = createEl('div', { class: 'rp-tabs', role: 'tablist' });
    toastEl = createEl('div', { class: 'rp-toast', role: 'status', 'aria-live': 'polite' });

    disconnectBannerEl = createEl('div', { class: 'rp-banner' }, [
      createEl('p', {
        class: 'rp-banner-text',
        text: '请先在对话中打开一次「RP 月台」侧边栏以建立连接。',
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
    rerollCardEl = createEl('div', { class: 'rp-reroll-panel is-hidden' });
    footerEl = createEl('div', { class: 'rp-footer' });

    drawerEl = createEl('div', {
      class: 'rp-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'RP 月台',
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
      rerollCardEl,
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
        selected ? createEl('span', { class: 'rp-theme-check', 'aria-hidden': 'true' }) : null,
      ]));
    }
  }

  function renderFooter() {
    if (!footerEl) return;
    clearNode(footerEl);
    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);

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
      createEl('div', { class: 'rp-footer-note', text: '粘贴到目标对话即可开始' }),
    ];

    const rerollBtn = createEl('button', {
      type: 'button',
      class: `rp-btn rp-btn-soft rp-reroll-trigger-btn${state.rerollPanelOpen ? ' is-active' : ''}`,
      text: '重 Roll',
      'aria-expanded': state.rerollPanelOpen ? 'true' : 'false',
      onclick: () => {
        state.rerollPanelOpen = !state.rerollPanelOpen;
        renderRerollCard();
        renderFooter();
      },
    });

    const launchBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-primary rp-launch-btn',
      text: '复制游玩指令',
      onclick: async () => {
        const cmd = buildApplyMessage(norm);
        const copied = await copyTextToClipboard(cmd);
        showToast(copied ? '已复制游玩指令，请粘贴到目标对话' : '复制失败，请手动重试', copied ? 'ok' : 'error');
      },
    });

    footerEl.appendChild(createEl('div', { class: 'rp-footer-info' }, infoChildren));
    footerEl.appendChild(createEl('div', { class: 'rp-footer-actions' }, [rerollBtn, launchBtn]));
  }

  function renderRerollCard() {
    if (!rerollCardEl) return;
    if (!state.rerollPanelOpen) {
      rerollCardEl.classList.add('is-hidden');
      clearNode(rerollCardEl);
      return;
    }

    rerollCardEl.classList.remove('is-hidden');
    clearNode(rerollCardEl);

    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);
    const rs = norm.rerollState;
    const hasSnap = Boolean(rs.hasDbSnapshot);
    const checked = hasSnap && state.rerollRollbackDb;
    const versions = rs.versions;
    const activeIdx = rs.activeIndex;
    const curVer = versions[activeIdx] || null;

    const headEl = createEl('div', { class: 'rp-reroll-head' }, [
      createEl('span', { class: 'rp-reroll-title', text: '重 Roll 上一轮' }),
      createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '收起',
        onclick: () => {
          state.rerollPanelOpen = false;
          renderRerollCard();
          renderFooter();
        },
      }),
    ]);

    const dirInput = createEl('textarea', {
      class: 'rp-reroll-textarea',
      placeholder: '可选：输入微调方向（如语气更克制、换个切入点）',
      oninput: (e) => {
        state.rerollDirection = e.target.value;
      },
    });
    dirInput.value = state.rerollDirection;

    const checkInput = createEl('input', {
      type: 'checkbox',
      disabled: !hasSnap || state.rerollBusy,
      onchange: (e) => {
        state.rerollRollbackDb = Boolean(e.target.checked);
      },
    });
    checkInput.checked = checked;

    const checkWrap = createEl('div', { class: 'rp-reroll-check-wrap' }, [
      createEl('label', {
        class: `rp-reroll-check-row${hasSnap ? '' : ' is-disabled'}`,
      }, [
        checkInput,
        createEl('span', { text: '同时回滚轻忆数据库上一轮快照' }),
      ]),
      !hasSnap
        ? createEl('div', {
            class: 'rp-reroll-hint',
            text: online ? '当前分支暂无可回滚快照' : '连接侧边栏后可检测并回滚数据库快照',
          })
        : null,
    ]);

    const fillAndCopyBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-primary',
      disabled: state.rerollBusy,
      text: state.rerollBusy ? '处理中...' : '填入输入框并复制',
      onclick: () => {
        executeReroll({
          fillComposer: true,
          direction: state.rerollDirection,
          rollbackDb: hasSnap && state.rerollRollbackDb,
          closePanelOnSuccess: true,
        });
      },
    });

    const copyOnlyBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-soft',
      disabled: state.rerollBusy,
      text: '仅复制重 Roll 指令',
      onclick: () => {
        executeReroll({
          fillComposer: false,
          direction: state.rerollDirection,
          rollbackDb: hasSnap && state.rerollRollbackDb,
          closePanelOnSuccess: true,
        });
      },
    });

    rerollCardEl.appendChild(headEl);
    rerollCardEl.appendChild(dirInput);
    rerollCardEl.appendChild(checkWrap);
    rerollCardEl.appendChild(createEl('div', { class: 'rp-reroll-btn-row' }, [fillAndCopyBtn, copyOnlyBtn]));

    if (versions.length > 0 && curVer) {
      const previewText = curVer.text.length > 160 ? `${curVer.text.slice(0, 160)}...` : (curVer.text || '（该版本暂无正文摘要）');
      const prevBtn = createEl('button', {
        type: 'button',
        class: 'rp-swipe-nav-btn',
        text: '◀',
        title: '上一版',
        'aria-label': '上一版',
        disabled: state.rerollBusy || !online || activeIdx <= 0,
        onclick: () => handleSelectSwipe(activeIdx - 1, false),
      });
      const nextBtn = createEl('button', {
        type: 'button',
        class: 'rp-swipe-nav-btn',
        text: '▶',
        title: '下一版',
        'aria-label': '下一版',
        disabled: state.rerollBusy || !online || activeIdx >= versions.length - 1,
        onclick: () => handleSelectSwipe(activeIdx + 1, false),
      });

      const historyBox = createEl('div', { class: 'rp-swipe-history' }, [
        createEl('div', { class: 'rp-swipe-history-head' }, [
          createEl('span', { class: 'rp-swipe-history-title', text: '版本记录' }),
          createEl('div', { class: 'rp-swipe-pager' }, [
            prevBtn,
            createEl('span', { class: 'rp-swipe-counter', text: `${activeIdx + 1} / ${versions.length}` }),
            nextBtn,
          ]),
        ]),
        curVer.note ? createEl('div', { class: 'rp-swipe-note', text: curVer.note }) : null,
        createEl('div', { class: 'rp-swipe-preview', text: previewText }),
        createEl('div', { class: 'rp-swipe-actions' }, [
          createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-soft',
            text: '复制恢复此版指令',
            disabled: state.rerollBusy || !online,
            onclick: () => handleSelectSwipe(activeIdx, true),
          }),
          createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-soft',
            text: '清空记录',
            disabled: state.rerollBusy || !online,
            onclick: () => handleClearSwipes(),
          }),
        ]),
      ]);
      rerollCardEl.appendChild(historyBox);
    }
  }

  function renderAll() {
    updateConnectionIndicators();
    renderTabs();
    renderBody();
    renderRerollCard();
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
    const writingCard = renderSwitchGroupCard('写作选项', WRITING_SWITCH_GROUP, norm, online);
    const writingListEl = writingCard.querySelector('.rp-switch-list');
    if (writingListEl) {
      const localToggle = createEl('div', {
        class: `rp-toggle${state.swipeFoldEnabled ? ' is-on' : ''}`,
        'aria-hidden': 'true',
      });
      writingListEl.appendChild(createEl('div', {
        class: 'rp-switch-row',
        role: 'switch',
        tabindex: '0',
        'aria-checked': state.swipeFoldEnabled ? 'true' : 'false',
        onclick: () => {
          state.swipeFoldEnabled = !state.swipeFoldEnabled;
          saveStored(KEY_SWIPE_FOLD, state.swipeFoldEnabled);
          if (!state.swipeFoldEnabled) {
            disableSwipeOverlayAndRestore();
            showToast('已关闭废稿折叠，所有对话气泡已恢复显示', 'ok');
          } else {
            enableSwipeOverlay();
            showToast('已开启重 Roll 废稿折叠与翻页', 'ok');
          }
          renderBody();
        },
      }, [
        createEl('div', { class: 'rp-switch-info' }, [
          createEl('div', { class: 'rp-switch-title-line' }, [
            createEl('span', { class: 'rp-switch-name', text: '折叠重 Roll 废稿并显示翻页' }),
            createEl('span', { class: 'rp-tag', text: '本地' }),
          ]),
          createEl('div', { class: 'rp-switch-desc', text: '网页端自动隐藏旧废稿气泡并支持翻页切换' }),
        ]),
        localToggle,
      ]));
    }
    container.appendChild(writingCard);
    container.appendChild(renderQuickDiceCard(online, norm));
  }

  function formatModuleDisplayTitle(rawTitle) {
    const cleaned = String(rawTitle || '')
      .replace(/[‼️❗️❗❓❔❕]+/gu, '')
      .replace(/^[·•:\-\s]+/, '')
      .trim();
    return cleaned || String(rawTitle || '').trim();
  }

  function buildTuneCardPrompt(cardId) {
    const c = String(cardId || '').trim() || '当前角色卡';
    return `请帮我细调角色卡「${c}」（位于 RP_Studio/02_cards/${c}/）。请先只读梳理这份角色卡的核心设定、开场白列表、世界书分类与默认触发方式，列出可优化项，等我确认后再按我的要求逐项细调，不要直接改动文件。`;
  }

  function buildImportAndTunePrompt(filePath) {
    const p = String(filePath || '').trim();
    if (p) {
      return `请使用 rp_core_import_card 导入角色卡「${p}」，并按 import-card.md 完成开卡建档；建档后先只读梳理这份角色卡的核心设定、开场白列表、世界书分类与默认触发方式，列出可优化项，等我确认后再按我的要求逐项细调。`;
    }
    return '请帮我导入一张新的角色卡并完成开卡建档；建档后先只读梳理核心设定、开场白列表、世界书分类与默认触发方式，列出可优化项，等我确认后再逐项细调。';
  }

  function copyCapsuleText(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
      }
    } catch {
      // ignore
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      ta.remove();
      return Promise.resolve(Boolean(ok));
    } catch {
      return Promise.resolve(false);
    }
  }

  function cryptoRandomInt(min, max) {
    const range = max - min + 1;
    if (range <= 1) return min;
    const cryptoObj = (typeof window !== 'undefined' && window.crypto) || (typeof globalThis !== 'undefined' && globalThis.crypto);
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
      throw new Error('当前环境不支持安全随机数');
    }
    const maxValid = Math.floor(0x100000000 / range) * range;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      cryptoObj.getRandomValues(buf);
      val = buf[0];
    } while (val >= maxValid);
    return min + (val % range);
  }

  function rollLocalDice(rawExpr, rawTarget) {
    const exprClean = String(rawExpr || '1d100').trim().replace(/\s+/g, '');
    const m = exprClean.match(/^(\d*)d(\d+)([+-]\d+)?$/i);
    if (!m) throw new Error('骰式格式不正确，例如 1d100、1d20、2d6+2');
    const count = m[1] ? Number(m[1]) : 1;
    const sides = Number(m[2]);
    const mod = m[3] ? Number(m[3]) : 0;
    if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error('骰子个数需在 1 到 50 之间');
    if (!Number.isInteger(sides) || sides < 2 || sides > 1000) throw new Error('骰子面数需在 2 到 1000 之间');
    const rolls = [];
    let sum = 0;
    for (let i = 0; i < count; i += 1) {
      const r = cryptoRandomInt(1, sides);
      rolls.push(r);
      sum += r;
    }
    const total = sum + mod;
    const normalizedExpr = `${count}d${sides}${mod > 0 ? `+${mod}` : mod < 0 ? `${mod}` : ''}`;

    const targetStr = String(rawTarget ?? '').trim();
    let outcome = '';
    let outcomeDetail = '';
    if (targetStr !== '') {
      const parsedTarget = Number(targetStr);
      if (!Number.isFinite(parsedTarget)) throw new Error('目标值需为数字');
      const targetNum = Math.floor(parsedTarget);
      const lowerBetter = count === 1 && sides === 100;
      const passed = lowerBetter ? total <= targetNum : total >= targetNum;
      outcome = passed ? '成功' : '失败';
      outcomeDetail = lowerBetter ? `目标 ≤ ${targetNum}` : `目标 ≥ ${targetNum}`;
    }

    const detailParts = [`[${rolls.join(', ')}]`];
    if (mod !== 0) detailParts.push(mod > 0 ? `+ ${mod}` : `- ${Math.abs(mod)}`);
    const rollsText = detailParts.join(' ');
    const summaryText = outcome
      ? `【掷骰 ${normalizedExpr}】结果 ${total}（${rollsText}）· ${outcomeDetail} → ${outcome}`
      : `【掷骰 ${normalizedExpr}】结果 ${total}（${rollsText}）`;

    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return {
      expr: normalizedExpr,
      rolls,
      total,
      outcome,
      outcomeDetail,
      rollsText,
      summaryText,
      at: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    };
  }

  function renderQuickDiceCard(online, norm) {
    const latest = state.diceHistory[0] || null;
    const execRoll = (expr, targetVal) => {
      try {
        const res = rollLocalDice(expr, targetVal);
        state.diceExpr = res.expr;
        state.diceHistory = [res, ...state.diceHistory].slice(0, 8);
        renderBody();
      } catch (err) {
        showToast(err?.message || '掷骰失败', 'error');
      }
    };

    const children = [
      createEl('button', {
        type: 'button',
        class: 'rp-dice-head',
        onclick: () => {
          state.diceOpen = !state.diceOpen;
          renderBody();
        },
      }, [
        createEl('span', { class: 'rp-mod-group-left' }, [
          createEl('span', { class: 'rp-mod-group-arrow', text: state.diceOpen ? '▼' : '▶' }),
          createEl('span', { class: 'rp-mod-group-title', text: 'RP 罗盘' }),
        ]),
        createEl('span', {
          class: 'rp-tag is-muted',
          text: latest ? `上次 ${latest.total}` : '本地真随机',
        }),
      ]),
    ];

    if (state.diceOpen) {
      const quickRow = createEl('div', { class: 'rp-dice-quick-row' }, ['1d100', '1d20', '1d6', '2d6'].map((ex) => createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: ex,
        onclick: () => execRoll(ex, state.diceTarget),
      })));

      const exprInput = createEl('input', {
        type: 'text',
        class: 'rp-input',
        placeholder: '骰式，如 2d6+2',
        value: state.diceExpr,
        oninput: (e) => { state.diceExpr = e.target.value; },
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            execRoll(state.diceExpr, state.diceTarget);
          }
        },
      });

      const targetInput = createEl('input', {
        type: 'number',
        class: 'rp-input',
        style: 'width:76px;flex:0 0 auto;',
        placeholder: '目标值',
        value: state.diceTarget,
        oninput: (e) => { state.diceTarget = e.target.value; },
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            execRoll(state.diceExpr, state.diceTarget);
          }
        },
      });

      const bodyKids = [
        quickRow,
        createEl('div', { class: 'rp-row' }, [
          exprInput,
          targetInput,
          createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-primary rp-btn-sm',
            text: '掷骰',
            onclick: () => execRoll(state.diceExpr, state.diceTarget),
          }),
        ]),
      ];

      if (latest) {
        bodyKids.push(createEl('div', { class: 'rp-dice-result' }, [
          createEl('div', { class: 'rp-dice-result-top' }, [
            createEl('span', { class: 'rp-dice-result-num', text: String(latest.total) }),
            createEl('span', {
              class: `rp-tag${latest.outcome === '成功' ? '' : ' is-muted'}`,
              text: latest.outcome ? `${latest.outcomeDetail} · ${latest.outcome}` : latest.expr,
            }),
          ]),
          createEl('div', { class: 'rp-card-hint', text: `明细：${latest.rollsText}` }),
          createEl('div', { class: 'rp-row' }, [
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-soft rp-btn-sm',
              style: 'flex:1;',
              text: '复制结果',
              onclick: async () => {
                const ok = await copyCapsuleText(latest.summaryText);
                showToast(ok ? '已复制掷骰结果' : '复制失败', ok ? 'ok' : 'error');
              },
            }),
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-primary rp-btn-sm',
              style: 'flex:1;',
              text: '发回对话',
              disabled: !online || !norm.canSendChat || Boolean(state.busyAction),
              onclick: () => {
                runAction('send_chat_message', { text: latest.summaryText }, {
                  successToast: '已发送掷骰结果',
                });
              },
            }),
          ]),
        ]));
      }

      if (state.diceHistory.length > 0) {
        bodyKids.push(createEl('div', { class: 'rp-list' }, state.diceHistory.map((h) => createEl('div', { class: 'rp-dice-hist-row' }, [
          createEl('span', { text: `${h.at} · ${h.expr}${h.outcome ? ` · ${h.outcome}` : ''}` }),
          createEl('span', { class: 'rp-dice-hist-num', text: String(h.total) }),
        ]))));
      }

      children.push(createEl('div', { class: 'rp-dice-body' }, bodyKids));
    }

    return createEl('div', { class: 'rp-dice-card' }, children);
  }

  // ==================== Tab 2: 角色卡 ====================

  function sanitizeBindTitleNote(rawNote, cardName) {
    let s = String(rawNote || '').trim();
    if (!s) return '';
    s = s.replace(/(?:[_-]?档\d+|_\d{2,})$/u, '').trim();
    s = s.replace(/[\s_-]+/g, '').trim();
    if (!s) return '';
    if (/^(?:main|initial|default|branch\d*|档\d+)$/i.test(s)) return '';
    const cleanCard = String(cardName || '').replace(/[\s_-]+/g, '').trim();
    if (cleanCard && s === cleanCard) return '';
    return s.length > 10 ? s.slice(0, 10) : s;
  }

  function computeRecommendedBindTitle(norm, opts) {
    const cId = String(opts.cardId || '').trim();
    if (!cId) return '';
    const cardObj = (norm.cards || []).find((c) => c.id === cId);
    const existingBranches = (cardObj?.branches || []).map((b) => b.name);
    const slotMap = (norm.branchSlots && norm.branchSlots[cId]) || {};
    const bindings = norm.conversationBindingList || [];

    let maxSlot = 0;
    for (const val of Object.values(slotMap)) {
      const n = Number(val);
      if (Number.isInteger(n) && n > maxSlot) maxSlot = n;
    }
    for (const b of bindings) {
      if (b.cardId === cId && Number.isInteger(Number(b.slotNumber)) && Number(b.slotNumber) > maxSlot) {
        maxSlot = Number(b.slotNumber);
      }
    }

    let slotNumber = maxSlot + 1;
    let resumeSeq = 1;
    let rawNote = '';

    if (opts.bindMode === 'new_branch') {
      slotNumber = maxSlot + 1;
      resumeSeq = 1;
      rawNote = opts.newBranchName || '';
    } else {
      const br = String(opts.branch || '').trim();
      if (br && Number.isInteger(Number(slotMap[br])) && Number(slotMap[br]) >= 1) {
        slotNumber = Number(slotMap[br]);
      } else if (br && existingBranches.includes(br)) {
        let cur = maxSlot;
        for (const eb of existingBranches) {
          if (slotMap[eb]) continue;
          cur += 1;
          if (eb === br) {
            slotNumber = cur;
            break;
          }
        }
      }
      const targetKey = `${cId}__${br}`;
      const others = bindings.filter((b) => b.sessionKey === targetKey && b.conversationId !== opts.convId);
      if (others.length > 0) {
        let maxSeq = 0;
        for (const b of others) {
          const seq = Number.isInteger(Number(b.resumeSeq)) && Number(b.resumeSeq) >= 1 ? Number(b.resumeSeq) : 1;
          if (seq > maxSeq) maxSeq = seq;
        }
        resumeSeq = Math.max(maxSeq, others.length) + 1;
      }
      rawNote = br;
    }

    const slotPart = resumeSeq > 1 ? `档${slotNumber}续${resumeSeq}` : `档${slotNumber}`;
    const cleanNote = sanitizeBindTitleNote(rawNote, cId);
    return cleanNote ? `RP-${cId}-${slotPart}-${cleanNote}` : `RP-${cId}-${slotPart}`;
  }

  function renderConversationBindingCard(norm, online) {
    const busy = Boolean(state.busyAction);
    const cards = norm.cards || [];
    const conversations = norm.conversations || [];
    const bindingsMap = norm.conversationBindings || {};
    const bindingList = norm.conversationBindingList || [];

    const targetCardId = state.bindCardId && cards.some((c) => c.id === state.bindCardId)
      ? state.bindCardId
      : (norm.activeCardId || cards[0]?.id || '');
    const targetCardObj = cards.find((c) => c.id === targetCardId) || cards[0] || null;
    const targetBranches = targetCardObj?.branches || [];
    const targetBranch = state.bindBranch && targetBranches.some((b) => b.name === state.bindBranch)
      ? state.bindBranch
      : (targetCardObj?.id === norm.activeCardId && norm.activeBranch
        ? norm.activeBranch
        : (targetBranches[0]?.name || ''));
    const selectedConvId = state.bindConvId && conversations.some((c) => c.id === state.bindConvId)
      ? state.bindConvId
      : (conversations[0]?.id || '');

    const recommendedTitle = computeRecommendedBindTitle(norm, {
      cardId: targetCardId,
      branch: targetBranch,
      bindMode: state.bindMode,
      newBranchName: state.bindNewBranchName,
      convId: selectedConvId,
    });
    const displayTitleValue = state.bindTitleTouched ? state.bindDisplayTitle : recommendedTitle;

    // 1. Bound conversations list
    const boundListEl = createEl('div', { class: 'rp-bind-list' });
    if (bindingList.length === 0) {
      boundListEl.appendChild(createEl('div', {
        class: 'rp-empty',
        text: '暂未绑定对话',
      }));
    } else {
      for (const b of bindingList) {
        const modeLabel = b.bindMode === 'new_branch' ? '全新分支' : '续玩旧档';
        const memOn = b.memoryEnabled !== false;
        const shownTitle = b.displayTitle || b.conversationTitle || '未命名对话';
        const isRenaming = state.renamingConvId === b.conversationId;

        const saveRename = async () => {
          const nextTitle = String(state.renamingDraft || '').trim();
          if (!nextTitle) {
            showToast('请输入新标题', 'error');
            return;
          }
          const ack = await runAction('rename_binding', {
            conversationId: b.conversationId,
            title: nextTitle,
          }, {
            successToast: (res) => (res?.data?.titleSynced ? '已改名' : '已保存，进入对话后生效'),
          });
          if (ack) {
            state.renamingConvId = '';
            state.renamingDraft = '';
            renderBody();
          }
        };

        const itemChildren = [
          createEl('div', { class: 'rp-bind-top' }, [
            createEl('div', { class: 'rp-bind-info' }, [
              createEl('div', { class: 'rp-bind-title', text: shownTitle }),
              createEl('div', { class: 'rp-bind-meta' }, [
                createEl('span', { text: `${b.cardId} / ${b.branch}` }),
                createEl('span', { class: 'rp-tag is-muted', text: modeLabel }),
                createEl('span', {
                  class: `rp-tag${b.titleSynced ? '' : ' is-muted'}`,
                  text: b.titleSynced ? '已改名' : '进入对话后改名',
                }),
              ]),
            ]),
            createEl('div', { class: 'rp-bind-btns' }, [
              createEl('button', {
                type: 'button',
                class: 'rp-btn rp-btn-soft rp-btn-sm',
                text: '重命名',
                disabled: !online || busy,
                onclick: () => {
                  state.renamingConvId = b.conversationId;
                  state.renamingDraft = shownTitle;
                  renderBody();
                },
              }),
              createEl('button', {
                type: 'button',
                class: 'rp-btn rp-btn-soft rp-btn-sm',
                text: '解绑',
                disabled: !online || busy,
                onclick: () => {
                  runAction('unbind_conversation', {
                    conversationId: b.conversationId,
                  }, {
                    successToast: '已解除对话绑定',
                  });
                },
              }),
            ]),
          ]),
        ];

        if (isRenaming) {
          const renameInput = createEl('input', {
            type: 'text',
            class: 'rp-input',
            placeholder: '输入新标题',
            value: state.renamingDraft,
            disabled: !online || busy,
            oninput: (e) => { state.renamingDraft = e.target.value; },
            onkeydown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveRename();
              } else if (e.key === 'Escape') {
                state.renamingConvId = '';
                state.renamingDraft = '';
                renderBody();
              }
            },
          });
          itemChildren.push(createEl('div', { class: 'rp-bind-rename-row' }, [
            renameInput,
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-primary rp-btn-sm',
              text: '保存',
              disabled: !online || busy,
              onclick: saveRename,
            }),
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-soft rp-btn-sm',
              text: '取消',
              onclick: () => {
                state.renamingConvId = '';
                state.renamingDraft = '';
                renderBody();
              },
            }),
          ]));
        }

        itemChildren.push(createEl('div', { class: 'rp-bind-mem-bar' }, [
          createEl('div', {
            class: `rp-bind-mem-switch${!online || busy ? ' is-disabled' : ''}`,
            role: 'switch',
            tabindex: !online || busy ? '-1' : '0',
            'aria-checked': memOn ? 'true' : 'false',
            onclick: () => {
              if (!online || busy) return;
              runAction('update_binding', {
                conversationId: b.conversationId,
                memoryEnabled: !memOn,
              }, {
                successToast: !memOn ? '已开启该对话的轻忆记忆' : '已暂停该对话的轻忆记忆',
              });
            },
          }, [
            createEl('span', { text: '轻忆记忆' }),
            createEl('div', { class: `rp-toggle${memOn ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
          ]),
          createEl('span', { class: 'rp-item-meta', text: memOn ? '已开启' : '已暂停' }),
        ]));

        boundListEl.appendChild(createEl('div', { class: 'rp-bind-item' }, itemChildren));
      }
    }

    // 2. Bind new conversation form
    const convSelect = createEl('select', {
      class: 'rp-select',
      disabled: !online || conversations.length === 0 || busy,
      onchange: (e) => {
        state.bindConvId = e.target.value;
        renderBody();
      },
    }, conversations.length > 0
      ? conversations.map((c, idx) => {
          const boundTag = bindingsMap[c.id] ? ' [已绑定]' : '';
          const baseTitle = c.title ? trimShort(c.title, 22) : `未命名对话 ${idx + 1}`;
          const label = `${baseTitle}${boundTag}`;
          return createEl('option', {
            value: c.id,
            text: label,
            selected: c.id === selectedConvId ? 'selected' : null,
          });
        })
      : [createEl('option', { value: '', text: online ? '暂无对话' : '未连接' })]);

    const modeSeg = createEl('div', { class: 'rp-segment', role: 'radiogroup', 'aria-label': '绑定模式' }, [
      createEl('button', {
        type: 'button',
        class: `rp-seg-btn${state.bindMode !== 'new_branch' ? ' is-active' : ''}`,
        text: '新对话玩旧档',
        disabled: !online || busy,
        onclick: () => {
          if (state.bindMode === 'resume') return;
          state.bindMode = 'resume';
          renderBody();
        },
      }),
      createEl('button', {
        type: 'button',
        class: `rp-seg-btn${state.bindMode === 'new_branch' ? ' is-active' : ''}`,
        text: '新建独立分支',
        disabled: !online || busy,
        onclick: () => {
          if (state.bindMode === 'new_branch') return;
          state.bindMode = 'new_branch';
          renderBody();
        },
      }),
    ]);

    const bindCardSelect = createEl('select', {
      class: 'rp-select',
      disabled: !online || cards.length === 0 || busy,
      onchange: (e) => {
        state.bindCardId = e.target.value;
        const nextCard = cards.find((c) => c.id === state.bindCardId);
        state.bindBranch = nextCard?.branches?.[0]?.name || '';
        renderBody();
      },
    }, cards.length > 0
      ? cards.map((c) => createEl('option', {
          value: c.id,
          text: c.title,
          selected: c.id === targetCardId ? 'selected' : null,
        }))
      : [createEl('option', { value: '', text: online ? '暂无角色卡' : '未连接' })]);

    const resetTitleBtn = createEl('button', {
      type: 'button',
      class: `rp-btn rp-btn-soft rp-btn-sm${state.bindTitleTouched ? '' : ' is-hidden'}`,
      text: '恢复推荐',
      onclick: () => {
        state.bindTitleTouched = false;
        state.bindDisplayTitle = '';
        const rec = computeRecommendedBindTitle(norm, {
          cardId: targetCardId,
          branch: targetBranch,
          bindMode: state.bindMode,
          newBranchName: state.bindNewBranchName,
          convId: selectedConvId,
        });
        titleInput.value = rec;
        titleInput.placeholder = rec || 'RP-卡名-档1';
        resetTitleBtn.classList.add('is-hidden');
      },
    });

    const titleInput = createEl('input', {
      type: 'text',
      class: 'rp-input',
      placeholder: recommendedTitle || 'RP-卡名-档1',
      value: displayTitleValue,
      disabled: !online || busy,
      oninput: (e) => {
        state.bindDisplayTitle = e.target.value;
        state.bindTitleTouched = true;
        resetTitleBtn.classList.remove('is-hidden');
      },
    });

    let branchFieldEl = null;
    if (state.bindMode === 'new_branch') {
      branchFieldEl = createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '新分支备注（可选）' }),
        createEl('input', {
          type: 'text',
          class: 'rp-input',
          placeholder: '如：成年开庭前',
          value: state.bindNewBranchName,
          disabled: !online || busy,
          oninput: (e) => {
            state.bindNewBranchName = e.target.value;
            if (!state.bindTitleTouched) {
              const nextRec = computeRecommendedBindTitle(norm, {
                cardId: targetCardId,
                branch: targetBranch,
                bindMode: 'new_branch',
                newBranchName: state.bindNewBranchName,
                convId: selectedConvId,
              });
              titleInput.value = nextRec;
              titleInput.placeholder = nextRec || 'RP-卡名-档1';
            }
          },
        }),
      ]);
    } else {
      const bindBranchSelect = createEl('select', {
        class: 'rp-select',
        disabled: !online || targetBranches.length === 0 || busy,
        onchange: (e) => {
          state.bindBranch = e.target.value;
          renderBody();
        },
      }, targetBranches.length > 0
        ? targetBranches.map((b) => createEl('option', {
            value: b.name,
            text: b.isFresh || b.turnCount === 0 ? `${b.name}（新开局）` : `${b.name}（已玩 ${b.turnCount} 轮）`,
            selected: b.name === targetBranch ? 'selected' : null,
          }))
        : [createEl('option', { value: '', text: '暂无已有分支' })]);
      branchFieldEl = createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '选择已有分支' }),
        bindBranchSelect,
      ]);
    }

    const bindSubmitBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-primary rp-bind-submit-btn',
      text: state.busyAction === 'bind_conversation' ? '绑定中...' : '确认绑定',
      disabled: !online || busy || !selectedConvId || !targetCardId,
      onclick: async () => {
        if (!selectedConvId) {
          showToast('请先选择一个对话', 'error');
          return;
        }
        if (!targetCardId) {
          showToast('请选择目标角色卡', 'error');
          return;
        }
        if (state.bindMode !== 'new_branch' && !targetBranch) {
          showToast('当前角色卡暂无已有分支，请切换到「新建独立分支」', 'error');
          return;
        }
        const convObj = conversations.find((c) => c.id === selectedConvId);
        const mode = state.bindMode === 'new_branch' ? 'new_branch' : 'resume';
        const finalTitle = String(titleInput.value || '').trim();
        const cleanNewBranch = String(state.bindNewBranchName || '').trim();
        const ack = await runAction('bind_conversation', {
          conversationId: selectedConvId,
          conversationTitle: convObj?.title || '',
          displayTitle: finalTitle,
          note: mode === 'new_branch' ? cleanNewBranch : targetBranch,
          cardId: targetCardId,
          branch: mode === 'resume' ? targetBranch : '',
          bindMode: mode,
          newBranchName: mode === 'new_branch' ? cleanNewBranch : '',
          memoryEnabled: true,
        }, {
          successToast: (res) => {
            const shown = res?.data?.binding?.displayTitle || finalTitle || `${targetCardId} / ${res?.data?.binding?.branch || targetBranch}`;
            return `已绑定：${shown}`;
          },
        });
        if (ack) {
          state.bindNewBranchName = '';
          state.bindDisplayTitle = '';
          state.bindTitleTouched = false;
          renderBody();
        }
      },
    });

    const formEl = createEl('div', { class: 'rp-bind-form' }, [
      createEl('div', { class: 'rp-bind-form-title', text: '绑定新对话' }),
      createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '选择对话' }),
        convSelect,
      ]),
      modeSeg,
      createEl('div', { class: 'rp-field' }, [
        createEl('label', { class: 'rp-label', text: '目标角色卡' }),
        bindCardSelect,
      ]),
      branchFieldEl,
      createEl('div', { class: 'rp-field' }, [
        createEl('div', { class: 'rp-bind-title-head' }, [
          createEl('label', { class: 'rp-label', text: '对话显示标题' }),
          resetTitleBtn,
        ]),
        titleInput,
      ]),
      bindSubmitBtn,
    ]);

    const lastBinding = norm.lastActiveBinding;
    const unboundConvs = conversations.filter((c) => !bindingsMap[c.id]);
    const quickTargetConv =
      (selectedConvId && !bindingsMap[selectedConvId]
        ? conversations.find((c) => c.id === selectedConvId)
        : null)
      || unboundConvs[0]
      || null;

    const quickResumeBarEl = lastBinding && lastBinding.cardId && lastBinding.branch
      ? createEl('div', { class: 'rp-quick-resume-bar' }, [
          createEl('div', { class: 'rp-quick-resume-info' }, [
            createEl('div', {
              class: 'rp-quick-resume-title',
              text: `上一分支：${lastBinding.cardName || lastBinding.cardId} · ${lastBinding.branch}`,
            }),
            createEl('div', {
              class: 'rp-quick-resume-sub',
              text: quickTargetConv
                ? `将绑定对话「${trimShort(quickTargetConv.title || '未命名对话', 18)}」`
                : '暂无未绑定的新对话，开新窗口后点刷新列表即可',
            }),
          ]),
          createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-primary rp-btn-sm',
            text: state.busyAction === 'bind_last_branch' ? '续玩中...' : '一键续玩上一分支',
            disabled: !online || busy || !quickTargetConv,
            onclick: () => {
              if (!quickTargetConv) return;
              runAction('bind_last_branch', {
                conversationId: quickTargetConv.id,
                conversationTitle: quickTargetConv.title || '',
              }, {
                successToast: (res) => {
                  const shown = res?.data?.binding?.displayTitle
                    || `${lastBinding.cardName || lastBinding.cardId} · ${lastBinding.branch}`;
                  return `已续玩上一分支：${shown}`;
                },
              });
            },
          }),
        ])
      : null;

    return createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '对话绑定管理' }),
        createEl('button', {
          type: 'button',
          class: 'rp-btn rp-btn-soft rp-btn-sm',
          text: state.busyAction === 'list_conversations' ? '刷新中...' : '刷新列表',
          disabled: !online || busy,
          onclick: () => {
            runAction('list_conversations', { force: true }, {
              successToast: '已刷新对话列表',
            });
          },
        }),
      ]),
      quickResumeBarEl,
      boundListEl,
      formEl,
    ]);
  }

  function renderCardsTab(container, norm) {
    const online = Boolean(state.bridgeWin);

    container.appendChild(renderConversationBindingCard(norm, online));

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

    // 已导入角色卡与一键复制细调指令
    const cardListEl = createEl('div', { class: 'rp-list' });
    if (norm.cards.length === 0) {
      cardListEl.appendChild(createEl('div', {
        class: 'rp-empty',
        text: online ? '暂无已导入角色卡' : '连接后显示角色卡',
      }));
    } else {
      for (const c of norm.cards) {
        const isCur = c.id === norm.activeCardId;
        cardListEl.appendChild(createEl('div', {
          class: `rp-list-item${isCur ? ' is-active' : ''}`,
        }, [
          createEl('div', {
            class: 'rp-item-main',
            style: 'cursor:pointer;',
            onclick: () => {
              if (!online || isCur || state.busyAction) return;
              const nextBranch = c.branches?.[0]?.name || c.defaultBranch || '';
              runAction('select_card_branch', {
                cardId: c.id,
                branch: nextBranch,
                personaId: norm.activePersonaId,
              }, {
                successToast: `已切换至「${c.title}」`,
              });
            },
          }, [
            createEl('div', { class: 'rp-item-title', text: `${c.title}${isCur ? ' · 当前' : ''}` }),
            createEl('div', { class: 'rp-item-meta', text: `${(c.branches || []).length} 个分支 · ${c.openingsCount || 0} 个开场白` }),
          ]),
          createEl('button', {
            type: 'button',
            class: 'rp-btn rp-btn-soft rp-btn-sm',
            text: '复制细调指令',
            onclick: async (e) => {
              e.stopPropagation();
              const ok = await copyCapsuleText(buildTuneCardPrompt(c.id));
              showToast(ok ? `已复制「${c.title}」细调指令` : '复制失败', ok ? 'ok' : 'error');
            },
          }),
        ]));
      }
    }

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '已导入角色卡' }),
        createEl('span', { class: 'rp-card-hint', text: `${norm.cards.length} 张` }),
      ]),
      cardListEl,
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
      placeholder: '粘贴角色卡文件路径',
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
          : '请引导我导入一张新的角色卡并完成建档。';
        const ack = await runAction('send_chat_message', { text }, {
          successToast: '已发送导入指令',
        });
        if (ack && cardPath) {
          state.importCardPath = '';
          renderBody();
        }
      },
    });

    const copyImportTuneBtn = createEl('button', {
      type: 'button',
      class: 'rp-btn rp-btn-soft rp-btn-sm rp-btn-full',
      text: '复制导入并细调指令',
      onclick: async () => {
        const ok = await copyCapsuleText(buildImportAndTunePrompt(state.importCardPath));
        showToast(ok ? '已复制导入并细调指令' : '复制失败', ok ? 'ok' : 'error');
      },
    });

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      createEl('div', { class: 'rp-card-head' }, [
        createEl('h3', { class: 'rp-card-title', text: '导入角色卡' }),
      ]),
      createEl('div', { class: 'rp-row' }, [importInput, importBtn]),
      copyImportTuneBtn,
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
        showToast('文件格式不正确', 'error');
        return;
      }
      const baseName = file.name.replace(/\.json$/i, '');
      runAction('import_preset_to_modules', {
        name: baseName,
        jsonData: text,
      }, {
        successToast: (res) => {
          if (res?.data?.folderName) {
            state.expandedModuleGroups.add(res.data.folderName);
          }
          return `已导入 ${res?.data?.importedCount || 0} 项写作模块`;
        },
      });
    };
    reader.onerror = () => {
      showToast('读取文件失败', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }

  function renderWritingTab(container, norm) {
    const online = Boolean(state.bridgeWin);
    const busy = Boolean(state.busyAction);
    const wm = norm.writingModules || { groups: [], stats: { total: 0, enabledCount: 0, activeStyleTitle: '' } };
    const groups = Array.isArray(wm.groups) ? wm.groups : [];
    const stats = wm.stats || { total: 0, enabledCount: 0, activeStyleTitle: '' };

    const scopeSeg = createEl('div', { class: 'rp-segment', role: 'radiogroup', 'aria-label': '生效范围' }, [
      { id: 'branch', label: '当前分支' },
      { id: 'card', label: '当前角色卡' },
      { id: 'global', label: '全部通用' },
    ].map((sc) => createEl('button', {
      type: 'button',
      class: `rp-seg-btn${state.moduleScope === sc.id ? ' is-active' : ''}`,
      text: sc.label,
      onclick: () => {
        if (state.moduleScope === sc.id) return;
        state.moduleScope = sc.id;
        state.moduleResetConfirm = false;
        renderBody();
      },
    })));

    const groupListEl = createEl('div', { class: 'rp-mod-group-list' });

    const renderGroups = () => {
      clearNode(groupListEl);
      if (!online && groups.length === 0) {
        groupListEl.appendChild(createEl('div', { class: 'rp-empty', text: '连接后显示写作模块' }));
        return;
      }
      const q = state.moduleQuery.trim().toLowerCase();
      const onlyOn = Boolean(state.moduleOnlyEnabled);
      let renderedCount = 0;

      for (const grp of groups) {
        const filtered = (grp.items || []).filter((item) => {
          if (onlyOn && !item.enabled) return false;
          if (!q) return true;
          return String(item.title || '').toLowerCase().includes(q)
            || String(grp.label || '').toLowerCase().includes(q);
        });
        if ((q || onlyOn) && filtered.length === 0) continue;

        renderedCount += 1;
        const expanded = Boolean(q || onlyOn || state.expandedModuleGroups.has(grp.key));

        const headBtn = createEl('button', {
          type: 'button',
          class: 'rp-mod-group-head',
          onclick: () => {
            if (state.expandedModuleGroups.has(grp.key)) {
              state.expandedModuleGroups.delete(grp.key);
            } else {
              state.expandedModuleGroups.add(grp.key);
            }
            renderGroups();
          },
        }, [
          createEl('span', { class: 'rp-mod-group-left' }, [
            createEl('span', { class: 'rp-mod-group-arrow', text: expanded ? '▼' : '▶' }),
            createEl('span', { class: 'rp-mod-group-title', text: grp.label }),
          ]),
          createEl('span', {
            class: `rp-tag${grp.enabledCount > 0 ? '' : ' is-muted'}`,
            text: `已开 ${grp.enabledCount} / ${grp.totalCount}`,
          }),
        ]);

        const cardChildren = [headBtn];
        if (expanded) {
          const itemList = createEl('div', { class: 'rp-mod-item-list' });
          for (const item of filtered) {
            const displayTitle = formatModuleDisplayTitle(item.title);
            const isPreviewOpen = state.previewModuleId === item.id;
            const cachedDetail = state.previewModuleCache[item.id];
            const isRenaming = state.renamingModuleId === item.id;

            const togglePreview = async () => {
              if (state.previewModuleId === item.id) {
                state.previewModuleId = '';
                state.renamingModuleId = '';
                state.renamingModuleDraft = '';
                renderGroups();
                return;
              }
              state.previewModuleId = item.id;
              state.renamingModuleId = '';
              state.renamingModuleDraft = '';
              renderGroups();
              if (!state.previewModuleCache[item.id] && online) {
                state.previewModuleLoadingId = item.id;
                renderGroups();
                try {
                  const ack = await sendBridgeAction('get_writing_module_detail', { moduleId: item.id });
                  if (ack?.data) {
                    state.previewModuleCache[item.id] = ack.data;
                  }
                } catch (err) {
                  showToast(err?.message || '读取原文失败', 'error');
                } finally {
                  if (state.previewModuleLoadingId === item.id) state.previewModuleLoadingId = '';
                  renderGroups();
                }
              }
            };

            const wrapChildren = [
              createEl('div', { class: `rp-mod-item-row${item.enabled ? ' is-on' : ''}` }, [
                createEl('button', {
                  type: 'button',
                  class: `rp-mod-mini-toggle${item.singleKey ? ' is-single' : ''}${item.enabled ? ' is-on' : ''}`,
                  role: 'switch',
                  'aria-checked': item.enabled ? 'true' : 'false',
                  'aria-label': displayTitle,
                  disabled: !online || busy,
                  text: item.enabled ? '✓' : '',
                  onclick: (e) => {
                    e.stopPropagation();
                    const nextVal = !item.enabled;
                    runAction('toggle_writing_module', {
                      scope: state.moduleScope,
                      cardId: norm.activeCardId,
                      branch: norm.activeBranch,
                      moduleId: item.id,
                      enabled: nextVal,
                    }, {
                      successToast: `「${trimShort(displayTitle, 12)}」已${nextVal ? '开启' : '关闭'}`,
                    });
                  },
                }),
                createEl('button', {
                  type: 'button',
                  class: 'rp-mod-name-btn',
                  text: displayTitle,
                  onclick: togglePreview,
                }),
                createEl('button', {
                  type: 'button',
                  class: 'rp-btn rp-btn-soft rp-btn-sm',
                  style: 'min-height:26px;padding:0 8px;font-size:11px;',
                  text: isPreviewOpen ? '收起' : '查看',
                  onclick: togglePreview,
                }),
              ]),
            ];

            if (isPreviewOpen) {
              const saveRename = async () => {
                const nextTitle = String(state.renamingModuleDraft || '').trim();
                if (!nextTitle) {
                  showToast('请输入新名称', 'error');
                  return;
                }
                const ack = await runAction('rename_writing_module', {
                  moduleId: item.id,
                  title: nextTitle,
                }, {
                  successToast: '已更新模块名称',
                });
                if (ack) {
                  if (state.previewModuleCache[item.id]) {
                    state.previewModuleCache[item.id].title = ack?.data?.title || nextTitle;
                  }
                  state.renamingModuleId = '';
                  state.renamingModuleDraft = '';
                  renderBody();
                }
              };

              const previewKids = [
                createEl('div', { class: 'rp-mod-preview-head' }, [
                  createEl('span', { class: 'rp-mod-preview-title', text: displayTitle }),
                  createEl('div', { class: 'rp-bind-btns' }, [
                    !isRenaming
                      ? createEl('button', {
                          type: 'button',
                          class: 'rp-btn rp-btn-soft rp-btn-sm',
                          text: '自定义改名',
                          disabled: !online || busy,
                          onclick: () => {
                            state.renamingModuleId = item.id;
                            state.renamingModuleDraft = displayTitle;
                            renderGroups();
                          },
                        })
                      : null,
                    createEl('button', {
                      type: 'button',
                      class: 'rp-btn rp-btn-soft rp-btn-sm',
                      text: '收起',
                      onclick: () => {
                        state.previewModuleId = '';
                        state.renamingModuleId = '';
                        state.renamingModuleDraft = '';
                        renderGroups();
                      },
                    }),
                  ]),
                ]),
              ];

              if (isRenaming) {
                previewKids.push(createEl('div', { class: 'rp-bind-rename-row' }, [
                  createEl('input', {
                    type: 'text',
                    class: 'rp-input',
                    placeholder: '输入新名称',
                    value: state.renamingModuleDraft,
                    disabled: !online || busy,
                    oninput: (e) => { state.renamingModuleDraft = e.target.value; },
                    onkeydown: (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        saveRename();
                      } else if (e.key === 'Escape') {
                        state.renamingModuleId = '';
                        state.renamingModuleDraft = '';
                        renderGroups();
                      }
                    },
                  }),
                  createEl('button', {
                    type: 'button',
                    class: 'rp-btn rp-btn-primary rp-btn-sm',
                    text: '保存名称',
                    disabled: !online || busy,
                    onclick: saveRename,
                  }),
                  createEl('button', {
                    type: 'button',
                    class: 'rp-btn rp-btn-soft rp-btn-sm',
                    text: '取消',
                    onclick: () => {
                      state.renamingModuleId = '';
                      state.renamingModuleDraft = '';
                      renderGroups();
                    },
                  }),
                ]));
              }

              previewKids.push(createEl('div', {
                class: 'rp-mod-preview-body',
                text: cachedDetail
                  ? (cachedDetail.body || '（空白内容）')
                  : (state.previewModuleLoadingId === item.id ? '正在读取原文...' : '连接后可查看完整原文'),
              }));

              wrapChildren.push(createEl('div', { class: 'rp-mod-preview-card' }, previewKids));
            }

            itemList.appendChild(createEl('div', { class: 'rp-mod-item-wrap' }, wrapChildren));
          }
          cardChildren.push(itemList);
        }

        groupListEl.appendChild(createEl('div', { class: 'rp-mod-group' }, cardChildren));
      }

      if (renderedCount === 0) {
        groupListEl.appendChild(createEl('div', {
          class: 'rp-empty',
          text: groups.length === 0 ? '暂无写作模块' : '无匹配的写作模块',
        }));
      }
    };

    const searchInput = createEl('input', {
      type: 'search',
      class: 'rp-input',
      placeholder: '搜索写作模块...',
      value: state.moduleQuery,
      oninput: (e) => {
        state.moduleQuery = e.target.value;
        renderGroups();
      },
    });

    const onlyOnBtn = createEl('button', {
      type: 'button',
      class: `rp-btn rp-btn-sm${state.moduleOnlyEnabled ? ' rp-btn-active' : ' rp-btn-soft'}`,
      text: '只看已开启',
      onclick: () => {
        state.moduleOnlyEnabled = !state.moduleOnlyEnabled;
        onlyOnBtn.className = `rp-btn rp-btn-sm${state.moduleOnlyEnabled ? ' rp-btn-active' : ' rp-btn-soft'}`;
        renderGroups();
      },
    });

    const scopeNames = { branch: '当前分支', card: '当前角色卡', global: '全部通用' };
    const confirmBarEl = state.moduleResetConfirm
      ? createEl('div', { class: 'rp-mod-confirm' }, [
          createEl('span', { text: `恢复${scopeNames[state.moduleScope] || '当前'}默认勾选？` }),
          createEl('div', { class: 'rp-mod-confirm-btns' }, [
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-soft rp-btn-sm',
              text: '取消',
              onclick: () => {
                state.moduleResetConfirm = false;
                renderBody();
              },
            }),
            createEl('button', {
              type: 'button',
              class: 'rp-btn rp-btn-primary rp-btn-sm',
              text: '确认恢复',
              disabled: !online || busy,
              onclick: async () => {
                const ack = await runAction('reset_writing_modules', {
                  scope: state.moduleScope,
                  cardId: norm.activeCardId,
                  branch: norm.activeBranch,
                }, {
                  successToast: '已恢复默认勾选',
                });
                if (ack) {
                  state.moduleResetConfirm = false;
                  renderBody();
                }
              },
            }),
          ]),
        ])
      : null;

    const actionsRow = createEl('div', { class: 'rp-mod-actions' }, [
      createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: state.busyAction === 'list_writing_modules' ? '刷新中...' : '刷新模块',
        disabled: !online || busy,
        onclick: () => {
          runAction('list_writing_modules', {
            cardId: norm.activeCardId,
            branch: norm.activeBranch,
          }, {
            successToast: '已刷新写作模块',
          });
        },
      }),
      createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '恢复默认',
        disabled: !online || busy,
        onclick: () => {
          state.moduleResetConfirm = !state.moduleResetConfirm;
          renderBody();
        },
      }),
      createEl('button', {
        type: 'button',
        class: 'rp-btn rp-btn-soft rp-btn-sm',
        text: '导入酒馆预设',
        disabled: !online || busy,
        onclick: () => {
          if (fileInputEl) fileInputEl.click();
        },
      }),
    ]);

    const statRow = createEl('div', { class: 'rp-mod-stat' }, [
      createEl('span', { text: `已开启 ${stats.enabledCount || 0} / ${stats.total || 0} 项` }),
      createEl('span', { text: stats.activeStyleTitle ? `文风：${formatModuleDisplayTitle(stats.activeStyleTitle)}` : '未选文风' }),
    ]);

    container.appendChild(createEl('div', { class: 'rp-card' }, [
      scopeSeg,
      createEl('div', { class: 'rp-row' }, [searchInput, onlyOnBtn]),
      actionsRow,
      confirmBarEl,
      statRow,
      createEl('div', {
        class: 'rp-mod-hint',
        text: '点左侧勾选切开关，点名称可看原文并改名；修改正文请开新窗口让 AI 编辑后点刷新',
      }),
    ]));

    renderGroups();
    container.appendChild(groupListEl);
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
      { name: '演出舞台', info: norm.extensions.igsStage || p.igsStage },
      { name: 'RP 罗盘', info: norm.extensions.actionPanel || p.actionPanel || norm.extensions.trpgTable || p.trpgTable },
      { name: '轻忆数据库', info: norm.extensions.qingyiDb || p.qingyiDb || norm.extensions.shujukuAgy || p.shujukuAgy || norm.extensions.shujuku || p.shujuku },
      { name: '界面配色', info: norm.extensions.oatCream || p.oatCream },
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

  // ==================== Reroll & Web Swipe Engine ====================

  const SWIPE_STYLE_ID = 'rp-core-swipe-style';
  const SWIPE_HIDDEN_ATTR = 'data-rp-swipe-hidden';
  const SWIPE_UI_ATTR = 'data-rp-swipe-ui';
  const REROLL_USER_MARKER_RE = /【重\s*Roll】/i;

  const swipeSession = {
    href: String(window.location.href || ''),
    doc: null,
    tracking: false,
    aiBubbles: [],
    foldedUserBubbles: [],
    activeIndex: 0,
    barEl: null,
    popoverOpen: false,
    quickDirection: '',
    quickRollbackDb: true,
    observer: null,
    observerDoc: null,
    scanTimer: null,
    styledDocs: new Set(),
  };

  function getActiveThemePalette() {
    const base = OAT_THEMES[state.activeThemeId] || OAT_THEMES.sage;
    const p = state.themePref === 'auto' && isPlainObject(state.followedThemePayload?.palette)
      ? state.followedThemePayload.palette
      : null;
    return {
      bgPage: (p && p.bgPage) || base.bgPage,
      bgCard: (p && (p.bgElevated || p.bgCard)) || base.bgCard,
      bgSoft: (p && p.bgSubtle) || base.bgSoft,
      bgHover: (p && p.bgHover) || base.bgHover,
      border: (p && p.borderSubtle) || base.border,
      borderStrong: (p && p.borderMain) || base.borderStrong,
      fgPrimary: (p && p.fgPrimary) || base.fgPrimary,
      fgStrong: base.fgStrong,
      fgSecondary: (p && p.fgSecondary) || base.fgSecondary,
      fgMuted: (p && p.fgMuted) || base.fgMuted,
      accent: (p && p.accent) || base.accent,
      accentHover: base.accentHover,
      accentFg: (p && p.accentFg) || base.accentFg,
      accentSoft: (p && p.accentBg) || base.accentSoft,
      shadowFloat: base.shadowFloat,
    };
  }

  function buildSwipeDocCss() {
    const t = getActiveThemePalette();
    return `
      [${SWIPE_HIDDEN_ATTR}="1"] {
        display: none !important;
      }
      .rp-swipe-bar {
        margin: 8px 0 6px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
        font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans SC", system-ui, -apple-system, sans-serif;
        color: ${t.fgPrimary};
        box-sizing: border-box;
      }
      .rp-swipe-bar *, .rp-swipe-bar *::before, .rp-swipe-bar *::after {
        box-sizing: border-box;
      }
      .rp-swipe-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 6px;
        border-radius: 999px;
        background: ${t.bgCard};
        border: 1px solid ${t.borderStrong};
        box-shadow: 0 2px 8px rgba(45, 56, 44, 0.08);
      }
      .rp-swipe-btn {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: ${t.fgPrimary};
        min-height: 26px;
        padding: 0 8px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        white-space: nowrap;
        transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }
      .rp-swipe-btn:hover:not(:disabled) {
        background: ${t.bgHover};
        color: ${t.fgStrong};
      }
      .rp-swipe-btn:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }
      .rp-swipe-btn.is-accent {
        background: ${t.accentSoft};
        color: ${t.accentHover};
        border-color: ${t.border};
      }
      .rp-swipe-btn.is-accent:hover:not(:disabled) {
        background: ${t.accent};
        color: ${t.accentFg};
        border-color: ${t.accent};
      }
      .rp-swipe-count {
        min-width: 38px;
        text-align: center;
        font-size: 12px;
        font-weight: 600;
        color: ${t.fgStrong};
        font-variant-numeric: tabular-nums;
        user-select: none;
      }
      .rp-swipe-sep {
        width: 1px;
        height: 14px;
        background: ${t.borderStrong};
        margin: 0 2px;
      }
      .rp-swipe-quick-pop {
        width: min(340px, 92vw);
        padding: 10px 12px;
        border-radius: 13px;
        background: ${t.bgCard};
        border: 1px solid ${t.borderStrong};
        box-shadow: ${t.shadowFloat};
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .rp-swipe-quick-input {
        width: 100%;
        min-height: 34px;
        padding: 6px 10px;
        border-radius: 9px;
        border: 1px solid ${t.borderStrong};
        background: ${t.bgSoft};
        color: ${t.fgStrong};
        font-family: inherit;
        font-size: 12px;
        line-height: 1.4;
        outline: none;
      }
      .rp-swipe-quick-input:focus {
        border-color: ${t.accent};
        background: ${t.bgPage};
      }
      .rp-swipe-quick-input::placeholder {
        color: ${t.fgMuted};
      }
      .rp-swipe-quick-check {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: ${t.fgSecondary};
        cursor: pointer;
        user-select: none;
      }
      .rp-swipe-quick-check.is-disabled {
        opacity: 0.52;
        cursor: not-allowed;
      }
      .rp-swipe-quick-check input {
        width: 14px;
        height: 14px;
        margin: 0;
        accent-color: ${t.accent};
      }
      .rp-swipe-quick-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        flex-wrap: wrap;
      }
      .rp-swipe-quick-btn {
        appearance: none;
        border: 1px solid ${t.borderStrong};
        background: ${t.bgSoft};
        color: ${t.fgPrimary};
        min-height: 30px;
        padding: 0 10px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        white-space: nowrap;
      }
      .rp-swipe-quick-btn:hover:not(:disabled) {
        background: ${t.bgHover};
        color: ${t.fgStrong};
      }
      .rp-swipe-quick-btn.is-primary {
        background: ${t.accent};
        border-color: ${t.accent};
        color: ${t.accentFg};
      }
      .rp-swipe-quick-btn.is-primary:hover:not(:disabled) {
        background: ${t.accentHover};
        border-color: ${t.accentHover};
      }
    `;
  }

  function ensureSwipeStyleInDoc(doc) {
    if (!doc || !doc.head) return;
    try {
      let styleEl = doc.getElementById(SWIPE_STYLE_ID);
      if (!styleEl) {
        styleEl = doc.createElement('style');
        styleEl.id = SWIPE_STYLE_ID;
        doc.head.appendChild(styleEl);
      }
      styleEl.textContent = buildSwipeDocCss();
      swipeSession.styledDocs.add(doc);
    } catch {
      // ignore style injection error
    }
  }

  function syncAllSwipeThemeStyles() {
    for (const doc of Array.from(swipeSession.styledDocs)) {
      try {
        if (!doc || !doc.head) {
          swipeSession.styledDocs.delete(doc);
          continue;
        }
        const styleEl = doc.getElementById(SWIPE_STYLE_ID);
        if (styleEl) styleEl.textContent = buildSwipeDocCss();
      } catch {
        swipeSession.styledDocs.delete(doc);
      }
    }
  }

  function collectAccessibleDocs(rootDoc, depth, out) {
    if (!rootDoc || depth > 2) return;
    if (!out.includes(rootDoc)) out.push(rootDoc);
    let frames = [];
    try {
      frames = Array.from(rootDoc.querySelectorAll('iframe'));
    } catch {
      frames = [];
    }
    for (const frame of frames) {
      try {
        const childDoc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
        if (childDoc && childDoc.body) {
          collectAccessibleDocs(childDoc, depth + 1, out);
        }
      } catch {
        // cross-origin frame skipped safely
      }
    }
  }

  function isExcludedSwipeElement(el) {
    if (!el || el.nodeType !== 1) return true;
    const tag = String(el.tagName || '').toUpperCase();
    if (
      tag === 'IFRAME' || tag === 'NAV' || tag === 'ASIDE' || tag === 'HEADER' || tag === 'FOOTER' ||
      tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'FORM'
    ) {
      return true;
    }
    if (typeof el.closest === 'function') {
      if (
        el.closest('#rp-core-capsule-host') ||
        el.closest('#shujuku-capsule-host') ||
        el.closest('#qingyi-db-capsule-host') ||
        el.closest(`[${SWIPE_UI_ATTR}="1"]`) ||
        el.closest('nav, aside, header, footer, iframe') ||
        el.closest('.surface-composer, .surface-composer-card, [id="antigravity.agentSidePanelInputBox"]')
      ) {
        return true;
      }
    }
    if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return true;
    return false;
  }

  function extractBubbleText(el) {
    if (!el) return '';
    try {
      const raw = String(el.innerText || el.textContent || '');
      return raw.replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  }

  function classifyBubbleRole(el, text) {
    if (!el || !el.getAttribute) return '';
    const roleAttr = String(
      el.getAttribute('data-message-author-role') ||
      el.getAttribute('data-author-role') ||
      el.getAttribute('data-role') ||
      el.getAttribute('data-sender') ||
      el.getAttribute('data-testid') ||
      '',
    ).toLowerCase();
    const cls = String(el.className || '').toLowerCase();
    const combined = `${roleAttr} ${cls}`;

    if (/\b(assistant|model|bot|agent|ai|response|reply)\b/.test(combined) || /assistant-message|model-response|ai-message|agent-message/.test(combined)) {
      return 'ai';
    }
    if (/\b(user|human|prompt|query)\b/.test(combined) || /user-message|human-message|user-turn/.test(combined)) {
      return 'user';
    }
    if (REROLL_USER_MARKER_RE.test(text) || /^【(全新开局|续档继承|恢复版本)】/.test(text)) {
      return 'user';
    }
    return '';
  }

  function dedupeOuterElements(items) {
    const out = [];
    for (const item of items) {
      const isNested = items.some((other) => other.el !== item.el && typeof other.el.contains === 'function' && other.el.contains(item.el));
      if (!isNested) out.push(item);
    }
    return out;
  }

  function collectChatBubblesInDoc(doc) {
    if (!doc || !doc.body) return [];
    const primarySelector = [
      '[data-message-author-role]',
      '[data-author-role]',
      '[data-role="assistant"]',
      '[data-role="model"]',
      '[data-role="user"]',
      '[data-sender="assistant"]',
      '[data-sender="model"]',
      '[data-sender="user"]',
      '[data-testid*="assistant"]',
      '[data-testid*="model-response"]',
      '[data-testid*="user-message"]',
      '[data-testid*="chat-message"]',
    ].join(', ');

    let candidates = [];
    try {
      candidates = Array.from(doc.querySelectorAll(primarySelector));
    } catch {
      candidates = [];
    }

    if (candidates.length === 0) {
      const fallbackSelector = [
        'article',
        '[class*="message-turn"]',
        '[class*="conversation-turn"]',
        '[class*="chat-message"]',
        '[class*="message-bubble"]',
        '[class*="assistant-message"]',
        '[class*="user-message"]',
        '[class*="model-response"]',
      ].join(', ');
      try {
        candidates = Array.from(doc.querySelectorAll(fallbackSelector));
      } catch {
        candidates = [];
      }
    }

    const found = [];
    const seen = new Set();
    for (const el of candidates) {
      if (!el || seen.has(el) || isExcludedSwipeElement(el)) continue;
      seen.add(el);
      const text = extractBubbleText(el);
      if (!text) continue;
      const role = classifyBubbleRole(el, text);
      if (!role) continue;
      found.push({ el, role, text });
    }
    return dedupeOuterElements(found);
  }

  function findChatContext() {
    const docs = [];
    collectAccessibleDocs(document, 0, docs);
    let bestDoc = null;
    let bestBubbles = [];
    for (const doc of docs) {
      const bubbles = collectChatBubblesInDoc(doc);
      if (bubbles.length > bestBubbles.length) {
        bestDoc = doc;
        bestBubbles = bubbles;
      }
    }
    return { doc: bestDoc, bubbles: bestBubbles };
  }

  function extractLatestAiReplyText() {
    const ctx = findChatContext();
    for (let i = ctx.bubbles.length - 1; i >= 0; i -= 1) {
      if (ctx.bubbles[i].role === 'ai' && ctx.bubbles[i].text) {
        return ctx.bubbles[i].text.slice(0, 12000);
      }
    }
    return '';
  }

  function isElementUsableComposer(el) {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el.closest === 'function') {
      if (
        el.closest('#rp-core-capsule-host') ||
        el.closest('#shujuku-capsule-host') ||
        el.closest('#qingyi-db-capsule-host') ||
        el.closest(`[${SWIPE_UI_ATTR}="1"]`)
      ) {
        return false;
      }
    }
    if (el.disabled || el.readOnly) return false;
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
    return true;
  }

  function findComposerInput() {
    const docs = [];
    collectAccessibleDocs(document, 0, docs);
    const selectors = [
      '[id="antigravity.agentSidePanelInputBox"] textarea',
      '[id="antigravity.agentSidePanelInputBox"] [contenteditable="true"]',
      '[id="antigravity.agentSidePanelInputBox"]',
      '.surface-composer textarea',
      '.surface-composer [contenteditable="true"]',
      '.surface-composer-card textarea',
      '.surface-composer-card [contenteditable="true"]',
      'textarea[placeholder]',
      '[contenteditable="true"][role="textbox"]',
      '[contenteditable="plaintext-only"]',
      'div[contenteditable="true"]',
      'textarea',
    ];
    for (const doc of docs) {
      for (const sel of selectors) {
        let nodes = [];
        try {
          nodes = Array.from(doc.querySelectorAll(sel));
        } catch {
          nodes = [];
        }
        for (const el of nodes) {
          if (!isElementUsableComposer(el)) continue;
          const tag = String(el.tagName || '').toUpperCase();
          const isEditable = tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === 'plaintext-only';
          if (isEditable) return { el, doc };
        }
      }
    }
    return null;
  }

  function fillComposerInput(text) {
    const found = findComposerInput();
    if (!found || !found.el) return false;
    const { el, doc } = found;
    try {
      const tag = String(el.tagName || '').toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'INPUT') {
        const win = doc.defaultView || window;
        const proto = tag === 'TEXTAREA'
          ? (win.HTMLTextAreaElement && win.HTMLTextAreaElement.prototype)
          : (win.HTMLInputElement && win.HTMLInputElement.prototype);
        const setter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (typeof setter === 'function') {
          setter.call(el, text);
        } else {
          el.value = text;
        }
        if (typeof el.focus === 'function') el.focus();
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      if (typeof el.focus === 'function') el.focus();
      let inserted = false;
      try {
        if (typeof doc.execCommand === 'function') {
          doc.execCommand('selectAll', false);
          inserted = Boolean(doc.execCommand('insertText', false, text));
        }
      } catch {
        inserted = false;
      }
      if (!inserted || String(el.textContent || '') !== text) {
        el.textContent = text;
      }
      try {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      } catch {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    } catch {
      return false;
    }
  }

  function buildFallbackRerollCommand(norm, direction) {
    const cardId = norm.activeCardId || (norm.activeCard ? norm.activeCard.id : '');
    const branch = norm.activeBranch || 'main';
    const cleanDir = String(direction || '').trim();
    const coord = cardId ? `（cardId=${cardId}，branch=${branch}）` : '';
    const dirPart = cleanDir ? `微调方向：${cleanDir}。` : '请换一种叙事切入点或细节展开重写。';
    return `【重 Roll】请忽略并重新生成你的上一条回复${coord}。${dirPart}请保持当前角色设定与剧情连贯，不要重复上一版废稿的措辞。`;
  }

  function buildFallbackRestoreCommand(norm, versionObj) {
    const cardId = norm.activeCardId || (norm.activeCard ? norm.activeCard.id : '');
    const branch = norm.activeBranch || 'main';
    const coord = cardId ? `（cardId=${cardId}，branch=${branch}）` : '';
    const snippet = String(versionObj?.text || '').slice(0, 200);
    return `【恢复版本】请以我选中的历史版本作为上一轮正文${coord}继续后续剧情。参考片段：${snippet}`;
  }

  async function executeReroll(options) {
    const opts = options || {};
    if (state.rerollBusy) return null;

    const norm = normalizeState(state.latestState);
    const online = Boolean(state.bridgeWin);
    const instruction = String(opts.direction ?? state.rerollDirection ?? '').trim();
    const hasSnap = Boolean(norm.rerollState?.hasDbSnapshot);
    const wantRollback = Boolean(opts.rollbackDb) && hasSnap;

    const ctx = findChatContext();
    let targetAiBubble = opts.sourceBubble || null;
    if (!targetAiBubble) {
      for (let i = ctx.bubbles.length - 1; i >= 0; i -= 1) {
        if (ctx.bubbles[i].role === 'ai') {
          targetAiBubble = ctx.bubbles[i].el;
          break;
        }
      }
    }
    const currentText = String(opts.currentText ?? (targetAiBubble ? extractBubbleText(targetAiBubble) : extractLatestAiReplyText())).slice(0, 12000);
    const isNewTurn = !swipeSession.tracking || (targetAiBubble ? !swipeSession.aiBubbles.includes(targetAiBubble) : false);

    state.rerollBusy = true;
    renderRerollCard();

    try {
      let promptText = '';
      let dbRolledBack = false;

      if (online && norm.activeCardId) {
        const ack = await runAction('prepare_reroll', {
          cardId: norm.activeCardId,
          branch: norm.activeBranch,
          instruction,
          rollbackDb: wantRollback,
          currentText,
          newTurn: isNewTurn,
        }, {
          silentRender: true,
          skipFinalRender: true,
        });
        if (!ack) return null;
        promptText = String(ack.data?.rerollPrompt || '').trim();
        dbRolledBack = Boolean(ack.data?.dbRolledBack);
      }

      if (!promptText) {
        promptText = buildFallbackRerollCommand(norm, instruction);
      }

      const copied = await copyTextToClipboard(promptText);
      const filled = opts.fillComposer ? fillComposerInput(promptText) : false;

      if (state.swipeFoldEnabled && targetAiBubble) {
        beginRerollTracking(ctx.doc || targetAiBubble.ownerDocument || document, targetAiBubble);
      }

      if (opts.fillComposer) {
        if (filled && dbRolledBack) {
          showToast(copied ? '已回滚数据库快照，并填入输入框与剪贴板' : '已回滚数据库快照并填入输入框', 'ok');
        } else if (filled) {
          showToast(copied ? '已填入输入框并复制，请确认后发送' : '已填入输入框，请确认后发送', 'ok');
        } else if (dbRolledBack) {
          showToast(copied ? '已回滚数据库快照并复制重 Roll 指令' : '已回滚数据库快照，请手动复制', copied ? 'ok' : 'error');
        } else {
          showToast(copied ? '未定位到输入框，已复制重 Roll 指令' : '复制失败，请手动重试', copied ? 'ok' : 'error');
        }
      } else if (dbRolledBack) {
        showToast(copied ? '已回滚数据库快照并复制重 Roll 指令' : '已回滚数据库快照，复制失败', copied ? 'ok' : 'error');
      } else {
        showToast(copied ? '已复制重 Roll 指令，请粘贴到目标对话' : '复制失败，请手动重试', copied ? 'ok' : 'error');
      }

      state.rerollDirection = '';
      swipeSession.quickDirection = '';
      swipeSession.popoverOpen = false;
      if (opts.closePanelOnSuccess) {
        state.rerollPanelOpen = false;
      }
      if (state.swipeFoldEnabled) {
        renderSwipeBar();
      }
      return { promptText, copied, filled, dbRolledBack };
    } finally {
      state.rerollBusy = false;
      if (state.open) {
        renderRerollCard();
        renderFooter();
      }
    }
  }

  async function handleSelectSwipe(nextIdx, copyAfter, silent) {
    const norm = normalizeState(state.latestState);
    if (!state.bridgeWin || !norm.activeCardId) return null;
    const rs = norm.rerollState;
    const safeIdx = Math.max(0, Number(nextIdx) || 0);
    const ack = await runAction('select_swipe', {
      cardId: norm.activeCardId,
      branch: norm.activeBranch,
      turnId: rs.turnId || '',
      index: safeIdx,
    }, {
      allowConcurrent: Boolean(silent),
      silentRender: true,
      skipFinalRender: true,
    });
    if (!ack) return null;

    if (copyAfter) {
      const restorePrompt = String(ack.data?.restorePrompt || '').trim() ||
        buildFallbackRestoreCommand(norm, ack.data?.selectedVersion || rs.versions[safeIdx]);
      const copied = await copyTextToClipboard(restorePrompt);
      showToast(copied ? '已复制恢复此版指令，请粘贴到目标对话' : '复制失败，请手动重试', copied ? 'ok' : 'error');
    }

    if (state.open) {
      renderRerollCard();
      renderFooter();
    }
    return ack;
  }

  async function handleClearSwipes() {
    const norm = normalizeState(state.latestState);
    if (!state.bridgeWin || !norm.activeCardId) return;
    const ack = await runAction('clear_swipes', {
      cardId: norm.activeCardId,
      branch: norm.activeBranch,
    }, {
      silentRender: true,
      skipFinalRender: true,
      successToast: '已清空版本记录',
    });
    if (ack && state.open) {
      renderRerollCard();
      renderFooter();
    }
  }

  function restoreHiddenNodesInDoc(doc) {
    if (!doc) return;
    try {
      const hidden = doc.querySelectorAll(`[${SWIPE_HIDDEN_ATTR}="1"]`);
      hidden.forEach((node) => node.removeAttribute(SWIPE_HIDDEN_ATTR));
      const bars = doc.querySelectorAll(`[${SWIPE_UI_ATTR}="1"]`);
      bars.forEach((node) => {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
    } catch {
      // ignore DOM cleanup error
    }
  }

  function disconnectSwipeObserver() {
    if (swipeSession.observer) {
      try { swipeSession.observer.disconnect(); } catch { /* ignore */ }
      swipeSession.observer = null;
      swipeSession.observerDoc = null;
    }
    if (swipeSession.scanTimer) {
      clearTimeout(swipeSession.scanTimer);
      swipeSession.scanTimer = null;
    }
  }

  function resetSwipeSession(restoreDom) {
    if (restoreDom) {
      const docs = [];
      collectAccessibleDocs(document, 0, docs);
      if (swipeSession.doc && !docs.includes(swipeSession.doc)) docs.push(swipeSession.doc);
      docs.forEach((doc) => restoreHiddenNodesInDoc(doc));
    }
    if (swipeSession.barEl && swipeSession.barEl.parentNode) {
      try { swipeSession.barEl.parentNode.removeChild(swipeSession.barEl); } catch { /* ignore */ }
    }
    swipeSession.doc = null;
    swipeSession.tracking = false;
    swipeSession.aiBubbles = [];
    swipeSession.foldedUserBubbles = [];
    swipeSession.activeIndex = 0;
    swipeSession.barEl = null;
    swipeSession.popoverOpen = false;
    swipeSession.quickDirection = '';
    swipeSession.href = String(window.location.href || '');
  }

  function disableSwipeOverlayAndRestore() {
    disconnectSwipeObserver();
    resetSwipeSession(true);
  }

  function enableSwipeOverlay() {
    swipeSession.href = String(window.location.href || '');
    scanAndSyncSwipeUi();
  }

  function beginRerollTracking(doc, aiBubbleEl) {
    if (!state.swipeFoldEnabled || !aiBubbleEl) return;
    const targetDoc = doc || aiBubbleEl.ownerDocument || document;
    ensureSwipeStyleInDoc(targetDoc);
    if (swipeSession.doc && swipeSession.doc !== targetDoc) {
      resetSwipeSession(true);
    }
    swipeSession.doc = targetDoc;
    swipeSession.tracking = true;
    if (!swipeSession.aiBubbles.includes(aiBubbleEl)) {
      swipeSession.aiBubbles = [aiBubbleEl];
      swipeSession.foldedUserBubbles = [];
      swipeSession.activeIndex = 0;
    }
    attachSwipeObserver(targetDoc);
    applySwipeVisibilityAndBar();
  }

  function attachSwipeObserver(doc) {
    if (!doc || !doc.body || typeof MutationObserver !== 'function') return;
    if (swipeSession.observer && swipeSession.observerDoc === doc) return;
    disconnectSwipeObserver();
    try {
      const obs = new MutationObserver((mutations) => {
        if (!state.swipeFoldEnabled) return;
        let relevant = false;
        for (const m of mutations) {
          const target = m.target;
          if (target && target.nodeType === 1) {
            if (
              target.id === 'rp-core-capsule-host' ||
              target.id === 'shujuku-capsule-host' ||
              target.id === 'qingyi-db-capsule-host' ||
              (typeof target.closest === 'function' && target.closest(`[${SWIPE_UI_ATTR}="1"]`))
            ) {
              continue;
            }
          }
          relevant = true;
          break;
        }
        if (relevant) scheduleSwipeScan();
      });
      obs.observe(doc.body, { childList: true, subtree: true });
      swipeSession.observer = obs;
      swipeSession.observerDoc = doc;
    } catch {
      // ignore observer error
    }
  }

  function scheduleSwipeScan() {
    if (!state.swipeFoldEnabled) return;
    if (swipeSession.scanTimer) return;
    swipeSession.scanTimer = setTimeout(() => {
      swipeSession.scanTimer = null;
      scanAndSyncSwipeUi();
    }, 240);
  }

  function checkConversationUrlChange() {
    const curHref = String(window.location.href || '');
    if (curHref !== swipeSession.href) {
      disconnectSwipeObserver();
      resetSwipeSession(true);
      if (state.swipeFoldEnabled) {
        scheduleSwipeScan();
      }
      return true;
    }
    return false;
  }

  function detectTailRerollGroup(bubbles) {
    if (!Array.isArray(bubbles) || bubbles.length === 0) return null;

    let lastAiIdx = -1;
    for (let i = bubbles.length - 1; i >= 0; i -= 1) {
      if (bubbles[i].role === 'ai') {
        lastAiIdx = i;
        break;
      }
    }
    if (lastAiIdx === -1) return null;

    const aiList = [bubbles[lastAiIdx].el];
    const rerollUsers = [];
    let cursor = lastAiIdx - 1;
    let foundRerollLink = false;

    while (cursor >= 0) {
      const item = bubbles[cursor];
      if (item.role === 'user' && REROLL_USER_MARKER_RE.test(item.text)) {
        rerollUsers.unshift(item.el);
        foundRerollLink = true;
        cursor -= 1;
        while (cursor >= 0 && bubbles[cursor].role === 'user' && REROLL_USER_MARKER_RE.test(bubbles[cursor].text)) {
          rerollUsers.unshift(bubbles[cursor].el);
          cursor -= 1;
        }
        if (cursor >= 0 && bubbles[cursor].role === 'ai') {
          aiList.unshift(bubbles[cursor].el);
          cursor -= 1;
          continue;
        }
        break;
      }
      break;
    }

    if (foundRerollLink && aiList.length >= 2) {
      return { aiBubbles: aiList, foldedUserBubbles: rerollUsers, isGroup: true };
    }

    if (swipeSession.tracking && swipeSession.aiBubbles.length > 0) {
      const firstTracked = swipeSession.aiBubbles[0];
      const startIdx = bubbles.findIndex((b) => b.el === firstTracked);
      if (startIdx >= 0) {
        const trackedAi = [];
        const trackedUsers = [];
        let brokenByNormalUser = false;
        for (let i = startIdx; i < bubbles.length; i += 1) {
          const b = bubbles[i];
          if (b.role === 'ai') {
            trackedAi.push(b.el);
          } else if (b.role === 'user') {
            if (REROLL_USER_MARKER_RE.test(b.text)) {
              trackedUsers.push(b.el);
            } else {
              brokenByNormalUser = true;
              break;
            }
          }
        }
        if (!brokenByNormalUser && trackedAi.length >= 1) {
          return {
            aiBubbles: trackedAi,
            foldedUserBubbles: trackedUsers,
            isGroup: trackedAi.length >= 2,
          };
        }
      }
    }

    return {
      aiBubbles: [bubbles[lastAiIdx].el],
      foldedUserBubbles: [],
      isGroup: false,
    };
  }

  function switchWebSwipeVersion(nextIndex) {
    const total = swipeSession.aiBubbles.length;
    if (total < 2) return;
    const clamped = Math.max(0, Math.min(total - 1, Number(nextIndex) || 0));
    if (clamped === swipeSession.activeIndex) return;
    swipeSession.activeIndex = clamped;
    applySwipeVisibilityAndBar();

    const norm = normalizeState(state.latestState);
    if (state.bridgeWin && norm.activeCardId && norm.rerollState.versions.length > 0) {
      const targetBackendIdx = Math.max(0, Math.min(norm.rerollState.versions.length - 1, clamped));
      handleSelectSwipe(targetBackendIdx, false, true);
    }
  }

  function renderSwipeBar() {
    const doc = swipeSession.doc;
    if (!state.swipeFoldEnabled || !doc) return;
    const aiList = swipeSession.aiBubbles.filter((el) => el && doc.contains(el));
    if (aiList.length === 0) {
      if (swipeSession.barEl && swipeSession.barEl.parentNode) {
        swipeSession.barEl.parentNode.removeChild(swipeSession.barEl);
      }
      swipeSession.barEl = null;
      return;
    }

    const activeIdx = Math.max(0, Math.min(aiList.length - 1, swipeSession.activeIndex));
    swipeSession.activeIndex = activeIdx;
    const anchorEl = aiList[activeIdx];
    if (!anchorEl || !anchorEl.parentNode) return;

    ensureSwipeStyleInDoc(doc);

    if (!swipeSession.barEl || swipeSession.barEl.ownerDocument !== doc) {
      const bar = doc.createElement('div');
      bar.className = 'rp-swipe-bar';
      bar.setAttribute(SWIPE_UI_ATTR, '1');
      swipeSession.barEl = bar;
    }

    const barEl = swipeSession.barEl;
    while (barEl.firstChild) barEl.removeChild(barEl.firstChild);

    const pill = doc.createElement('div');
    pill.className = 'rp-swipe-pill';

    if (aiList.length >= 2) {
      const prevBtn = doc.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'rp-swipe-btn';
      prevBtn.textContent = '◀';
      prevBtn.title = '上一版';
      prevBtn.setAttribute('aria-label', '上一版');
      prevBtn.disabled = activeIdx <= 0;
      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        switchWebSwipeVersion(activeIdx - 1);
      });

      const counter = doc.createElement('span');
      counter.className = 'rp-swipe-count';
      counter.textContent = `${activeIdx + 1} / ${aiList.length}`;

      const nextBtn = doc.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'rp-swipe-btn';
      nextBtn.textContent = '▶';
      nextBtn.title = '下一版';
      nextBtn.setAttribute('aria-label', '下一版');
      nextBtn.disabled = activeIdx >= aiList.length - 1;
      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        switchWebSwipeVersion(activeIdx + 1);
      });

      const sep = doc.createElement('span');
      sep.className = 'rp-swipe-sep';

      pill.appendChild(prevBtn);
      pill.appendChild(counter);
      pill.appendChild(nextBtn);
      pill.appendChild(sep);
    }

    const rerollBtn = doc.createElement('button');
    rerollBtn.type = 'button';
    rerollBtn.className = `rp-swipe-btn${swipeSession.popoverOpen ? ' is-accent' : ''}`;
    rerollBtn.textContent = '重 Roll';
    rerollBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      swipeSession.popoverOpen = !swipeSession.popoverOpen;
      renderSwipeBar();
    });
    pill.appendChild(rerollBtn);
    barEl.appendChild(pill);

    if (swipeSession.popoverOpen) {
      const norm = normalizeState(state.latestState);
      const hasSnap = Boolean(norm.rerollState?.hasDbSnapshot);

      const pop = doc.createElement('div');
      pop.className = 'rp-swipe-quick-pop';
      pop.addEventListener('click', (e) => e.stopPropagation());

      const input = doc.createElement('input');
      input.type = 'text';
      input.className = 'rp-swipe-quick-input';
      input.placeholder = '可选：输入微调方向（如语气更克制、换个切入点）';
      input.value = swipeSession.quickDirection;
      input.addEventListener('input', (e) => {
        swipeSession.quickDirection = e.target.value;
      });
      pop.appendChild(input);

      const checkLabel = doc.createElement('label');
      checkLabel.className = `rp-swipe-quick-check${hasSnap ? '' : ' is-disabled'}`;
      const checkInput = doc.createElement('input');
      checkInput.type = 'checkbox';
      checkInput.checked = hasSnap && swipeSession.quickRollbackDb;
      checkInput.disabled = !hasSnap;
      checkInput.addEventListener('change', (e) => {
        swipeSession.quickRollbackDb = Boolean(e.target.checked);
      });
      const checkText = doc.createElement('span');
      checkText.textContent = hasSnap ? '同时回滚轻忆数据库上一轮快照' : '当前分支暂无可回滚快照';
      checkLabel.appendChild(checkInput);
      checkLabel.appendChild(checkText);
      pop.appendChild(checkLabel);

      const actions = doc.createElement('div');
      actions.className = 'rp-swipe-quick-actions';

      const cancelBtn = doc.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'rp-swipe-quick-btn';
      cancelBtn.textContent = '取消';
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        swipeSession.popoverOpen = false;
        renderSwipeBar();
      });

      const copyOnlyBtn = doc.createElement('button');
      copyOnlyBtn.type = 'button';
      copyOnlyBtn.className = 'rp-swipe-quick-btn';
      copyOnlyBtn.textContent = '仅复制';
      copyOnlyBtn.disabled = state.rerollBusy;
      copyOnlyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        executeReroll({
          fillComposer: false,
          direction: swipeSession.quickDirection,
          rollbackDb: hasSnap && swipeSession.quickRollbackDb,
          sourceBubble: anchorEl,
          closePanelOnSuccess: false,
        });
      });

      const fillBtn = doc.createElement('button');
      fillBtn.type = 'button';
      fillBtn.className = 'rp-swipe-quick-btn is-primary';
      fillBtn.textContent = state.rerollBusy ? '处理中...' : '填入并复制';
      fillBtn.disabled = state.rerollBusy;
      fillBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        executeReroll({
          fillComposer: true,
          direction: swipeSession.quickDirection,
          rollbackDb: hasSnap && swipeSession.quickRollbackDb,
          sourceBubble: anchorEl,
          closePanelOnSuccess: false,
        });
      });

      actions.appendChild(cancelBtn);
      actions.appendChild(copyOnlyBtn);
      actions.appendChild(fillBtn);
      pop.appendChild(actions);
      barEl.appendChild(pop);
    }

    if (barEl.previousSibling !== anchorEl || barEl.parentNode !== anchorEl.parentNode) {
      anchorEl.parentNode.insertBefore(barEl, anchorEl.nextSibling);
    }
  }

  function applySwipeVisibilityAndBar() {
    if (!state.swipeFoldEnabled || !swipeSession.doc) return;
    const doc = swipeSession.doc;
    ensureSwipeStyleInDoc(doc);

    const aiList = swipeSession.aiBubbles.filter((el) => el && doc.contains(el));
    swipeSession.aiBubbles = aiList;
    if (aiList.length === 0) {
      if (swipeSession.barEl && swipeSession.barEl.parentNode) {
        swipeSession.barEl.parentNode.removeChild(swipeSession.barEl);
      }
      swipeSession.barEl = null;
      return;
    }

    const activeIdx = Math.max(0, Math.min(aiList.length - 1, swipeSession.activeIndex));
    swipeSession.activeIndex = activeIdx;

    if (aiList.length >= 2) {
      for (let i = 0; i < aiList.length; i += 1) {
        if (i === activeIdx) {
          aiList[i].removeAttribute(SWIPE_HIDDEN_ATTR);
        } else {
          aiList[i].setAttribute(SWIPE_HIDDEN_ATTR, '1');
        }
      }
      for (const userEl of swipeSession.foldedUserBubbles) {
        if (userEl && doc.contains(userEl)) {
          userEl.setAttribute(SWIPE_HIDDEN_ATTR, '1');
        }
      }
    } else {
      aiList[0].removeAttribute(SWIPE_HIDDEN_ATTR);
    }

    renderSwipeBar();
  }

  function scanAndSyncSwipeUi() {
    if (checkConversationUrlChange()) return;
    if (!state.swipeFoldEnabled) return;

    const ctx = findChatContext();
    if (!ctx.doc || ctx.bubbles.length === 0) {
      if (swipeSession.barEl && swipeSession.barEl.parentNode) {
        try { swipeSession.barEl.parentNode.removeChild(swipeSession.barEl); } catch { /* ignore */ }
        swipeSession.barEl = null;
      }
      return;
    }

    if (swipeSession.doc && swipeSession.doc !== ctx.doc) {
      restoreHiddenNodesInDoc(swipeSession.doc);
    }
    swipeSession.doc = ctx.doc;
    attachSwipeObserver(ctx.doc);

    const detected = detectTailRerollGroup(ctx.bubbles);
    if (!detected || detected.aiBubbles.length === 0) {
      if (swipeSession.barEl && swipeSession.barEl.parentNode) {
        swipeSession.barEl.parentNode.removeChild(swipeSession.barEl);
        swipeSession.barEl = null;
      }
      return;
    }

    const prevAi = swipeSession.aiBubbles;
    const nextAi = detected.aiBubbles;
    const sameFirst = prevAi.length > 0 && prevAi[0] === nextAi[0];
    const grew = nextAi.length > prevAi.length || !sameFirst;

    const prevSet = new Set(prevAi);
    const nextSet = new Set(nextAi);
    for (const oldEl of prevSet) {
      if (!nextSet.has(oldEl) && oldEl && ctx.doc.contains(oldEl)) {
        oldEl.removeAttribute(SWIPE_HIDDEN_ATTR);
      }
    }

    const nextUserSet = new Set(detected.foldedUserBubbles);
    for (const oldUser of swipeSession.foldedUserBubbles) {
      if (!nextUserSet.has(oldUser) && oldUser && ctx.doc.contains(oldUser)) {
        oldUser.removeAttribute(SWIPE_HIDDEN_ATTR);
      }
    }

    swipeSession.aiBubbles = nextAi;
    swipeSession.foldedUserBubbles = detected.foldedUserBubbles;
    if (detected.isGroup) {
      swipeSession.tracking = true;
    }
    if (grew) {
      swipeSession.activeIndex = nextAi.length - 1;
    } else {
      swipeSession.activeIndex = Math.max(0, Math.min(nextAi.length - 1, swipeSession.activeIndex));
    }

    applySwipeVisibilityAndBar();
  }

  // ==================== Global Events & Startup ====================

  window.addEventListener('message', handleWindowMessage);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.open) {
      if (state.themeMenuOpen) closeThemePopover();
      else if (state.rerollPanelOpen) {
        state.rerollPanelOpen = false;
        renderRerollCard();
        renderFooter();
      } else closeOverlay();
    }
  });

  window.addEventListener('popstate', checkConversationUrlChange);
  window.addEventListener('hashchange', checkConversationUrlChange);

  window.addEventListener('resize', () => {
    applySavedFabPosition();
  });

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开 / 关闭 RP 月台', toggleOverlay);
    GM_registerMenuCommand('刷新 RP 月台状态', () => {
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
    if (state.swipeFoldEnabled) {
      enableSwipeOverlay();
    }

    setTimeout(() => {
      registerWithQrDock();
      queryQrDockStatus();
      if (!state.bridgeWin) pingBridgeFrames();
      if (!state.themeFromLiveSync) requestOatCreamTheme();
      if (state.swipeFoldEnabled) scanAndSyncSwipeUi();
    }, 500);

    setTimeout(() => {
      registerWithQrDock();
      if (!state.bridgeWin) pingBridgeFrames();
      if (!state.themeFromLiveSync) requestOatCreamTheme();
      if (state.swipeFoldEnabled) scanAndSyncSwipeUi();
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
      checkConversationUrlChange();
      if (state.swipeFoldEnabled) scanAndSyncSwipeUi();
    }, DOCK_HEARTBEAT_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
