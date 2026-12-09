// ==UserScript==
// @name         轻忆数据库胶囊
// @namespace    rp-studio-qingyi-db-capsule
// @version      0.4.0
// @description  Antigravity 网页端轻忆数据库浮层，接入底部胶囊栏查看编辑表格、查看本轮读取透视、管理模板与大表归档及数据维护。
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/qingyi-db-capsule.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/qingyi-db-capsule.user.js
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
  if (window.__QINGYI_DB_CAPSULE_LOADED__) return;
  window.__QINGYI_DB_CAPSULE_LOADED__ = true;

  const PROTOCOL_VERSION = '0.1.0';
  const CAPSULE_PREFIX = 'qingyi-db-capsule';
  const ACTION_TIMEOUT_MS = 15000;
  const DOCK_FALLBACK_DELAY_MS = 3000;
  const DOCK_HEARTBEAT_MS = 5000;

  const KEY_FAB_POS = 'qingyi_db_capsule_fab_pos_v1';
  const KEY_ACTIVE_TAB = 'qingyi_db_capsule_active_tab_v1';
  const KEY_THEME_PREF = 'qingyi_db_capsule_skin_pref_v1';

  const TABS = [
    { id: 'tables', label: '表格' },
    { id: 'inspect', label: '透视' },
    { id: 'templates', label: '模板' },
    { id: 'settings', label: '设置' },
  ];

  const FREQUENCY_OPTIONS = [
    { value: 'every_1', turns: 1, label: '每轮' },
    { value: 'every_2', turns: 2, label: '每 2 轮' },
    { value: 'every_3', turns: 3, label: '每 3 轮' },
    { value: 'every_5', turns: 5, label: '每 5 轮' },
    { value: 'manual', turns: 0, label: '仅手动' },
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
      dangerSoft: 'rgba(166, 70, 50, 0.12)',
      backdrop: 'rgba(35, 38, 35, 0.22)',
      shadowFloat: '0 10px 30px rgba(45, 56, 44, 0.12)',
      toastBg: '#232623',
      toastFg: '#FFFFFF',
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
      dangerSoft: 'rgba(216, 119, 106, 0.16)',
      backdrop: 'rgba(6, 8, 12, 0.52)',
      shadowFloat: '0 12px 32px rgba(0, 0, 0, 0.44)',
      toastBg: '#2A2F37',
      toastFg: '#ECF0F6',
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
      dangerSoft: 'rgba(178, 91, 120, 0.14)',
      backdrop: 'rgba(54, 62, 82, 0.22)',
      shadowFloat: '0 10px 28px rgba(96, 120, 162, 0.14)',
      toastBg: '#2A3142',
      toastFg: '#FFFFFF',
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
      dangerSoft: 'rgba(166, 70, 50, 0.12)',
      backdrop: 'rgba(30, 34, 40, 0.24)',
      shadowFloat: '0 8px 26px rgba(38, 42, 48, 0.14)',
      toastBg: '#16181A',
      toastFg: '#FAF5EB',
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
      dangerSoft: 'rgba(168, 66, 50, 0.14)',
      backdrop: 'rgba(32, 34, 40, 0.26)',
      shadowFloat: '0 10px 28px rgba(40, 42, 48, 0.13)',
      toastBg: '#1D1F24',
      toastFg: '#FDF9F2',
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
      dangerSoft: 'rgba(216, 119, 106, 0.16)',
      backdrop: 'rgba(6, 7, 10, 0.58)',
      shadowFloat: '0 12px 32px rgba(0, 0, 0, 0.48)',
      toastBg: '#2C2F38',
      toastFg: '#F6F2E8',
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
    activeTab: loadStored(KEY_ACTIVE_TAB, 'tables'),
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
    // Table editing UI state
    activeSheetKey: '',
    tableSearchQuery: '',
    editingCell: null, // { sheetKey, rowIndex, colIndex, value }
    addingRow: false,
    newRowValues: {},
    confirmDeleteKey: '',
    confirmDeleteColIdx: -1,
    confirmTemplateId: '',
    pendingImportKind: '', // 'template' | 'archive'
    customIntervalInput: '',
    archiveThresholdInput: '',
    confirmClearMemory: false,
    confirmResetTables: false,
    inspectData: null,
    inspectLoading: false,
    schemaEditor: null, // { mode: 'create'|'edit', sheetKey, name, recallTier, columns: [{ oldIndex, name }], note, initNode, insertNode, updateNode, deleteNode, confirmDelete }
  };

  if (!TABS.some((t) => t.id === state.activeTab)) state.activeTab = 'tables';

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
  let quickBarEl = null;
  let tabBarEl = null;
  let bodyEl = null;
  let footerEl = null;
  let disconnectBannerEl = null;
  let legacyMigrateBannerEl = null;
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

  function formatDateTime(input) {
    if (!input) return '';
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return String(input);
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

  // ==================== State Adapter (chatSheets v2 & qingyi-db) ====================

  function extractSheetsFromRaw(raw) {
    const sheets = [];
    if (Array.isArray(raw.sheets)) {
      raw.sheets.forEach((sh, idx) => {
        if (!isPlainObject(sh)) return;
        const rawContent = Array.isArray(sh.content) ? sh.content : null;
        let headers = Array.isArray(sh.headers) ? sh.headers.map((h) => String(h ?? '')) : [];
        let rows = Array.isArray(sh.rows) ? sh.rows : [];
        if (rawContent && rawContent.length > 0 && headers.length === 0) {
          headers = Array.isArray(rawContent[0]) ? rawContent[0].map((h) => String(h ?? '')) : [];
          rows = rawContent.slice(1).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));
        } else {
          rows = rows.map((r) => {
            if (Array.isArray(r)) return r.map((c) => String(c ?? ''));
            if (isPlainObject(r)) return headers.map((h) => String(r[h] ?? ''));
            return [];
          });
        }
        const rawRules = isPlainObject(sh.rules) ? sh.rules : (isPlainObject(sh.sourceData) ? sh.sourceData : {});
        sheets.push({
          key: String(sh.key || sh.uid || sh.id || `sheet_${idx}`),
          uid: String(sh.uid || sh.key || sh.id || `sheet_${idx}`),
          name: String(sh.name || sh.title || sh.key || `表格 ${idx + 1}`),
          note: String(sh.note || rawRules.note || ''),
          recallTier: sh.recallTier === 'fixed' ? 'fixed' : 'triggered',
          rules: {
            note: String(rawRules.note || sh.note || ''),
            initNode: String(rawRules.initNode || ''),
            insertNode: String(rawRules.insertNode || ''),
            updateNode: String(rawRules.updateNode || ''),
            deleteNode: String(rawRules.deleteNode || ''),
          },
          readOnly: Boolean(sh.readOnly),
          orderNo: typeof sh.orderNo === 'number' ? sh.orderNo : idx,
          headers,
          rows,
        });
      });
      return sheets.sort((a, b) => a.orderNo - b.orderNo);
    }

    const tablesObj = isPlainObject(raw.tables)
      ? (isPlainObject(raw.tables.tables) ? raw.tables.tables : raw.tables)
      : (isPlainObject(raw.snapshot?.tables) ? raw.snapshot.tables : null);

    if (isPlainObject(tablesObj)) {
      let idx = 0;
      for (const [key, val] of Object.entries(tablesObj)) {
        if (key === 'mate' || !isPlainObject(val)) continue;
        const content = Array.isArray(val.content) ? val.content : [];
        const headers = Array.isArray(content[0]) ? content[0].map((h) => String(h ?? '')) : [];
        const rows = content.slice(1).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));
        const rawRules = isPlainObject(val.rules) ? val.rules : (isPlainObject(val.sourceData) ? val.sourceData : {});
        sheets.push({
          key: String(key),
          uid: String(val.uid || key),
          name: String(val.name || key),
          note: String(rawRules.note || val.note || ''),
          recallTier: val.recallTier === 'fixed' ? 'fixed' : 'triggered',
          rules: {
            note: String(rawRules.note || val.note || ''),
            initNode: String(rawRules.initNode || ''),
            insertNode: String(rawRules.insertNode || ''),
            updateNode: String(rawRules.updateNode || ''),
            deleteNode: String(rawRules.deleteNode || ''),
          },
          orderNo: typeof val.orderNo === 'number' ? val.orderNo : idx,
          headers,
          rows,
        });
        idx += 1;
      }
      return sheets.sort((a, b) => a.orderNo - b.orderNo);
    }

    return sheets;
  }

  const SNAPSHOT_REASON_LABELS = {
    pre_reroll: '重 Roll 前备份',
    initial_migrated: '旧档迁入',
    migrate_legacy: '旧档迁入',
    rp_turn_update: '剧情自动记账',
    turn_update: '剧情自动记账',
    auto_update: '自动记账',
    chronicler_update: '剧情自动记账',
    before_schema_edit: '修改表结构前',
    schema_edit: '修改表结构前',
    before_import: '导入数据前',
    import_archive: '导入数据前',
    before_template: '切换模板前',
    apply_template: '切换模板前',
    before_restore: '恢复快照前',
    restore_snapshot: '恢复快照前',
    before_delete_sheet: '删表前备份',
    delete_sheet: '删表前备份',
    before_create_sheet: '建表前备份',
    create_sheet: '建表前备份',
    before_clear_memory: '清空记忆前',
    before_reset_tables: '重置表格前',
    action_panel_outcome: 'RP 罗盘结算前',
    manual_update: '手动修改前',
    manual_edit: '手动修改前',
    cell_edit: '手动修改前',
    initial: '初始备份',
    init: '初始备份',
  };

  function formatSnapshotReason(raw) {
    const key = String(raw || '').trim();
    if (!key) return '';
    const lower = key.toLowerCase();
    if (SNAPSHOT_REASON_LABELS[lower]) return SNAPSHOT_REASON_LABELS[lower];
    if (/^[a-z0-9_.-]+$/i.test(key)) return '自动备份';
    return key;
  }

  function normalizeFrequencyInterval(rawPrefs) {
    const p = isPlainObject(rawPrefs) ? rawPrefs : {};
    if (typeof p.updateInterval === 'number' && Number.isFinite(p.updateInterval)) {
      const n = Math.floor(p.updateInterval);
      if (n <= 0) return 0;
      return Math.min(99, n);
    }
    const freq = p.updateFrequency ?? p.fillFrequency ?? p.frequency ?? p.autoFillEvery ?? p.mode;
    if (freq === 'manual' || freq === 0 || freq === '0' || p.autoFill === false) return 0;
    if (freq === 'every_turn' || freq === 1 || freq === '1') return 1;
    if (typeof freq === 'string') {
      const m = freq.match(/every_(\d+)/i) || freq.match(/^(\d+)$/);
      if (m) {
        const n = Math.floor(Number(m[1]));
        if (n <= 0) return 0;
        return Math.min(99, n);
      }
    }
    if (typeof freq === 'number' && Number.isFinite(freq)) {
      const n = Math.floor(freq);
      return n <= 0 ? 0 : Math.min(99, n);
    }
    return 2;
  }

  function normalizeState(raw) {
    const r = isPlainObject(raw) ? raw : {};
    const activeSessionObj = isPlainObject(r.activeSession) ? r.activeSession : {};
    const sessionsRaw = Array.isArray(r.sessions) ? r.sessions : [];
    const sessions = sessionsRaw.map((s, idx) => {
      if (typeof s === 'string') {
        return { key: s, label: s, cardId: '', branch: '', hasMemory: false, hasLegacySnapshot: false };
      }
      const cardId = String(s.cardId || s.card_id || '');
      const branch = String(s.branch || s.branchName || '');
      const key = String(s.key || s.id || (cardId && branch ? `${cardId}__${branch}` : `session_${idx}`));
      const label = String(s.label || s.name || (cardId && branch ? `${cardId} · ${branch}` : key));
      return {
        key,
        label,
        cardId,
        branch,
        hasMemory: Boolean(s.hasMemory),
        hasLegacySnapshot: Boolean(s.hasLegacySnapshot),
      };
    }).filter((s) => s.key);

    const activeCardId = String(activeSessionObj.cardId || r.cardId || r.activeCardId || '');
    const activeBranch = String(activeSessionObj.branch || r.branch || r.activeBranch || '');
    const activeSessionKey = String(
      activeSessionObj.key || activeSessionObj.id || r.activeSessionKey || r.sessionKey
      || (activeCardId && activeBranch ? `${activeCardId}__${activeBranch}` : sessions[0]?.key || ''),
    );
    const activeSessionObjMatched = sessions.find((s) => s.key === activeSessionKey) || null;
    const activeSessionLabel = String(
      activeSessionObj.label || activeSessionObj.name || r.sessionName
      || activeSessionObjMatched?.label
      || (activeCardId && activeBranch ? `${activeCardId} · ${activeBranch}` : activeSessionKey || '未选会话'),
    );
    const hasMemory = Boolean(
      activeSessionObj.hasMemory !== undefined ? activeSessionObj.hasMemory : (r.hasMemory ?? activeSessionObjMatched?.hasMemory),
    );
    const hasLegacySnapshot = Boolean(
      activeSessionObj.hasLegacySnapshot !== undefined
        ? activeSessionObj.hasLegacySnapshot
        : (r.hasLegacySnapshot ?? activeSessionObjMatched?.hasLegacySnapshot),
    );
    const revision = Number(activeSessionObj.revision ?? r.revision ?? 0) || 0;

    const sheets = extractSheetsFromRaw(r);
    const templatesRaw = Array.isArray(r.templates) ? r.templates : [];
    const templates = templatesRaw.map((t, idx) => ({
      id: String(t.id || t.file || t.name || `tpl_${idx}`),
      name: String(t.name || t.title || t.id || `模板 ${idx + 1}`),
      desc: String(t.desc || t.description || ''),
      sheetCount: t.sheetCount ?? t.tableCount ?? t.sheetsCount ?? null,
      isActive: Boolean(t.isActive || t.active),
    })).filter((t) => t.id);

    const activeTemplateId = String(
      r.activeTemplateId || r.templateId || r.prefs?.templateId || templates.find((t) => t.isActive)?.id || '',
    );

    const snapshotsRaw = Array.isArray(r.snapshots) ? r.snapshots : [];
    const snapshots = snapshotsRaw.map((sn, idx) => {
      const reasonText = formatSnapshotReason(sn.reason);
      const rawLabel = String(sn.label || sn.templateName || sn.name || '').trim();
      const cleanLabel = rawLabel && !/^[a-z0-9_.-]+$/i.test(rawLabel) ? rawLabel : '';
      const displayLabel = cleanLabel || reasonText || `备份 ${idx + 1}`;
      return {
        id: String(sn.id || sn.file || sn.filename || `snap_${idx}`),
        label: displayLabel,
        reason: reasonText && reasonText !== displayLabel ? reasonText : '',
        createdAt: sn.createdAt || sn.timestamp || sn.updatedAt || sn.updated_at || '',
        sheetCount: sn.sheetCount ?? sn.tableCount ?? null,
        totalRows: sn.totalRows ?? null,
      };
    }).filter((sn) => sn.id);

    const prefs = isPlainObject(r.prefs) ? r.prefs : (isPlainObject(r.settings) ? r.settings : {});
    const updateInterval = normalizeFrequencyInterval(prefs);
    const turnCounter = Number(
      prefs.turnsSinceUpdate ?? r.turnsSinceUpdate ?? r.turnsSinceLastFill ?? r.pendingTurns ?? r.turnCount ?? 0,
    ) || 0;
    const rawLayers = Math.floor(Number(prefs.styleAnchorLayers ?? 1));
    const styleAnchorLayers = Number.isFinite(rawLayers) && rawLayers >= 1 && rawLayers <= 5 ? rawLayers : 1;
    const styleAnchorEnabled = prefs.styleAnchorEnabled !== false;
    const forceRecallNextTurn = Boolean(prefs.forceRecallNextTurn);
    const lifeEngineEnabled = Boolean(prefs.lifeEngineEnabled);
    const rawThreshold = Math.floor(Number(prefs.archiveRowThreshold ?? 50));
    const archiveRowThreshold = Number.isFinite(rawThreshold) ? Math.max(20, Math.min(200, rawThreshold)) : 50;
    const recallMode = ['archivist_only', 'hybrid_plus_archivist', 'hybrid_only'].includes(prefs.recallMode)
      ? prefs.recallMode
      : 'archivist_only';
    const archiveSummary = isPlainObject(r.archiveSummary)
      ? {
          volumeCount: Number(r.archiveSummary.volumeCount || 0),
          archivedRows: Number(r.archiveSummary.archivedRows || 0),
          volumes: Array.isArray(r.archiveSummary.volumes) ? r.archiveSummary.volumes : [],
        }
      : { volumeCount: 0, archivedRows: 0, volumes: [] };
    const rawInspect = isPlainObject(r.turnInspect) ? r.turnInspect : (isPlainObject(state.inspectData) ? state.inspectData : null);
    const turnInspect = rawInspect
      ? {
          latest: isPlainObject(rawInspect.latest) ? rawInspect.latest : null,
          entries: Array.isArray(rawInspect.entries) ? rawInspect.entries : [],
        }
      : { latest: null, entries: [] };

    return {
      sessions,
      activeSessionKey,
      activeSessionLabel,
      activeCardId,
      activeBranch,
      hasMemory,
      hasLegacySnapshot,
      revision,
      templateName: String(r.templateName || ''),
      sheets,
      templates,
      activeTemplateId,
      snapshots,
      prefs: {
        ...prefs,
        styleAnchorEnabled,
        styleAnchorLayers,
        forceRecallNextTurn,
        lifeEngineEnabled,
        archiveRowThreshold,
        recallMode,
      },
      archiveSummary,
      turnInspect,
      updateInterval,
      turnCounter,
      updatedAt: activeSessionObj.updatedAt || r.updatedAt || r.updated_at || r.snapshot?.updated_at || '',
      rawTables: r.tables || r.snapshot?.tables || null,
      canSendChat: state.bridgeCaps?.message !== false,
    };
  }

  function getFrequencyLabel(interval) {
    const n = Number(interval);
    if (!Number.isFinite(n) || n <= 0) return '仅手动';
    if (n === 1) return '每轮';
    return `每 ${Math.floor(n)} 轮`;
  }

  function getCurrentBadge() {
    if (!state.latestState) return '';
    const norm = normalizeState(state.latestState);
    return norm.sheets.length > 0 ? norm.sheets.length : '';
  }

  // ==================== Dock & Bridge Channel ====================

  function registerWithQrDock() {
    const payload = {
      type: 'agy-qr-dock-register',
      id: 'qingyi-db',
      label: '轻忆',
      title: '轻忆数据库',
      order: 36,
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
    const msg = { type: `${CAPSULE_PREFIX}-host-ready`, version: PROTOCOL_VERSION };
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
      if (!state.bridgeWin) {
        reject(new Error('请先在对话中打开一次「轻忆数据库」侧边栏以建立连接'));
        return;
      }
      const requestId = `qingyi_db_${Date.now()}_${++reqSeq}`;
      const timer = setTimeout(() => {
        if (!pendingActions.has(requestId)) return;
        pendingActions.delete(requestId);
        reject(new Error('请求超时，请重试'));
      }, ACTION_TIMEOUT_MS);

      pendingActions.set(requestId, { resolve, reject, timer, action });

      try {
        state.bridgeWin.postMessage({
          type: `${CAPSULE_PREFIX}-action`,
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
        if (!state.themeFromLiveSync && isPlainObject(ack.state.oatCreamPrefs)) {
          applyOatCreamPrefsFallback(ack.state.oatCreamPrefs);
        }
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
            app: 'qingyi-db-capsule',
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

    if (data.type === 'agy-qr-dock-action' && data.id === 'qingyi-db') {
      if (data.action === 'open') openOverlay();
      else if (data.action === 'close') closeOverlay();
      else toggleOverlay();
      return;
    }

    if (data.type === `${CAPSULE_PREFIX}-bridge-hello`) {
      if (ev.source && ev.source !== window) state.bridgeWin = ev.source;
      if (isPlainObject(data.state)) {
        state.latestState = data.state;
        state.lastSyncAt = Date.now();
        if (!state.themeFromLiveSync && isPlainObject(data.state.oatCreamPrefs)) {
          applyOatCreamPrefsFallback(data.state.oatCreamPrefs);
        }
      }
      if (isPlainObject(data.caps)) {
        state.bridgeCaps = { ...state.bridgeCaps, ...data.caps };
      }
      try {
        if (state.bridgeWin) {
          state.bridgeWin.postMessage({
            type: `${CAPSULE_PREFIX}-host-ready`,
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

    if (data.type === `${CAPSULE_PREFIX}-sync`) {
      if (ev.source && ev.source !== window) state.bridgeWin = ev.source;
      if (isPlainObject(data.caps)) {
        state.bridgeCaps = { ...state.bridgeCaps, ...data.caps };
      }
      const nextState = isPlainObject(data.state) ? data.state : null;
      if (nextState) {
        state.latestState = nextState;
        state.lastSyncAt = Date.now();
        if (!state.themeFromLiveSync && isPlainObject(nextState.oatCreamPrefs)) {
          applyOatCreamPrefsFallback(nextState.oatCreamPrefs);
        }
      }
      updateConnectionIndicators();
      registerWithQrDock();
      if (state.open) renderAll();
      return;
    }

    if (data.type === `${CAPSULE_PREFIX}-action-ack`) {
      const reqId = data.requestId;
      const pending = reqId ? pendingActions.get(reqId) : null;
      if (isPlainObject(data.state)) {
        state.latestState = data.state;
        state.lastSyncAt = Date.now();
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
      fabBadgeEl.textContent = badge ? String(badge) : '';
      fabBadgeEl.classList.toggle('is-hidden', !badge);
    }
    if (headerStatusEl) {
      headerStatusEl.textContent = online ? '已连接' : '未连接';
      headerStatusEl.classList.toggle('is-online', online);
    }
    if (headerSubEl) {
      if (online && state.latestState) {
        const norm = normalizeState(state.latestState);
        headerSubEl.textContent = `${norm.activeSessionLabel} · ${norm.sheets.length} 张表`;
      } else {
        headerSubEl.textContent = online ? '加载中...' : '未连接';
      }
    }
    if (disconnectBannerEl) {
      disconnectBannerEl.classList.toggle('is-hidden', online);
    }
    renderLegacyMigrateBanner();
    renderQuickBar();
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
      runAction('get_state', {}, { allowConcurrent: true, silentRender: true });
    } else if (state.activeTab === 'inspect') {
      refreshInspectData(true);
    }
  }

  function closeOverlay() {
    if (!backdropEl) return;
    closeThemePopover();
    state.confirmDeleteKey = '';
    state.confirmDeleteColIdx = -1;
    state.confirmTemplateId = '';
    state.open = false;
    backdropEl.classList.remove('is-open');
    updateFabVisibility();
  }

  function toggleOverlay() {
    if (state.open) closeOverlay();
    else openOverlay();
  }

  // ==================== Theme Sync & Independent Picker ====================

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
    s.setProperty('--danger-soft', t.dangerSoft);
    s.setProperty('--backdrop', t.backdrop);
    s.setProperty('--shadow-float', t.shadowFloat);
    s.setProperty('--toast-bg', t.toastBg);
    s.setProperty('--toast-fg', t.toastFg);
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
    if (!isPlainObject(payload) || payload.enabled === false) {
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
    if (valid === 'auto') requestOatCreamTheme();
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
    if (state.themePref === 'auto') resolveAndApplyActiveTheme();
  }

  function applyOatCreamPrefsFallback(prefs) {
    if (!isPlainObject(prefs) || state.themeFromLiveSync) return;
    state.followedThemePayload = {
      enabled: prefs.enabled !== false,
      themeId: String(prefs.theme || prefs.themeId || 'sage').trim(),
    };
    if (state.themePref === 'auto') resolveAndApplyActiveTheme();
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
      app: 'qingyi-db-capsule',
      origin: window.location.origin,
    };
    try { window.postMessage(req, '*'); } catch { /* ignore */ }
    postToChildFrames(req, document, 0);
  }

  // ==================== Shadow DOM Styles ====================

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
        --danger-soft: rgba(166, 70, 50, 0.12);
        --backdrop: rgba(35, 38, 35, 0.22);
        --shadow-float: 0 10px 30px rgba(45, 56, 44, 0.12);
        --toast-bg: #232623;
        --toast-fg: #FFFFFF;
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

      /* Fallback Floating Pill */
      .qy-fab {
        position: fixed;
        right: 14px;
        bottom: 136px;
        z-index: 2147483645;
        display: inline-flex;
        align-items: center;
        justify-content: center;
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
        transition: transform 0.15s ease, background 0.15s ease;
      }

      .qy-fab:hover {
        background: var(--bg-page);
      }

      .qy-fab:active {
        transform: scale(0.97);
      }

      .qy-fab-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--fg-muted);
        flex-shrink: 0;
        transition: background 0.2s ease;
      }

      .qy-fab-dot.is-online {
        background: var(--accent);
        box-shadow: 0 0 0 2px var(--accent-soft);
      }

      .qy-fab-badge {
        min-width: 15px;
        height: 15px;
        padding: 0 4px;
        border-radius: 999px;
        background: var(--accent-soft);
        color: var(--accent-hover);
        font-size: 10px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
      }

      /* Backdrop & Drawer */
      .qy-backdrop {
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

      .qy-backdrop.is-open {
        display: flex;
      }

      .qy-drawer {
        position: relative;
        width: min(492px, 94vw);
        max-height: 88vh;
        height: min(780px, 88vh);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        background: var(--bg-page);
        border: 1px solid var(--border-strong);
        border-radius: 18px;
        box-shadow: var(--shadow-float);
        animation: sjFadeIn 0.18s ease-out;
      }

      @keyframes sjFadeIn {
        from { opacity: 0; transform: translateY(10px) scale(0.985); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      @keyframes sjSlideUp {
        from { opacity: 0.72; transform: translateY(28px); }
        to { opacity: 1; transform: translateY(0); }
      }

      .qy-handle-wrap {
        display: none;
        justify-content: center;
        padding: 8px 0 2px;
        background: var(--bg-page);
      }

      .qy-handle {
        width: 38px;
        height: 4px;
        border-radius: 999px;
        background: var(--border-strong);
      }

      @media (max-width: 639px) {
        .qy-backdrop {
          align-items: flex-end;
          justify-content: center;
          padding: 0;
        }

        .qy-drawer {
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
          animation: sjSlideUp 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }

        .qy-handle-wrap {
          display: flex;
        }
      }

      /* Header */
      .qy-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px 16px 10px;
        background: var(--bg-page);
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
      }

      .qy-header-left {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }

      .qy-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .qy-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .qy-status-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        line-height: 1.2;
        background: var(--bg-soft);
        color: var(--fg-secondary);
      }

      .qy-status-pill::before {
        content: "";
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--fg-muted);
      }

      .qy-status-pill.is-online {
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      .qy-status-pill.is-online::before {
        background: var(--accent);
      }

      .qy-subtitle {
        font-size: 12px;
        color: var(--fg-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .qy-header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .qy-icon-btn {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-card);
        color: var(--fg-secondary);
        height: 34px;
        min-width: 34px;
        padding: 0 9px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        cursor: pointer;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }

      .qy-icon-btn:hover {
        background: var(--bg-hover);
        color: var(--fg-strong);
        border-color: var(--border-strong);
      }

      .qy-theme-btn {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-card);
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease;
      }

      .qy-theme-btn:hover {
        background: var(--bg-hover);
        border-color: var(--border-strong);
      }

      .qy-theme-dot {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--accent);
        box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 3.5px var(--border-strong);
      }

      .qy-theme-popover {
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

      .qy-theme-item {
        flex: 0 0 auto;
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: var(--fg-primary);
        width: 100%;
        padding: 8px 9px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        line-height: 1;
        gap: 8px;
        cursor: pointer;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        transition: background 0.14s ease, border-color 0.14s ease;
      }

      .qy-theme-item:hover {
        background: var(--bg-hover);
      }

      .qy-theme-item.is-selected {
        background: var(--accent-soft);
        border-color: var(--border-strong);
        color: var(--accent-hover);
      }

      .qy-theme-item-left {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .qy-theme-swatch {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        border: 1.5px solid var(--border-strong);
        flex-shrink: 0;
        position: relative;
      }

      .qy-theme-swatch::after {
        content: "";
        position: absolute;
        inset: 3px;
        border-radius: 50%;
        background: var(--swatch-dot, transparent);
      }

      .qy-theme-active-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--accent);
        flex-shrink: 0;
      }

      /* Navigation Tabs */
      .qy-tabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        padding: 10px 14px;
        background: var(--bg-page);
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
      }

      .qy-tab-btn {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: var(--fg-secondary);
        height: 36px;
        border-radius: 10px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }

      .qy-tab-btn:hover {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .qy-tab-btn.is-active {
        background: var(--bg-card);
        color: var(--accent-hover);
        border-color: var(--border-strong);
        box-shadow: 0 2px 6px rgba(45, 56, 44, 0.06);
      }

      /* Toast */
      .qy-toast {
        position: absolute;
        left: 50%;
        top: 62px;
        transform: translateX(-50%) translateY(-6px);
        z-index: 25;
        max-width: calc(100% - 32px);
        padding: 8px 14px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.2;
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

      .qy-toast.is-visible {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }

      .qy-toast[data-tone="ok"] {
        background: var(--accent);
        color: var(--accent-fg);
      }

      .qy-toast[data-tone="error"] {
        background: var(--danger);
        color: #FFFFFF;
      }

      /* Disconnected Banner */
      .qy-banner {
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

      .qy-banner-text {
        margin: 0;
        font-size: 12.5px;
        line-height: 1.5;
        color: var(--fg-primary);
      }

      /* Scrollable Body */
      .qy-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        -webkit-overflow-scrolling: touch;
      }

      .qy-body > * {
        flex: 0 0 auto;
      }

      .qy-body::-webkit-scrollbar,
      .qy-sheet-tabs::-webkit-scrollbar,
      .qy-scroll-list::-webkit-scrollbar {
        width: 5px;
        height: 5px;
      }

      .qy-body::-webkit-scrollbar-thumb,
      .qy-sheet-tabs::-webkit-scrollbar-thumb,
      .qy-scroll-list::-webkit-scrollbar-thumb {
        background: var(--border-strong);
        border-radius: 999px;
      }

      /* Cards */
      .qy-card {
        flex: 0 0 auto;
        background: var(--bg-card);
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }

      .qy-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .qy-card-title {
        margin: 0;
        font-size: 13.5px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .qy-card-hint {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--fg-secondary);
      }

      /* Buttons */
      .qy-btn {
        appearance: none;
        border: 1px solid var(--border-strong);
        background: var(--bg-card);
        color: var(--fg-primary);
        min-height: 36px;
        padding: 0 13px;
        border-radius: 10px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        gap: 6px;
        white-space: nowrap;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .qy-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .qy-btn:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }

      .qy-btn-primary {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
      }

      .qy-btn-primary:hover:not(:disabled) {
        background: var(--accent-hover);
        border-color: var(--accent-hover);
        color: var(--accent-fg);
      }

      .qy-btn-soft {
        background: var(--bg-soft);
        border-color: var(--border);
        color: var(--fg-primary);
      }

      .qy-btn-soft:hover:not(:disabled) {
        background: var(--bg-hover);
        border-color: var(--border-strong);
      }

      .qy-btn-danger {
        background: var(--danger-soft);
        border-color: transparent;
        color: var(--danger);
      }

      .qy-btn-danger:hover:not(:disabled) {
        background: var(--danger);
        color: #FFFFFF;
      }

      .qy-btn-sm {
        min-height: 30px;
        padding: 0 10px;
        font-size: 12px;
        border-radius: 8px;
      }

      .qy-btn-full {
        width: 100%;
      }

      .qy-btn-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      @media (max-width: 380px) {
        .qy-btn-grid {
          grid-template-columns: 1fr;
        }
      }

      .qy-export-box {
        flex: 0 0 auto;
        padding: 9px 11px;
        border-radius: 10px;
        border: 1px solid var(--border-strong);
        background: var(--bg-soft);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .qy-export-path {
        font-size: 11.5px;
        line-height: 1.4;
        color: var(--fg-primary);
        word-break: break-all;
        flex: 1;
        min-width: 0;
      }

      .qy-custom-freq {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .qy-custom-freq-text {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--fg-secondary);
        white-space: nowrap;
      }

      .qy-num-input {
        width: 76px;
        min-height: 34px;
        padding: 6px 10px;
        text-align: center;
      }

      /* Form Inputs */
      .qy-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .qy-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-secondary);
      }

      .qy-select, .qy-input, .qy-textarea {
        width: 100%;
        padding: 8px 11px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--fg-primary);
        font-family: inherit;
        font-size: 13px;
        outline: none;
        transition: border-color 0.15s ease, background 0.15s ease;
      }

      .qy-select, .qy-input {
        min-height: 38px;
      }

      .qy-textarea {
        min-height: 58px;
        resize: vertical;
        line-height: 1.45;
      }

      .qy-select option {
        background: var(--bg-card);
        color: var(--fg-primary);
      }

      .qy-select:focus, .qy-input:focus, .qy-textarea:focus {
        border-color: var(--accent);
        background: var(--bg-input-focus);
      }

      .qy-input::placeholder, .qy-textarea::placeholder {
        color: var(--fg-muted);
      }

      .qy-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .qy-row > .qy-input,
      .qy-row > .qy-select {
        flex: 1;
        min-width: 0;
      }

      /* Horizontal Sheet Tabs */
      .qy-sheet-tabs {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 4px;
        overscroll-behavior-x: contain;
      }

      .qy-sheet-pill {
        flex: 0 0 auto;
        appearance: none;
        border: 1px solid var(--border);
        background: var(--bg-page);
        color: var(--fg-secondary);
        height: 32px;
        padding: 0 11px;
        border-radius: 999px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        gap: 5px;
        white-space: nowrap;
        cursor: pointer;
        transition: all 0.15s ease;
      }

      .qy-sheet-pill:hover {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .qy-sheet-pill.is-active {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
      }

      .qy-sheet-count {
        font-size: 11px;
        opacity: 0.85;
      }

      /* Rows & Inline Editable Cells */
      .qy-scroll-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 400px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 2px;
      }

      .qy-scroll-list > * {
        flex: 0 0 auto;
      }

      .qy-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .qy-list > * {
        flex: 0 0 auto;
      }

      .qy-row-card {
        flex: 0 0 auto;
        padding: 11px 12px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--bg-page);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .qy-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-bottom: 6px;
        border-bottom: 1px solid var(--border);
      }

      .qy-row-title {
        font-size: 12.5px;
        font-weight: 700;
        color: var(--fg-strong);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .qy-cell-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 7px;
      }

      @media (max-width: 420px) {
        .qy-cell-grid {
          grid-template-columns: 1fr;
        }
      }

      .qy-cell {
        flex: 0 0 auto;
        padding: 7px 9px;
        border-radius: 9px;
        background: var(--bg-card);
        border: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 3px;
        cursor: pointer;
        transition: border-color 0.14s ease, background 0.14s ease;
      }

      .qy-cell:hover {
        border-color: var(--border-strong);
        background: var(--bg-soft);
      }

      .qy-cell.is-editing {
        grid-column: 1 / -1;
        border-color: var(--accent);
        background: var(--bg-card);
        cursor: default;
      }

      .qy-cell-k {
        font-size: 11px;
        font-weight: 600;
        color: var(--fg-secondary);
      }

      .qy-cell-v {
        font-size: 12.5px;
        line-height: 1.45;
        color: var(--fg-primary);
        word-break: break-word;
        white-space: pre-wrap;
      }

      .qy-cell-v.is-empty {
        color: var(--fg-muted);
      }

      .qy-edit-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        margin-top: 6px;
      }

      .qy-add-form {
        flex: 0 0 auto;
        padding: 12px;
        border-radius: 12px;
        border: 1px solid var(--accent);
        background: var(--bg-soft);
        display: flex;
        flex-direction: column;
        gap: 9px;
      }

      /* List Items (Templates / Snapshots) */
      .qy-list-item {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--bg-page);
      }

      .qy-list-item.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .qy-item-main {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1;
      }

      .qy-item-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--fg-strong);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .qy-item-meta {
        font-size: 11.5px;
        color: var(--fg-secondary);
        line-height: 1.4;
      }

      .qy-tag {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1.2;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 600;
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      /* Segmented 5-Level Frequency Bar */
      .qy-segment {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 4px;
        padding: 4px;
        border-radius: 12px;
        background: var(--bg-hover);
      }

      .qy-seg-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--fg-secondary);
        min-height: 34px;
        padding: 0 6px;
        border-radius: 9px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }

      .qy-seg-btn:hover:not(.is-active):not(:disabled) {
        background: var(--bg-hover-strong);
        color: var(--fg-primary);
      }

      .qy-seg-btn.is-active {
        background: var(--bg-card);
        color: var(--accent-hover);
        box-shadow: 0 1px 4px rgba(45, 56, 44, 0.08);
      }

      .qy-seg-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .qy-kv-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 12.5px;
      }

      .qy-kv-k {
        color: var(--fg-secondary);
      }

      .qy-kv-v {
        color: var(--fg-strong);
        font-weight: 600;
      }

      .qy-empty {
        flex: 0 0 auto;
        padding: 18px 12px;
        border-radius: 12px;
        background: var(--bg-soft);
        color: var(--fg-secondary);
        font-size: 12.5px;
        text-align: center;
        line-height: 1.5;
      }

      .qy-migrate-banner {
        margin: 10px 14px 0;
        padding: 10px 13px;
        border-radius: 13px;
        background: var(--accent-soft);
        border: 1px solid var(--border-strong);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-shrink: 0;
      }

      .qy-migrate-text {
        margin: 0;
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.45;
        color: var(--fg-strong);
      }

      .qy-sheet-tier-tag {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 1px 5px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        line-height: 1.2;
        background: var(--accent-soft);
        color: var(--accent-hover);
      }

      .qy-sheet-pill.is-active .qy-sheet-tier-tag {
        background: rgba(255, 255, 255, 0.24);
        color: var(--accent-fg);
      }

      .qy-sheet-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .qy-tier-seg {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 3px;
        border-radius: 10px;
        background: var(--bg-soft);
        border: 1px solid var(--border);
      }

      .qy-tier-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--fg-secondary);
        min-height: 28px;
        padding: 0 9px;
        border-radius: 7px;
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.15s ease;
      }

      .qy-tier-btn.is-active {
        background: var(--bg-card);
        color: var(--accent-hover);
        box-shadow: 0 1px 3px rgba(45, 56, 44, 0.08);
      }

      .qy-tier-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .qy-sheet-actions {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .qy-schema-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px;
        border-radius: 13px;
        background: var(--bg-soft);
        border: 1px solid var(--border-strong);
      }

      .qy-schema-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .qy-schema-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--fg-strong);
      }

      .qy-schema-cols {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .qy-schema-col-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .qy-schema-col-row .qy-input {
        flex: 1;
        min-width: 0;
      }

      .qy-schema-rules {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .qy-textarea-lg {
        min-height: 150px;
        resize: vertical;
        line-height: 1.5;
      }

      .qy-textarea-md {
        min-height: 76px;
        resize: vertical;
        line-height: 1.5;
      }

      .qy-schema-foot {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        padding-top: 6px;
        border-top: 1px solid var(--border);
      }

      .qy-schema-danger-zone {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-top: 8px;
        border-top: 1px dashed var(--border-strong);
      }

      .qy-danger-confirm {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 11px;
        border-radius: 10px;
        background: var(--danger-soft);
        border: 1px solid var(--danger);
      }

      .qy-danger-confirm-text {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.45;
        color: var(--danger);
      }

      .qy-danger-confirm-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
      }

      /* Global Persistent Footer */
      .qy-footer {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px));
        background: var(--bg-card);
        border-top: 1px solid var(--border);
      }

      .qy-footer-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .qy-footer-summary {
        font-size: 12px;
        font-weight: 600;
        color: var(--fg-strong);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .qy-footer-note {
        font-size: 11px;
        color: var(--fg-secondary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .qy-fill-btn {
        flex-shrink: 0;
        min-height: 36px;
        padding: 0 15px;
        border-radius: 11px;
        font-size: 12.5px;
      }

      /* 顶栏快捷操作条 */
      .qy-quickbar {
        flex-shrink: 0;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        padding: 8px 14px 4px;
        background: var(--bg-page);
      }

      .qy-quick-btn {
        appearance: none;
        border: 1px solid var(--border-strong);
        background: var(--bg-card);
        color: var(--fg-primary);
        min-height: 34px;
        padding: 0 10px;
        border-radius: 10px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }

      .qy-quick-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--fg-strong);
      }

      .qy-quick-btn.is-active {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--accent-fg);
      }

      .qy-quick-btn.is-active:hover:not(:disabled) {
        background: var(--accent-hover);
        border-color: var(--accent-hover);
      }

      .qy-quick-btn:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }

      /* 透视页签 */
      .qy-inspect-hero {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 11px;
        background: var(--accent-soft);
        border: 1px solid var(--border);
      }

      .qy-inspect-hero-label {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--fg-primary);
      }

      .qy-inspect-hero-num {
        font-size: 17px;
        font-weight: 700;
        color: var(--fg-strong);
        font-variant-numeric: tabular-nums;
      }

      .qy-inspect-meta {
        font-size: 12px;
        color: var(--fg-secondary);
        line-height: 1.5;
      }

      .qy-inspect-details {
        border: 1px solid var(--border);
        border-radius: 11px;
        background: var(--bg-soft);
        padding: 8px 10px;
      }

      .qy-inspect-details summary {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--fg-strong);
        cursor: pointer;
        user-select: none;
      }

      .qy-inspect-prompt {
        margin-top: 8px;
        padding: 9px 10px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--bg-card);
        font-size: 12px;
        line-height: 1.55;
        color: var(--fg-primary);
        white-space: pre-wrap;
        word-break: break-word;
        max-height: 240px;
        overflow-y: auto;
      }

      /* 设置页偏好开关行 */
      .qy-pref-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 0;
        border-bottom: 1px dashed var(--border);
      }

      .qy-pref-row:last-child {
        border-bottom: none;
        padding-bottom: 2px;
      }

      .qy-pref-info {
        min-width: 0;
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .qy-pref-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--fg-strong);
      }

      .qy-pref-desc {
        font-size: 11.5px;
        color: var(--fg-secondary);
        line-height: 1.4;
      }

      .qy-switch-pill {
        position: relative;
        appearance: none;
        border: none;
        width: 42px;
        height: 24px;
        border-radius: 999px;
        background: var(--bg-hover-strong);
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.16s ease;
      }

      .qy-switch-pill::after {
        content: "";
        position: absolute;
        top: 3px;
        left: 3px;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
        transition: transform 0.16s ease;
      }

      .qy-switch-pill.is-on {
        background: var(--accent);
      }

      .qy-switch-pill.is-on::after {
        transform: translateX(18px);
      }

      .qy-switch-pill:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }

      .qy-inline-confirm {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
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
      fabEl.style.bottom = '136px';
    }
  }

  function setupFabDrag(el) {
    let startX = 0;
    let startY = 0;
    let baseRight = 14;
    let baseBottom = 136;
    let dragging = false;
    let skipClick = false;

    el.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      baseRight = parseFloat(el.style.right) || 14;
      baseBottom = parseFloat(el.style.bottom) || 136;
      dragging = false;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });

    el.addEventListener('pointermove', (e) => {
      if (!startX && !startY) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 10) dragging = true;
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
          bottom: parseFloat(el.style.bottom) || 136,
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
    hostEl.id = 'qingyi-db-capsule-host';
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = buildStyles();
    shadowRoot.appendChild(styleEl);

    fabDotEl = createEl('span', { class: 'qy-fab-dot' });
    fabBadgeEl = createEl('span', { class: 'qy-fab-badge is-hidden' });
    fabEl = createEl('div', {
      class: 'qy-fab is-hidden',
      role: 'button',
      tabindex: '0',
      title: '轻忆数据库',
      'aria-label': '轻忆数据库',
    }, [
      fabDotEl,
      createEl('span', { text: '轻忆' }),
      fabBadgeEl,
    ]);
    applySavedFabPosition();
    setupFabDrag(fabEl);

    fileInputEl = createEl('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'is-hidden',
      onchange: handleJsonFileSelected,
    });

    headerStatusEl = createEl('span', { class: 'qy-status-pill', text: '未连接' });
    headerSubEl = createEl('div', { class: 'qy-subtitle', text: '未连接' });

    themeDotEl = createEl('span', { class: 'qy-theme-dot' });
    themeBtnEl = createEl('button', {
      type: 'button',
      class: 'qy-theme-btn',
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
      class: 'qy-theme-popover is-hidden',
      role: 'menu',
      'aria-label': '皮肤选择',
      onclick: (e) => e.stopPropagation(),
    });

    const headerEl = createEl('div', { class: 'qy-header' }, [
      createEl('div', { class: 'qy-header-left' }, [
        createEl('div', { class: 'qy-title-row' }, [
          createEl('h2', { class: 'qy-title', text: '轻忆数据库' }),
          headerStatusEl,
        ]),
        headerSubEl,
      ]),
      createEl('div', { class: 'qy-header-actions' }, [
        themeBtnEl,
        createEl('button', {
          type: 'button',
          class: 'qy-icon-btn',
          title: '刷新',
          'aria-label': '刷新',
          text: '刷新',
          onclick: () => {
            if (state.themePref === 'auto' && !state.themeFromLiveSync) requestOatCreamTheme();
            if (!state.bridgeWin) {
              pingBridgeFrames();
              showToast('正在检测连接...', 'info');
            } else {
              runAction('get_state', {}, { successToast: '已刷新' });
            }
          },
        }),
        createEl('button', {
          type: 'button',
          class: 'qy-icon-btn',
          title: '关闭',
          'aria-label': '关闭',
          text: '关闭',
          onclick: closeOverlay,
        }),
      ]),
    ]);

    quickBarEl = createEl('div', { class: 'qy-quickbar' });
    tabBarEl = createEl('div', { class: 'qy-tabs', role: 'tablist' });
    toastEl = createEl('div', { class: 'qy-toast', role: 'status', 'aria-live': 'polite' });

    disconnectBannerEl = createEl('div', { class: 'qy-banner' }, [
      createEl('p', {
        class: 'qy-banner-text',
        text: '请先在对话中打开一次「轻忆数据库」侧边栏以建立连接。',
      }),
      createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-soft qy-btn-sm',
        text: '重新检测',
        onclick: () => {
          pingBridgeFrames();
          registerWithQrDock();
          showToast('正在检测连接...', 'info');
        },
      }),
    ]);

    legacyMigrateBannerEl = createEl('div', { class: 'qy-migrate-banner is-hidden' });

    bodyEl = createEl('div', { class: 'qy-body' });
    footerEl = createEl('div', { class: 'qy-footer' });

    drawerEl = createEl('div', {
      class: 'qy-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '轻忆数据库',
      onclick: (e) => {
        e.stopPropagation();
        closeThemePopover();
      },
    }, [
      createEl('div', { class: 'qy-handle-wrap' }, [createEl('div', { class: 'qy-handle' })]),
      headerEl,
      themePopoverEl,
      quickBarEl,
      tabBarEl,
      toastEl,
      disconnectBannerEl,
      legacyMigrateBannerEl,
      bodyEl,
      footerEl,
      fileInputEl,
    ]);

    backdropEl = createEl('div', {
      class: 'qy-backdrop',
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

  // ==================== Clipboard & Download Helpers ====================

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

  function buildManualRecordCommand(norm) {
    const label = norm.activeSessionLabel && norm.activeSessionLabel !== '未选会话'
      ? norm.activeSessionLabel
      : '当前存档';
    const key = norm.activeSessionKey || '';
    return `请派发后台轻量副手 rp-chronicler（Model: "flash"），针对轻忆数据库「${label}」（sessionKey: "${key}"）先运行 node RP_Studio/plugins/qingyi-db/scripts/qingyi-cli.mjs recent-turns --session ${key} --count 3 核对近期原文，再运行 update-pack 与 apply-changes 完成语义增量记账与体检（主写手勿亲自填表）。`;
  }

  function buildArchiveAndSwitchWindowCommand(norm) {
    const label = norm.activeSessionLabel && norm.activeSessionLabel !== '未选会话'
      ? norm.activeSessionLabel
      : '当前存档';
    const key = norm.activeSessionKey || '';
    return `【立即存档 · 准备换新窗】请立刻派发后台轻量副手 rp-chronicler（Model: "flash"），针对「${label}」（sessionKey: "${key}"）运行 recent-turns 抽取近期对话原文，结合 update-pack 与 apply-changes 完成本窗口收尾记账并同步文风锚点；完成后请直接告诉我「存档已结清，可以开新对话继续」。`;
  }

  function renderQuickBar() {
    if (!quickBarEl) return;
    clearNode(quickBarEl);
    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);
    const forced = Boolean(norm.prefs?.forceRecallNextTurn);

    quickBarEl.appendChild(createEl('button', {
      type: 'button',
      class: `qy-quick-btn${forced ? ' is-active' : ''}`,
      text: forced ? '下轮强制召回 · 已开' : '本轮强制召回',
      disabled: !online || Boolean(state.busyAction),
      onclick: () => {
        const nextVal = !forced;
        runAction('set_prefs', {
          sessionKey: norm.activeSessionKey,
          forceRecallNextTurn: nextVal,
        }, {
          successToast: nextVal ? '已预约下轮完整查档一次' : '已取消下轮强制召回',
        });
      },
    }));

    quickBarEl.appendChild(createEl('button', {
      type: 'button',
      class: 'qy-quick-btn',
      text: '立即存档（去新窗）',
      onclick: async () => {
        const cmd = buildArchiveAndSwitchWindowCommand(norm);
        const copied = await copyTextToClipboard(cmd);
        showToast(copied ? '已复制收尾存档指令，粘贴到当前对话发给 AI 即可' : '复制失败，请重试', copied ? 'ok' : 'error');
      },
    }));
  }

  async function refreshInspectData(silentToast) {
    if (!state.bridgeWin || state.inspectLoading) return;
    const norm = normalizeState(state.latestState);
    state.inspectLoading = true;
    if (state.activeTab === 'inspect') renderBody();
    try {
      const ack = await runAction('get_inspect', {
        sessionKey: norm.activeSessionKey,
      }, {
        allowConcurrent: true,
        silentRender: true,
        successToast: silentToast ? '' : '已刷新本轮读取记录',
      });
      if (ack && ack.data) {
        state.inspectData = ack.data;
      }
    } finally {
      state.inspectLoading = false;
      if (state.open && state.activeTab === 'inspect') renderBody();
    }
  }

  function renderLegacyMigrateBanner() {
    if (!legacyMigrateBannerEl) return;
    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);
    const show = online && Boolean(norm.hasLegacySnapshot) && !norm.hasMemory;
    legacyMigrateBannerEl.classList.toggle('is-hidden', !show);
    clearNode(legacyMigrateBannerEl);
    if (!show) return;

    legacyMigrateBannerEl.appendChild(createEl('p', {
      class: 'qy-migrate-text',
      text: '发现旧版存档，一键迁入轻忆数据库',
    }));
    legacyMigrateBannerEl.appendChild(createEl('button', {
      type: 'button',
      class: 'qy-btn qy-btn-primary qy-btn-sm',
      text: state.busyAction === 'migrate_legacy' ? '迁入中...' : '一键迁入',
      disabled: Boolean(state.busyAction),
      onclick: () => {
        runAction('migrate_legacy', {
          sessionKey: norm.activeSessionKey,
        }, {
          successToast: '已迁入轻忆数据库',
        });
      },
    }));
  }

  // ==================== Rendering Core ====================

  function renderThemePopover() {
    if (!themePopoverEl) return;
    clearNode(themePopoverEl);
    for (const item of THEME_CHOICES) {
      const selected = state.themePref === item.id;
      const swatchEl = createEl('span', {
        class: 'qy-theme-swatch',
        style: `background:${item.swatch};--swatch-dot:${item.id === 'auto' ? 'transparent' : item.dot};`,
      });
      themePopoverEl.appendChild(createEl('button', {
        type: 'button',
        role: 'menuitemradio',
        'aria-checked': selected ? 'true' : 'false',
        class: `qy-theme-item${selected ? ' is-selected' : ''}`,
        onclick: (e) => {
          e.stopPropagation();
          selectThemePref(item.id);
        },
      }, [
        createEl('span', { class: 'qy-theme-item-left' }, [
          swatchEl,
          createEl('span', { text: item.label }),
        ]),
        selected ? createEl('span', { class: 'qy-theme-active-dot' }) : null,
      ]));
    }
  }

  function renderTabs() {
    if (!tabBarEl) return;
    clearNode(tabBarEl);
    for (const tab of TABS) {
      tabBarEl.appendChild(createEl('button', {
        type: 'button',
        role: 'tab',
        class: `qy-tab-btn${state.activeTab === tab.id ? ' is-active' : ''}`,
        'aria-selected': state.activeTab === tab.id ? 'true' : 'false',
        text: tab.label,
        onclick: () => {
          if (state.activeTab === tab.id) return;
          state.activeTab = tab.id;
          state.editingCell = null;
          state.addingRow = false;
          state.schemaEditor = null;
          state.confirmDeleteKey = '';
          state.confirmDeleteColIdx = -1;
          state.confirmTemplateId = '';
          saveStored(KEY_ACTIVE_TAB, tab.id);
          renderTabs();
          renderBody(true);
          if (tab.id === 'inspect' && state.bridgeWin) {
            refreshInspectData(true);
          }
        },
      }));
    }
  }

  function renderFooter() {
    if (!footerEl) return;
    clearNode(footerEl);
    const online = Boolean(state.bridgeWin);
    const norm = normalizeState(state.latestState);

    const summaryText = state.latestState
      ? `${norm.activeSessionLabel} · ${getFrequencyLabel(norm.updateInterval)} · 已累计 ${norm.turnCounter} 轮`
      : (online ? '加载中...' : '未连接');

    const infoChildren = [
      createEl('div', { class: 'qy-footer-summary', text: summaryText }),
      createEl('div', { class: 'qy-footer-note', text: '粘贴到目标对话即可记账' }),
    ];

    const recordBtn = createEl('button', {
      type: 'button',
      class: 'qy-btn qy-btn-primary qy-fill-btn',
      text: '复制手动记账指令',
      onclick: async () => {
        const cmd = buildManualRecordCommand(norm);
        const copied = await copyTextToClipboard(cmd);
        showToast(copied ? '已复制手动记账指令，请粘贴到目标对话' : '复制失败，请重试', copied ? 'ok' : 'error');
      },
    });

    footerEl.appendChild(createEl('div', { class: 'qy-footer-info' }, infoChildren));
    footerEl.appendChild(recordBtn);
  }

  function renderAll() {
    updateConnectionIndicators();
    renderTabs();
    renderBody();
    renderFooter();
  }

  function renderBody(resetScroll) {
    if (!bodyEl) return;
    const prevScrollTop = resetScroll ? 0 : bodyEl.scrollTop;
    clearNode(bodyEl);

    const norm = normalizeState(state.latestState);
    if (state.activeTab === 'tables') {
      renderTablesTab(bodyEl, norm);
    } else if (state.activeTab === 'inspect') {
      renderInspectTab(bodyEl, norm);
    } else if (state.activeTab === 'templates') {
      renderTemplatesTab(bodyEl, norm);
    } else if (state.activeTab === 'settings') {
      renderSettingsTab(bodyEl, norm);
    }

    bodyEl.scrollTop = prevScrollTop;
  }

  // ==================== Tab 1: 表格 ====================

  function resetConfirmDeleteCol() {
    state.confirmDeleteColIdx = -1;
  }

  function openCreateSheetEditor() {
    state.addingRow = false;
    state.editingCell = null;
    resetConfirmDeleteCol();
    state.schemaEditor = {
      mode: 'create',
      sheetKey: '',
      name: '',
      recallTier: 'triggered',
      columns: [
        { oldIndex: -1, name: '名称' },
        { oldIndex: -1, name: '详情' },
        { oldIndex: -1, name: '备注' },
      ],
      note: '',
      initNode: '',
      insertNode: '',
      updateNode: '',
      deleteNode: '',
      confirmDelete: false,
    };
    renderBody();
  }

  function openEditSheetEditor(sheet) {
    if (!sheet) return;
    state.addingRow = false;
    state.editingCell = null;
    resetConfirmDeleteCol();
    const cols = [];
    (sheet.headers || []).forEach((h, idx) => {
      if (idx === 0 && h === 'row_id') return;
      cols.push({ oldIndex: idx, name: String(h || '') });
    });
    if (cols.length === 0) cols.push({ oldIndex: -1, name: '内容' });
    state.schemaEditor = {
      mode: 'edit',
      sheetKey: sheet.key,
      name: sheet.name || '',
      recallTier: sheet.recallTier === 'fixed' ? 'fixed' : 'triggered',
      columns: cols,
      note: sheet.rules?.note ?? sheet.note ?? '',
      initNode: sheet.rules?.initNode ?? '',
      insertNode: sheet.rules?.insertNode ?? '',
      updateNode: sheet.rules?.updateNode ?? '',
      deleteNode: sheet.rules?.deleteNode ?? '',
      confirmDelete: false,
    };
    renderBody();
  }

  function renderSchemaEditorPanel(norm, online) {
    const ed = state.schemaEditor;
    if (!ed) return null;
    const isEdit = ed.mode === 'edit';
    const canDelete = isEdit && norm.sheets.length > 1;
    const busy = Boolean(state.busyAction);

    const colsWrap = createEl('div', { class: 'qy-schema-cols' }, ed.columns.map((col, idx) => {
      const confirmingCol = state.confirmDeleteColIdx === idx;
      const colActions = confirmingCol
        ? [
            createEl('button', {
              type: 'button',
              class: 'qy-btn qy-btn-danger qy-btn-sm',
              text: '确认',
              disabled: !online || busy || ed.columns.length <= 1,
              onclick: () => {
                if (!state.schemaEditor || state.schemaEditor.columns.length <= 1) return;
                resetConfirmDeleteCol();
                state.schemaEditor.columns.splice(idx, 1);
                renderBody();
              },
            }),
            createEl('button', {
              type: 'button',
              class: 'qy-btn qy-btn-soft qy-btn-sm',
              text: '取消',
              disabled: busy,
              onclick: () => {
                resetConfirmDeleteCol();
                renderBody();
              },
            }),
          ]
        : [
            createEl('button', {
              type: 'button',
              class: 'qy-btn qy-btn-soft qy-btn-sm',
              text: '删列',
              disabled: !online || busy || ed.columns.length <= 1,
              onclick: () => {
                if (!state.schemaEditor || state.schemaEditor.columns.length <= 1) return;
                state.confirmDeleteColIdx = idx;
                renderBody();
              },
            }),
          ];
      return createEl('div', { class: 'qy-schema-col-row' }, [
        createEl('input', {
          type: 'text',
          class: 'qy-input',
          placeholder: `列名 ${idx + 1}`,
          value: col.name,
          disabled: !online || busy,
          oninput: (e) => {
            if (state.schemaEditor && state.schemaEditor.columns[idx]) {
              state.schemaEditor.columns[idx].name = e.target.value;
            }
          },
        }),
        ...colActions,
      ]);
    }));

    const tierSeg = createEl('div', { class: 'qy-segment', role: 'radiogroup', 'aria-label': '读取方式' }, [
      createEl('button', {
        type: 'button',
        class: `qy-seg-btn${ed.recallTier === 'fixed' ? ' is-active' : ''}`,
        text: '固定必读',
        disabled: !online || busy,
        onclick: () => {
          if (!state.schemaEditor) return;
          state.schemaEditor.recallTier = 'fixed';
          renderBody();
        },
      }),
      createEl('button', {
        type: 'button',
        class: `qy-seg-btn${ed.recallTier !== 'fixed' ? ' is-active' : ''}`,
        text: '按需触发',
        disabled: !online || busy,
        onclick: () => {
          if (!state.schemaEditor) return;
          state.schemaEditor.recallTier = 'triggered';
          renderBody();
        },
      }),
    ]);

    const saveSchema = async () => {
      const cur = state.schemaEditor;
      if (!cur || !online || state.busyAction) return;
      const cleanName = String(cur.name || '').trim();
      if (!cleanName) {
        showToast('请填写表格名称', 'error');
        return;
      }
      const validCols = cur.columns
        .map((c) => ({ oldIndex: c.oldIndex, name: String(c.name || '').trim() }))
        .filter((c) => c.name && c.name !== 'row_id');
      if (validCols.length === 0) {
        showToast('请至少填写 1 个有效列名', 'error');
        return;
      }

      if (cur.mode === 'create') {
        const ack = await runAction('create_sheet', {
          sessionKey: norm.activeSessionKey,
          name: cleanName,
          columns: validCols.map((c) => c.name),
          recallTier: cur.recallTier,
          note: cur.note,
          initNode: cur.initNode,
          insertNode: cur.insertNode,
          updateNode: cur.updateNode,
          deleteNode: cur.deleteNode,
        }, {
          successToast: `已新建表格：${cleanName}`,
        });
        if (ack) {
          if (ack.data?.sheetKey) state.activeSheetKey = String(ack.data.sheetKey);
          resetConfirmDeleteCol();
          state.schemaEditor = null;
          renderBody(true);
        }
      } else {
        const ack = await runAction('update_sheet_schema', {
          sessionKey: norm.activeSessionKey,
          sheetKey: cur.sheetKey,
          name: cleanName,
          recallTier: cur.recallTier,
          columns: validCols.map((c) => (c.oldIndex >= 0 ? { name: c.name, oldIndex: c.oldIndex } : { name: c.name })),
          note: cur.note,
          initNode: cur.initNode,
          insertNode: cur.insertNode,
          updateNode: cur.updateNode,
          deleteNode: cur.deleteNode,
        }, {
          successToast: `已保存表结构：${cleanName}`,
        });
        if (ack) {
          resetConfirmDeleteCol();
          state.schemaEditor = null;
          renderBody();
        }
      }
    };

    const footEl = createEl('div', { class: 'qy-schema-foot' }, [
      createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-soft qy-btn-sm',
        text: '取消',
        disabled: busy,
        onclick: () => {
          resetConfirmDeleteCol();
          state.schemaEditor = null;
          renderBody();
        },
      }),
      createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-primary qy-btn-sm',
        text: busy ? '保存中...' : (isEdit ? '保存修改' : '创建表格'),
        disabled: !online || busy,
        onclick: saveSchema,
      }),
    ]);

    let dangerZoneEl = null;
    if (isEdit) {
      const sheetDisplayName = String(ed.name || '').trim() || '当前表格';
      dangerZoneEl = createEl('div', { class: 'qy-schema-danger-zone' }, [
        ed.confirmDelete
          ? createEl('div', { class: 'qy-danger-confirm' }, [
              createEl('p', {
                class: 'qy-danger-confirm-text',
                text: `确认删除「${sheetDisplayName}」及其全部数据？`,
              }),
              createEl('div', { class: 'qy-danger-confirm-actions' }, [
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-soft qy-btn-sm',
                  text: '取消',
                  disabled: busy,
                  onclick: () => {
                    if (!state.schemaEditor) return;
                    state.schemaEditor.confirmDelete = false;
                    renderBody();
                  },
                }),
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-danger qy-btn-sm',
                  text: busy ? '删除中...' : '确认删除',
                  disabled: !online || !canDelete || busy,
                  onclick: async () => {
                    if (!state.schemaEditor || !canDelete) return;
                    const targetKey = state.schemaEditor.sheetKey;
                    const ack = await runAction('delete_sheet', {
                      sessionKey: norm.activeSessionKey,
                      sheetKey: targetKey,
                    }, {
                      successToast: '已删除该表格',
                    });
                    if (ack) {
                      resetConfirmDeleteCol();
                      state.schemaEditor = null;
                      if (state.activeSheetKey === targetKey) state.activeSheetKey = '';
                      renderBody(true);
                    }
                  },
                }),
              ]),
            ])
          : createEl('button', {
              type: 'button',
              class: 'qy-btn qy-btn-soft qy-btn-sm',
              text: '删除此表',
              disabled: !online || !canDelete || busy,
              title: canDelete ? '删除当前表格' : '至少保留 1 张表',
              onclick: () => {
                if (!state.schemaEditor || !canDelete) return;
                state.schemaEditor.confirmDelete = true;
                renderBody();
              },
            }),
      ]);
    }

    return createEl('div', { class: 'qy-schema-panel' }, [
      createEl('div', { class: 'qy-schema-head' }, [
        createEl('span', { class: 'qy-schema-title', text: isEdit ? '编辑表结构' : '新建表格' }),
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft qy-btn-sm',
          text: '收起',
          onclick: () => {
            resetConfirmDeleteCol();
            state.schemaEditor = null;
            renderBody();
          },
        }),
      ]),
      createEl('div', { class: 'qy-field' }, [
        createEl('label', { class: 'qy-label', text: '表格名称' }),
        createEl('input', {
          type: 'text',
          class: 'qy-input',
          placeholder: '如：线索与伏笔表',
          value: ed.name,
          disabled: !online || busy,
          oninput: (e) => { if (state.schemaEditor) state.schemaEditor.name = e.target.value; },
        }),
      ]),
      createEl('div', { class: 'qy-field' }, [
        createEl('label', { class: 'qy-label', text: '读取方式' }),
        tierSeg,
      ]),
      createEl('div', { class: 'qy-field' }, [
        createEl('div', { class: 'qy-schema-head' }, [
          createEl('label', { class: 'qy-label', text: '列名' }),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-soft qy-btn-sm',
            text: '新增列',
            disabled: !online || busy,
            onclick: () => {
              if (!state.schemaEditor) return;
              resetConfirmDeleteCol();
              state.schemaEditor.columns.push({ oldIndex: -1, name: '' });
              renderBody();
            },
          }),
        ]),
        colsWrap,
      ]),
      createEl('div', { class: 'qy-schema-rules' }, [
        createEl('label', { class: 'qy-label', text: '记录规则（可选）' }),
        createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: '用途说明' }),
          createEl('textarea', {
            class: 'qy-textarea qy-textarea-lg',
            rows: '6',
            placeholder: '说明此表记录什么内容',
            value: ed.note,
            disabled: !online || busy,
            oninput: (e) => { if (state.schemaEditor) state.schemaEditor.note = e.target.value; },
          }),
        ]),
        createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: '初始化规则' }),
          createEl('textarea', {
            class: 'qy-textarea qy-textarea-md',
            rows: '3',
            placeholder: '开局时如何初始化此表',
            value: ed.initNode,
            disabled: !online || busy,
            oninput: (e) => { if (state.schemaEditor) state.schemaEditor.initNode = e.target.value; },
          }),
        ]),
        createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: '新增规则' }),
          createEl('textarea', {
            class: 'qy-textarea qy-textarea-md',
            rows: '3',
            placeholder: '何时新增一行',
            value: ed.insertNode,
            disabled: !online || busy,
            oninput: (e) => { if (state.schemaEditor) state.schemaEditor.insertNode = e.target.value; },
          }),
        ]),
        createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: '更新规则' }),
          createEl('textarea', {
            class: 'qy-textarea qy-textarea-md',
            rows: '3',
            placeholder: '何时更新已有行',
            value: ed.updateNode,
            disabled: !online || busy,
            oninput: (e) => { if (state.schemaEditor) state.schemaEditor.updateNode = e.target.value; },
          }),
        ]),
        createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: '删除规则' }),
          createEl('textarea', {
            class: 'qy-textarea qy-textarea-md',
            rows: '3',
            placeholder: '何时删除记录',
            value: ed.deleteNode,
            disabled: !online || busy,
            oninput: (e) => { if (state.schemaEditor) state.schemaEditor.deleteNode = e.target.value; },
          }),
        ]),
      ]),
      footEl,
      dangerZoneEl,
    ]);
  }

  function renderTablesTab(container, norm) {
    const online = Boolean(state.bridgeWin);
    const sheets = norm.sheets;

    if (sheets.length === 0) {
      const emptyCardChildren = [
        createEl('div', { class: 'qy-card-head' }, [
          createEl('h3', { class: 'qy-card-title', text: '当前表格' }),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-primary qy-btn-sm',
            text: '新建表',
            disabled: !online || Boolean(state.busyAction),
            onclick: openCreateSheetEditor,
          }),
        ]),
      ];
      if (state.schemaEditor) {
        emptyCardChildren.push(renderSchemaEditorPanel(norm, online));
      } else {
        emptyCardChildren.push(createEl('div', {
          class: 'qy-empty',
          text: online ? '暂无表格' : '未连接',
        }));
      }
      container.appendChild(createEl('div', { class: 'qy-card' }, emptyCardChildren));
      return;
    }

    if (!sheets.some((s) => s.key === state.activeSheetKey)) {
      state.activeSheetKey = sheets[0].key;
    }
    const currentSheet = sheets.find((s) => s.key === state.activeSheetKey) || sheets[0];

    // Horizontal sheet tabs with fixed-tier tag
    const sheetTabsEl = createEl('div', { class: 'qy-sheet-tabs', role: 'tablist' });
    for (const sh of sheets) {
      const active = sh.key === currentSheet.key;
      sheetTabsEl.appendChild(createEl('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': active ? 'true' : 'false',
        class: `qy-sheet-pill${active ? ' is-active' : ''}`,
        onclick: () => {
          if (state.activeSheetKey === sh.key) return;
          state.activeSheetKey = sh.key;
          state.editingCell = null;
          state.addingRow = false;
          state.schemaEditor = null;
          state.newRowValues = {};
          state.confirmDeleteKey = '';
          renderBody(true);
        },
      }, [
        createEl('span', { text: sh.name }),
        sh.recallTier === 'fixed' ? createEl('span', { class: 'qy-sheet-tier-tag', text: '固定' }) : null,
        createEl('span', { class: 'qy-sheet-count', text: String(sh.rows.length) }),
      ]));
    }

    const curTier = currentSheet.recallTier === 'fixed' ? 'fixed' : 'triggered';
    const tierSwitchBar = createEl('div', { class: 'qy-sheet-bar' }, [
      createEl('div', { class: 'qy-tier-seg', role: 'radiogroup', 'aria-label': '读取方式' }, [
        createEl('button', {
          type: 'button',
          class: `qy-tier-btn${curTier === 'fixed' ? ' is-active' : ''}`,
          text: '固定必读',
          disabled: !online || Boolean(state.busyAction),
          onclick: () => {
            if (curTier === 'fixed') return;
            runAction('set_sheet_recall_tier', {
              sessionKey: norm.activeSessionKey,
              sheetKey: currentSheet.key,
              recallTier: 'fixed',
            }, {
              successToast: `「${currentSheet.name}」已设为固定必读`,
            });
          },
        }),
        createEl('button', {
          type: 'button',
          class: `qy-tier-btn${curTier !== 'fixed' ? ' is-active' : ''}`,
          text: '按需触发',
          disabled: !online || Boolean(state.busyAction),
          onclick: () => {
            if (curTier !== 'fixed') return;
            runAction('set_sheet_recall_tier', {
              sessionKey: norm.activeSessionKey,
              sheetKey: currentSheet.key,
              recallTier: 'triggered',
            }, {
              successToast: `「${currentSheet.name}」已设为按需触发`,
            });
          },
        }),
      ]),
      createEl('div', { class: 'qy-sheet-actions' }, [
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft qy-btn-sm',
          text: '编辑表结构',
          disabled: !online || Boolean(state.busyAction),
          onclick: () => openEditSheetEditor(currentSheet),
        }),
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft qy-btn-sm',
          text: '新建表',
          disabled: !online || Boolean(state.busyAction),
          onclick: openCreateSheetEditor,
        }),
      ]),
    ]);

    // Toolbar: Search + Add Row
    const rowsListWrap = createEl('div', { class: 'qy-scroll-list' });

    const renderRowsList = () => {
      clearNode(rowsListWrap);
      const q = state.tableSearchQuery.trim().toLowerCase();
      const headers = currentSheet.headers;
      const indexedRows = currentSheet.rows.map((row, rowIndex) => ({ row, rowIndex }));
      const filtered = indexedRows.filter(({ row }) => {
        if (!q) return true;
        return row.some((cell, idx) => !(idx === 0 && headers[0] === 'row_id') && String(cell || '').toLowerCase().includes(q));
      });

      if (filtered.length === 0) {
        rowsListWrap.appendChild(createEl('div', {
          class: 'qy-empty',
          text: currentSheet.rows.length === 0 ? '暂无数据' : '没有匹配内容',
        }));
        return;
      }

      for (const { row, rowIndex } of filtered) {
        const startCol = headers[0] === 'row_id' ? 1 : 0;
        const primaryVal = row[startCol] || `第 ${rowIndex + 1} 行`;
        const delKey = `${currentSheet.key}::${rowIndex}`;
        const confirmingDel = state.confirmDeleteKey === delKey;

        const cellsWrap = createEl('div', { class: 'qy-cell-grid' });
        for (let colIndex = startCol; colIndex < headers.length; colIndex += 1) {
          const colName = headers[colIndex] || `列 ${colIndex + 1}`;
          if (colIndex === 0 && colName === 'row_id') continue;
          const cellVal = row[colIndex] !== undefined ? String(row[colIndex]) : '';
          const isEditing = Boolean(
            state.editingCell
            && state.editingCell.sheetKey === currentSheet.key
            && state.editingCell.rowIndex === rowIndex
            && state.editingCell.colIndex === colIndex,
          );

          if (isEditing) {
            const useTextarea = cellVal.length > 26 || cellVal.includes('\n');
            const editorInput = createEl(useTextarea ? 'textarea' : 'input', {
              class: useTextarea ? 'qy-textarea' : 'qy-input',
              value: state.editingCell.value,
              oninput: (e) => { state.editingCell.value = e.target.value; },
              onkeydown: (e) => {
                if (e.key === 'Escape') {
                  state.editingCell = null;
                  renderRowsList();
                } else if (!useTextarea && e.key === 'Enter') {
                  saveInlineEdit();
                }
              },
            });

            const saveInlineEdit = async () => {
              if (!state.editingCell) return;
              const nextValue = state.editingCell.value;
              const ack = await runAction('update_cell', {
                sessionKey: norm.activeSessionKey,
                sheetKey: currentSheet.key,
                rowIndex: rowIndex + 1,
                colIndex,
                value: nextValue,
              }, {
                successToast: '已保存修改',
              });
              if (ack) {
                state.editingCell = null;
                renderBody();
              }
            };

            cellsWrap.appendChild(createEl('div', { class: 'qy-cell is-editing' }, [
              createEl('span', { class: 'qy-cell-k', text: colName }),
              editorInput,
              createEl('div', { class: 'qy-edit-actions' }, [
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-soft qy-btn-sm',
                  text: '取消',
                  onclick: (e) => {
                    e.stopPropagation();
                    state.editingCell = null;
                    renderRowsList();
                  },
                }),
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-primary qy-btn-sm',
                  text: state.busyAction === 'update_cell' ? '保存中...' : '保存',
                  disabled: !online || Boolean(state.busyAction),
                  onclick: (e) => {
                    e.stopPropagation();
                    saveInlineEdit();
                  },
                }),
              ]),
            ]));
            setTimeout(() => { try { editorInput.focus(); } catch { /* ignore */ } }, 0);
          } else {
            cellsWrap.appendChild(createEl('div', {
              class: 'qy-cell',
              title: '点击编辑',
              onclick: () => {
                if (!online || currentSheet.readOnly || state.busyAction) return;
                state.editingCell = {
                  sheetKey: currentSheet.key,
                  rowIndex,
                  colIndex,
                  value: cellVal,
                };
                renderRowsList();
              },
            }, [
              createEl('span', { class: 'qy-cell-k', text: colName }),
              createEl('span', {
                class: `qy-cell-v${cellVal ? '' : ' is-empty'}`,
                text: cellVal || '空',
              }),
            ]));
          }
        }

        const rowActionEl = confirmingDel
          ? createEl('div', { class: 'qy-sheet-actions' }, [
              createEl('button', {
                type: 'button',
                class: 'qy-btn qy-btn-danger qy-btn-sm',
                text: '确认',
                disabled: !online || currentSheet.readOnly || Boolean(state.busyAction),
                onclick: async () => {
                  state.confirmDeleteKey = '';
                  await runAction('delete_row', {
                    sessionKey: norm.activeSessionKey,
                    sheetKey: currentSheet.key,
                    rowIndex: rowIndex + 1,
                  }, {
                    successToast: '已删除该行',
                  });
                },
              }),
              createEl('button', {
                type: 'button',
                class: 'qy-btn qy-btn-soft qy-btn-sm',
                text: '取消',
                disabled: Boolean(state.busyAction),
                onclick: () => {
                  state.confirmDeleteKey = '';
                  renderRowsList();
                },
              }),
            ])
          : createEl('button', {
              type: 'button',
              class: 'qy-btn qy-btn-soft qy-btn-sm',
              text: '删除',
              disabled: !online || currentSheet.readOnly || Boolean(state.busyAction),
              onclick: () => {
                state.confirmDeleteKey = delKey;
                renderRowsList();
              },
            });

        rowsListWrap.appendChild(createEl('div', { class: 'qy-row-card' }, [
          createEl('div', { class: 'qy-row-head' }, [
            createEl('span', { class: 'qy-row-title', text: `#${rowIndex + 1} ${trimShort(primaryVal, 18)}` }),
            rowActionEl,
          ]),
          cellsWrap,
        ]));
      }
    };

    const searchInput = createEl('input', {
      type: 'search',
      class: 'qy-input',
      placeholder: '搜索表格内容...',
      value: state.tableSearchQuery,
      oninput: (e) => {
        state.tableSearchQuery = e.target.value;
        renderRowsList();
      },
    });

    const addRowToggleBtn = createEl('button', {
      type: 'button',
      class: 'qy-btn qy-btn-primary qy-btn-sm',
      text: currentSheet.readOnly ? '只读表' : (state.addingRow ? '收起表单' : '新增一行'),
      disabled: !online || currentSheet.readOnly || Boolean(state.busyAction),
      onclick: () => {
        state.addingRow = !state.addingRow;
        if (state.addingRow) state.newRowValues = {};
        renderBody();
      },
    });

    const tableCardChildren = [
      sheetTabsEl,
      tierSwitchBar,
      state.schemaEditor ? renderSchemaEditorPanel(norm, online) : null,
      currentSheet.note ? createEl('p', { class: 'qy-card-hint', text: trimShort(currentSheet.note, 90) }) : null,
      createEl('div', { class: 'qy-row' }, [searchInput, addRowToggleBtn]),
    ];

    if (state.addingRow) {
      const startCol = currentSheet.headers[0] === 'row_id' ? 1 : 0;
      const formFields = [];
      for (let colIndex = startCol; colIndex < currentSheet.headers.length; colIndex += 1) {
        const colName = currentSheet.headers[colIndex] || `列 ${colIndex + 1}`;
        if (colIndex === 0 && colName === 'row_id') continue;
        formFields.push(createEl('div', { class: 'qy-field' }, [
          createEl('label', { class: 'qy-label', text: colName }),
          createEl('input', {
            type: 'text',
            class: 'qy-input',
            placeholder: `输入${colName}`,
            value: state.newRowValues[colIndex] || '',
            oninput: (e) => { state.newRowValues[colIndex] = e.target.value; },
          }),
        ]));
      }
      tableCardChildren.push(createEl('div', { class: 'qy-add-form' }, [
        ...formFields,
        createEl('div', { class: 'qy-edit-actions' }, [
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-soft qy-btn-sm',
            text: '取消',
            onclick: () => {
              state.addingRow = false;
              state.newRowValues = {};
              renderBody();
            },
          }),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-primary qy-btn-sm',
            text: state.busyAction === 'add_row' ? '添加中...' : '确认新增',
            disabled: !online || Boolean(state.busyAction),
            onclick: async () => {
              const rowArray = currentSheet.headers.map((h, i) => (
                i === 0 && h === 'row_id' ? String(currentSheet.rows.length + 1) : String(state.newRowValues[i] || '')
              ));
              const rowMap = {};
              currentSheet.headers.forEach((h, i) => {
                if (i === 0 && h === 'row_id') return;
                rowMap[h] = String(state.newRowValues[i] || '');
              });
              const ack = await runAction('add_row', {
                sessionKey: norm.activeSessionKey,
                sheetKey: currentSheet.key,
                values: rowMap,
              }, {
                successToast: '已新增一行',
              });
              if (ack) {
                state.addingRow = false;
                state.newRowValues = {};
                renderBody();
              }
            },
          }),
        ]),
      ]));
    }

    renderRowsList();
    tableCardChildren.push(rowsListWrap);

    container.appendChild(createEl('div', { class: 'qy-card' }, tableCardChildren));
  }

  // ==================== Tab 2: 模板 ====================

  function handleJsonFileSelected(ev) {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (fileInputEl) fileInputEl.value = '';
    const kind = state.pendingImportKind;
    state.pendingImportKind = '';
    if (!file || !kind) return;
    if (!state.bridgeWin) {
      showToast('请先建立连接后再导入', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        showToast('所选文件格式不正确', 'error');
        return;
      }
      const norm = normalizeState(state.latestState);
      const baseName = file.name.replace(/\.json$/i, '');
      if (kind === 'template') {
        runAction('import_template', {
          name: baseName,
          jsonData: text,
          applyNow: false,
          sessionKey: norm.activeSessionKey,
        }, {
          successToast: `已导入模板「${baseName}」`,
        });
      } else {
        runAction('import_archive', {
          sessionKey: norm.activeSessionKey,
          jsonData: text,
        }, {
          successToast: '已导入存档表格',
        });
      }
    };
    reader.onerror = () => showToast('读取文件失败', 'error');
    reader.readAsText(file, 'utf-8');
  }

  // ==================== Tab 2: 透视 ====================

  function formatInspectTime(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return String(ts);
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    } catch {
      return String(ts);
    }
  }

  function renderInspectTab(container, norm) {
    const online = Boolean(state.bridgeWin);
    const latest = norm.turnInspect?.latest || null;

    const refreshBtn = createEl('button', {
      type: 'button',
      class: 'qy-btn qy-btn-soft qy-btn-sm',
      text: state.inspectLoading ? '刷新中...' : '刷新',
      disabled: !online || state.inspectLoading,
      onclick: () => refreshInspectData(false),
    });

    if (!latest) {
      container.appendChild(createEl('div', { class: 'qy-card' }, [
        createEl('div', { class: 'qy-card-head' }, [
          createEl('h3', { class: 'qy-card-title', text: '本轮读取透视' }),
          refreshBtn,
        ]),
        createEl('div', {
          class: 'qy-empty',
          text: online
            ? '当前存档还没有运行记录，在已绑定的对话中发消息后会自动显示'
            : '连接后可查看本轮读取记录',
        }),
      ]));
      return;
    }

    const cs = latest.contextStats;
    const usageLine = cs && typeof cs.inputTokens === 'number'
      ? `上下文用量：${cs.inputTokens.toLocaleString()} 字元 · 缓存命中率 ${cs.cacheHitRate ?? 0}%`
      : '上下文用量：等待对话记录更新';

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '本轮状态' }),
        createEl('div', { class: 'qy-inline-confirm' }, [
          createEl('span', { class: 'qy-tag', text: String(latest.modeLabel || '已记录') }),
          refreshBtn,
        ]),
      ]),
      createEl('div', { class: 'qy-inspect-hero' }, [
        createEl('span', { class: 'qy-inspect-hero-label', text: '当前窗口已累计读入对话' }),
        createEl('span', { class: 'qy-inspect-hero-num', text: `${Number(latest.windowTurns || 0)} 轮` }),
      ]),
      createEl('div', { class: 'qy-inspect-meta', text: usageLine }),
      createEl('div', { class: 'qy-inspect-meta', text: `记录时间：${formatInspectTime(latest.timestamp) || '刚刚'}` }),
    ]));

    // 本轮实际读取的文件
    const readFiles = Array.isArray(latest.readFiles) ? latest.readFiles : [];
    const fileListEl = createEl('div', { class: 'qy-list' });
    if (readFiles.length === 0) {
      fileListEl.appendChild(createEl('div', { class: 'qy-empty', text: '暂无记录' }));
    } else {
      for (const f of readFiles) {
        const range = f.startLine ? `第 ${f.startLine}${f.endLine ? `-${f.endLine}` : ''} 行` : '';
        fileListEl.appendChild(createEl('div', { class: 'qy-list-item' }, [
          createEl('div', { class: 'qy-item-main' }, [
            createEl('div', { class: 'qy-item-title', text: String(f.path || '') }),
            range ? createEl('div', { class: 'qy-item-meta', text: range }) : null,
          ]),
        ]));
      }
    }
    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '本轮实际读取的文件' }),
        createEl('span', { class: 'qy-card-hint', text: `${readFiles.length}` }),
      ]),
      fileListEl,
    ]));

    // 本轮捞出的记忆
    const recalled = Array.isArray(latest.recalledMemory) ? latest.recalledMemory : [];
    const recallListEl = createEl('div', { class: 'qy-list' });
    if (recalled.length === 0) {
      recallListEl.appendChild(createEl('div', { class: 'qy-empty', text: '本轮未触发额外捞取' }));
    } else {
      for (const item of recalled) {
        const ids = Array.isArray(item.rowIds) && item.rowIds.length > 0 ? `行号：${item.rowIds.join('、')}` : '';
        recallListEl.appendChild(createEl('div', { class: 'qy-list-item' }, [
          createEl('div', { class: 'qy-item-main' }, [
            createEl('div', { class: 'qy-item-title', text: String(item.sheetName || '记忆表') }),
            item.preview ? createEl('div', { class: 'qy-item-meta', text: String(item.preview) }) : null,
          ]),
          ids ? createEl('span', { class: 'qy-tag', text: ids }) : null,
        ]));
      }
    }
    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '本轮捞出的记忆' }),
        createEl('span', { class: 'qy-card-hint', text: `${recalled.length}` }),
      ]),
      recallListEl,
    ]));

    // 本轮提示内容
    const promptText = String(latest.injectedPrompt || '').trim();
    const detailsEl = createEl('details', { class: 'qy-inspect-details' }, [
      createEl('summary', { text: '本轮提示内容' }),
      promptText
        ? createEl('div', { class: 'qy-inspect-prompt', text: promptText })
        : createEl('div', { class: 'qy-empty', text: '本轮静默，未重复注入额外提示' }),
    ]);
    container.appendChild(createEl('div', { class: 'qy-card' }, [detailsEl]));
  }

  // ==================== Tab 3: 模板 ====================

  function renderTemplatesTab(container, norm) {
    const online = Boolean(state.bridgeWin);

    // Templates list card
    const tplListEl = createEl('div', { class: 'qy-list' });
    if (norm.templates.length === 0) {
      tplListEl.appendChild(createEl('div', {
        class: 'qy-empty',
        text: online ? '暂无可用模板' : '未连接',
      }));
    } else {
      for (const tpl of norm.templates) {
        const isCurrent = tpl.id === norm.activeTemplateId || tpl.isActive;
        const confirming = state.confirmTemplateId === tpl.id;
        const metaParts = [];
        if (tpl.sheetCount !== null) metaParts.push(`${tpl.sheetCount} 张表`);
        if (tpl.desc) metaParts.push(tpl.desc);

        const rightControl = isCurrent
          ? createEl('span', { class: 'qy-tag', text: '当前模板' })
          : confirming
            ? createEl('div', { class: 'qy-inline-confirm' }, [
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-soft qy-btn-sm',
                  text: '取消',
                  onclick: () => {
                    state.confirmTemplateId = '';
                    renderBody();
                  },
                }),
                createEl('button', {
                  type: 'button',
                  class: 'qy-btn qy-btn-primary qy-btn-sm',
                  text: '确认切换',
                  disabled: !online || Boolean(state.busyAction),
                  onclick: async () => {
                    state.confirmTemplateId = '';
                    await runAction('apply_template', {
                      sessionKey: norm.activeSessionKey,
                      templateId: tpl.id,
                    }, {
                      successToast: `已切换模板「${tpl.name}」`,
                    });
                  },
                }),
              ])
            : createEl('button', {
                type: 'button',
                class: 'qy-btn qy-btn-soft qy-btn-sm',
                text: '切换模板',
                disabled: !online || Boolean(state.busyAction),
                onclick: () => {
                  state.confirmTemplateId = tpl.id;
                  renderBody();
                },
              });

        tplListEl.appendChild(createEl('div', {
          class: `qy-list-item${isCurrent ? ' is-active' : ''}`,
        }, [
          createEl('div', { class: 'qy-item-main' }, [
            createEl('div', { class: 'qy-item-title', text: tpl.name }),
            metaParts.length > 0 ? createEl('div', { class: 'qy-item-meta', text: metaParts.join(' · ') }) : null,
          ]),
          rightControl,
        ]));
      }
    }

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '表格模板' }),
        createEl('span', { class: 'qy-card-hint', text: norm.templateName || `${norm.templates.length} 个` }),
      ]),
      tplListEl,
    ]));

    // 单向导入卡片（仅导入）
    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '导入数据' }),
      ]),
      createEl('div', { class: 'qy-btn-grid' }, [
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft',
          text: '导入表格模板',
          disabled: !online || Boolean(state.busyAction),
          onclick: () => {
            state.pendingImportKind = 'template';
            if (fileInputEl) fileInputEl.click();
          },
        }),
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft',
          text: '导入完整填表数据',
          disabled: !online || Boolean(state.busyAction),
          onclick: () => {
            state.pendingImportKind = 'archive';
            if (fileInputEl) fileInputEl.click();
          },
        }),
      ]),
    ]));

    // Snapshots card
    const snapListEl = createEl('div', { class: 'qy-scroll-list' });
    if (norm.snapshots.length === 0) {
      snapListEl.appendChild(createEl('div', {
        class: 'qy-empty',
        text: online ? '暂无历史快照' : '未连接',
      }));
    } else {
      for (const sn of norm.snapshots) {
        const metaParts = [];
        if (sn.createdAt) metaParts.push(formatDateTime(sn.createdAt));
        if (sn.reason) metaParts.push(sn.reason);
        if (sn.sheetCount !== null) metaParts.push(`${sn.sheetCount} 张表`);
        if (sn.totalRows !== null) metaParts.push(`${sn.totalRows} 行`);

        snapListEl.appendChild(createEl('div', { class: 'qy-list-item' }, [
          createEl('div', { class: 'qy-item-main' }, [
            createEl('div', { class: 'qy-item-title', text: sn.label }),
            metaParts.length > 0 ? createEl('div', { class: 'qy-item-meta', text: metaParts.join(' · ') }) : null,
          ]),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-soft qy-btn-sm',
            text: '恢复',
            disabled: !online || Boolean(state.busyAction),
            onclick: () => {
              runAction('restore_snapshot', {
                sessionKey: norm.activeSessionKey,
                snapshotId: sn.id,
              }, {
                successToast: '已恢复至所选快照',
              });
            },
          }),
        ]));
      }
    }

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '历史快照' }),
        createEl('span', { class: 'qy-card-hint', text: `${norm.snapshots.length} 条` }),
      ]),
      snapListEl,
    ]));
  }

  // ==================== Tab 3: 设置 ====================

  function renderSettingsTab(container, norm) {
    const online = Boolean(state.bridgeWin);

    // Session selector
    const sessionSelect = createEl('select', {
      class: 'qy-select',
      disabled: !online || norm.sessions.length === 0 || Boolean(state.busyAction),
      onchange: (e) => {
        const nextKey = e.target.value;
        state.activeSheetKey = '';
        state.editingCell = null;
        state.addingRow = false;
        state.schemaEditor = null;
        runAction('select_session', {
          sessionKey: nextKey,
        }, {
          successToast: '已切换会话',
        });
      },
    }, norm.sessions.length > 0
      ? norm.sessions.map((s) => {
          const suffix = s.hasMemory ? '' : (s.hasLegacySnapshot ? '（可迁入）' : '（未初始化）');
          return createEl('option', {
            value: s.key,
            text: `${s.label}${suffix}`,
            selected: s.key === norm.activeSessionKey ? 'selected' : null,
          });
        })
      : [createEl('option', { value: '', text: online ? '暂无可选会话' : '未连接' })]);

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '当前会话' }),
      ]),
      createEl('div', { class: 'qy-field' }, [
        createEl('label', { class: 'qy-label', text: '角色卡与分支' }),
        sessionSelect,
      ]),
    ]));

    // Fill frequency 5-level quick bar + custom 1~99 input
    const freqBar = createEl('div', { class: 'qy-segment', role: 'radiogroup', 'aria-label': '记账频率' });
    for (const opt of FREQUENCY_OPTIONS) {
      const active = norm.updateInterval === opt.turns;
      freqBar.appendChild(createEl('button', {
        type: 'button',
        class: `qy-seg-btn${active ? ' is-active' : ''}`,
        text: opt.label,
        disabled: !online || Boolean(state.busyAction),
        onclick: () => {
          if (active) return;
          state.customIntervalInput = opt.turns > 0 ? String(opt.turns) : '';
          runAction('set_prefs', {
            sessionKey: norm.activeSessionKey,
            updateFrequency: opt.turns === 0 ? 'manual' : `every_${opt.turns}`,
            updateInterval: opt.turns,
          }, {
            successToast: `记账频率已设为：${opt.label}`,
          });
        },
      }));
    }

    const customInputVal = state.customIntervalInput !== ''
      ? state.customIntervalInput
      : (norm.updateInterval > 0 ? String(norm.updateInterval) : '');
    const customInput = createEl('input', {
      type: 'number',
      min: '1',
      max: '99',
      step: '1',
      class: 'qy-input qy-num-input',
      placeholder: '1~99',
      value: customInputVal,
      disabled: !online || Boolean(state.busyAction),
      oninput: (e) => { state.customIntervalInput = e.target.value; },
    });

    const applyCustomBtn = createEl('button', {
      type: 'button',
      class: 'qy-btn qy-btn-soft qy-btn-sm',
      text: '应用',
      disabled: !online || Boolean(state.busyAction),
      onclick: () => {
        const rawVal = String(state.customIntervalInput !== '' ? state.customIntervalInput : customInput.value).trim();
        const n = Math.floor(Number(rawVal));
        if (!Number.isFinite(n) || n < 1 || n > 99) {
          showToast('请输入 1 到 99 之间的整数', 'error');
          return;
        }
        state.customIntervalInput = String(n);
        runAction('set_prefs', {
          sessionKey: norm.activeSessionKey,
          updateFrequency: `every_${n}`,
          updateInterval: n,
        }, {
          successToast: `记账频率已设为：${getFrequencyLabel(n)}`,
        });
      },
    });

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '记账频率' }),
        createEl('span', { class: 'qy-tag', text: getFrequencyLabel(norm.updateInterval) }),
      ]),
      freqBar,
      createEl('div', { class: 'qy-custom-freq' }, [
        createEl('span', { class: 'qy-custom-freq-text', text: '每' }),
        customInput,
        createEl('span', { class: 'qy-custom-freq-text', text: '轮' }),
        applyCustomBtn,
      ]),
      createEl('div', { class: 'qy-kv-row' }, [
        createEl('span', { class: 'qy-kv-k', text: '已累计轮数' }),
        createEl('span', { class: 'qy-kv-v', text: `${norm.turnCounter} 轮` }),
      ]),
    ]));

    // 阅读与文风偏好
    const anchorOn = norm.prefs.styleAnchorEnabled !== false;
    const anchorLayers = norm.prefs.styleAnchorLayers || 1;
    const forceOn = Boolean(norm.prefs.forceRecallNextTurn);
    const lifeOn = Boolean(norm.prefs.lifeEngineEnabled);
    const busy = Boolean(state.busyAction);

    const prefCardChildren = [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '阅读与文风' }),
      ]),
      createEl('div', { class: 'qy-pref-row' }, [
        createEl('div', { class: 'qy-pref-info' }, [
          createEl('div', { class: 'qy-pref-title', text: '文风锚定' }),
          createEl('div', { class: 'qy-pref-desc', text: '换新对话时自动带入近期正文保持文风连贯' }),
        ]),
        createEl('button', {
          type: 'button',
          class: `qy-switch-pill${anchorOn ? ' is-on' : ''}`,
          role: 'switch',
          'aria-checked': anchorOn ? 'true' : 'false',
          'aria-label': '文风锚定',
          disabled: !online || busy,
          onclick: () => {
            const nextVal = !anchorOn;
            runAction('set_prefs', {
              sessionKey: norm.activeSessionKey,
              styleAnchorEnabled: nextVal,
            }, {
              successToast: nextVal ? '已开启文风锚定' : '已关闭文风锚定',
            });
          },
        }),
      ]),
    ];

    if (anchorOn) {
      const layerSeg = createEl('div', { class: 'qy-segment', role: 'radiogroup', 'aria-label': '锚定保留层数' });
      for (const n of [1, 2, 3, 4, 5]) {
        layerSeg.appendChild(createEl('button', {
          type: 'button',
          class: `qy-seg-btn${anchorLayers === n ? ' is-active' : ''}`,
          text: `${n} 层`,
          disabled: !online || busy,
          onclick: () => {
            if (anchorLayers === n) return;
            runAction('set_prefs', {
              sessionKey: norm.activeSessionKey,
              styleAnchorLayers: n,
            }, {
              successToast: `已改为保留最近 ${n} 层回复`,
            });
          },
        }));
      }
      prefCardChildren.push(createEl('div', {
        class: 'qy-field',
        style: 'padding:8px 0;border-bottom:1px dashed var(--border);',
      }, [
        createEl('label', { class: 'qy-label', text: '保留最近 AI 回复层数' }),
        layerSeg,
      ]));
    }

    prefCardChildren.push(createEl('div', { class: 'qy-pref-row' }, [
      createEl('div', { class: 'qy-pref-info' }, [
        createEl('div', { class: 'qy-pref-title', text: '下轮强制召回' }),
        createEl('div', { class: 'qy-pref-desc', text: '开启后下一轮强制完整查档一次，触发后自动关闭' }),
      ]),
      createEl('button', {
        type: 'button',
        class: `qy-switch-pill${forceOn ? ' is-on' : ''}`,
        role: 'switch',
        'aria-checked': forceOn ? 'true' : 'false',
        'aria-label': '下轮强制召回',
        disabled: !online || busy,
        onclick: () => {
          const nextVal = !forceOn;
          runAction('set_prefs', {
            sessionKey: norm.activeSessionKey,
            forceRecallNextTurn: nextVal,
          }, {
            successToast: nextVal ? '已预约下轮完整查档一次' : '已取消下轮强制召回',
          });
        },
      }),
    ]));

    prefCardChildren.push(createEl('div', { class: 'qy-pref-row' }, [
      createEl('div', { class: 'qy-pref-info' }, [
        createEl('div', { class: 'qy-pref-title', text: '生活节律演算' }),
        createEl('div', { class: 'qy-pref-desc', text: '结账时按需辅助推演角色日程、穿搭、饮食与状态' }),
      ]),
      createEl('button', {
        type: 'button',
        class: `qy-switch-pill${lifeOn ? ' is-on' : ''}`,
        role: 'switch',
        'aria-checked': lifeOn ? 'true' : 'false',
        'aria-label': '生活节律演算',
        disabled: !online || busy,
        onclick: () => {
          const nextVal = !lifeOn;
          runAction('set_prefs', {
            sessionKey: norm.activeSessionKey,
            lifeEngineEnabled: nextVal,
          }, {
            successToast: nextVal ? '已开启生活节律演算' : '已关闭生活节律演算',
          });
        },
      }),
    ]));

    container.appendChild(createEl('div', { class: 'qy-card' }, prefCardChildren));

    // 查档方式与大表自动分卷归档
    const curRecallMode = norm.prefs.recallMode || 'archivist_only';
    const recallModeSeg = createEl('div', { class: 'qy-segment', role: 'radiogroup', 'aria-label': '历史记忆筛选方式' });
    const recallOpts = [
      { id: 'archivist_only', label: '纯副手精筛' },
      { id: 'hybrid_plus_archivist', label: '本地初筛+副手' },
      { id: 'hybrid_only', label: '纯本地极速' },
    ];
    for (const m of recallOpts) {
      recallModeSeg.appendChild(createEl('button', {
        type: 'button',
        class: `qy-seg-btn${curRecallMode === m.id ? ' is-active' : ''}`,
        text: m.label,
        disabled: !online || busy,
        onclick: () => {
          if (curRecallMode === m.id) return;
          runAction('set_prefs', {
            sessionKey: norm.activeSessionKey,
            recallMode: m.id,
          }, {
            successToast: `筛选方式已切换为：${m.label}`,
          });
        },
      }));
    }

    const archVal = state.archiveThresholdInput !== ''
      ? state.archiveThresholdInput
      : String(norm.prefs.archiveRowThreshold || 50);
    const archInput = createEl('input', {
      type: 'number',
      min: '20',
      max: '200',
      step: '1',
      class: 'qy-input qy-num-input',
      value: archVal,
      disabled: !online || busy,
      oninput: (e) => { state.archiveThresholdInput = e.target.value; },
    });

    const archBadgeText = norm.archiveSummary.volumeCount > 0
      ? `已归档 ${norm.archiveSummary.volumeCount} 卷 · ${norm.archiveSummary.archivedRows} 条`
      : '尚未分卷';

    container.appendChild(createEl('div', { class: 'qy-card' }, [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '查档方式与大表归档' }),
        createEl('span', { class: 'qy-tag', text: archBadgeText }),
      ]),
      createEl('div', { class: 'qy-field', style: 'margin-bottom:10px;' }, [
        createEl('label', { class: 'qy-label', text: '历史记忆筛选方式' }),
        recallModeSeg,
      ]),
      createEl('div', { class: 'qy-custom-freq' }, [
        createEl('span', { class: 'qy-custom-freq-text', text: '单表超' }),
        archInput,
        createEl('span', { class: 'qy-custom-freq-text', text: '行分卷' }),
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft qy-btn-sm',
          text: '应用',
          disabled: !online || busy,
          onclick: () => {
            const raw = String(state.archiveThresholdInput !== '' ? state.archiveThresholdInput : archInput.value).trim();
            const n = Math.floor(Number(raw));
            if (!Number.isFinite(n) || n < 20 || n > 200) {
              showToast('请输入 20 到 200 之间的行数', 'error');
              return;
            }
            state.archiveThresholdInput = '';
            runAction('set_prefs', {
              sessionKey: norm.activeSessionKey,
              archiveRowThreshold: n,
            }, {
              successToast: `分卷阈值已设为 ${n} 行`,
            });
          },
        }),
        createEl('button', {
          type: 'button',
          class: 'qy-btn qy-btn-soft qy-btn-sm',
          text: '立即整理',
          disabled: !online || busy,
          onclick: () => {
            runAction('archive_now', { sessionKey: norm.activeSessionKey }, {
              successToast: '已完成大表归档检查',
            });
          },
        }),
      ]),
    ]));

    // 数据维护（分批重填、清空本档记忆、重置整套表格；全部两步无倒计时确认）
    const batchSize = norm.updateInterval > 0 ? norm.updateInterval : 3;
    const maintChildren = [
      createEl('div', { class: 'qy-card-head' }, [
        createEl('h3', { class: 'qy-card-title', text: '数据维护' }),
        createEl('span', { class: 'qy-tag', text: '操作前自动备份' }),
      ]),
      createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-soft',
        style: 'width:100%;margin-bottom:8px;',
        text: `复制分批重填指令（每批 ${batchSize} 轮）`,
        onclick: async () => {
          const label = norm.activeSessionLabel || '当前存档';
          const key = norm.activeSessionKey || '';
          const cmd = `【分批重填本档表格】请派发后台轻量副手 rp-chronicler（Model: "flash"），针对「${label}」（sessionKey: "${key}"）按每批 ${batchSize} 轮分批补全表格：先运行 node RP_Studio/plugins/qingyi-db/scripts/qingyi-cli.mjs refill-plan --session ${key} --batch-size ${batchSize} --json 获取总批数，再从第 1 批依次运行 refill-batch --session ${key} --batch <k> --batch-size ${batchSize} 读取该批纯对话原文，结合 update-pack 与 apply-changes 逐批增量写入表格（每次只处理 ${batchSize} 轮，不要一次性读取全量），全部批次完成后向我汇报补全结果。`;
          const ok = await copyTextToClipboard(cmd);
          showToast(ok ? '已复制分批重填指令' : '复制受限，请重试', ok ? 'ok' : 'error');
        },
      }),
    ];

    if (state.confirmClearMemory) {
      maintChildren.push(createEl('div', { class: 'qy-item-card', style: 'margin-bottom:8px;' }, [
        createEl('div', {
          class: 'qy-pref-desc',
          style: 'margin-bottom:8px;',
          text: '将先自动备份当前快照，然后清空本档所有数据行（保留表头与填写规则），确认继续？',
        }),
        createEl('div', { style: 'display:flex;gap:8px;' }, [
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-soft qy-btn-sm',
            style: 'flex:1;',
            text: '取消',
            onclick: () => {
              state.confirmClearMemory = false;
              renderBody();
            },
          }),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-danger qy-btn-sm',
            style: 'flex:1;',
            text: '确认清空',
            disabled: !online || busy,
            onclick: () => {
              state.confirmClearMemory = false;
              runAction('clear_memory', { sessionKey: norm.activeSessionKey }, {
                successToast: '已清空本档记忆（原数据已自动备份）',
              });
            },
          }),
        ]),
      ]));
    } else {
      maintChildren.push(createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-soft',
        style: 'width:100%;margin-bottom:8px;',
        text: '清空本档记忆（留表结构）',
        disabled: !online || busy,
        onclick: () => {
          state.confirmClearMemory = true;
          state.confirmResetTables = false;
          renderBody();
        },
      }));
    }

    if (state.confirmResetTables) {
      maintChildren.push(createEl('div', { class: 'qy-item-card' }, [
        createEl('div', {
          class: 'qy-pref-desc',
          style: 'margin-bottom:8px;',
          text: '将先自动备份当前快照，然后按默认恋爱日常模板重新建立空白表格，确认继续？',
        }),
        createEl('div', { style: 'display:flex;gap:8px;' }, [
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-soft qy-btn-sm',
            style: 'flex:1;',
            text: '取消',
            onclick: () => {
              state.confirmResetTables = false;
              renderBody();
            },
          }),
          createEl('button', {
            type: 'button',
            class: 'qy-btn qy-btn-danger qy-btn-sm',
            style: 'flex:1;',
            text: '确认重置',
            disabled: !online || busy,
            onclick: () => {
              state.confirmResetTables = false;
              runAction('reset_tables', {
                sessionKey: norm.activeSessionKey,
                templateId: 'builtin:恋爱日常默认模板',
              }, {
                successToast: '已重置整套表格（原数据已自动备份）',
              });
            },
          }),
        ]),
      ]));
    } else {
      maintChildren.push(createEl('button', {
        type: 'button',
        class: 'qy-btn qy-btn-soft',
        style: 'width:100%;',
        text: '重置整套表格',
        disabled: !online || busy,
        onclick: () => {
          state.confirmResetTables = true;
          state.confirmClearMemory = false;
          renderBody();
        },
      }));
    }

    container.appendChild(createEl('div', { class: 'qy-card' }, maintChildren));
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
    GM_registerMenuCommand('打开 / 关闭轻忆数据库', toggleOverlay);
    GM_registerMenuCommand('刷新轻忆数据库状态', () => {
      registerWithQrDock();
      if (state.bridgeWin) {
        runAction('get_state', {}, { successToast: '已刷新' });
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
