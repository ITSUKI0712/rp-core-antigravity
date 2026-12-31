// ==UserScript==
// @name         Antigravity Heartbeat (反重力心跳保活)
// @namespace    agy-rp-heartbeat-capsule
// @version      1.0.4
// @description  反重力网页端与手机端心跳保活脚本：按对话独立开关，仅在空闲且无草稿时按设定间隔自动发送极简心跳指令以防 5 分钟缓存过期，支持 2/3/4 分钟档位、单次上限保护、立即心跳与 oat-cream 底部胶囊主题联动。
// @author       Agy-RP
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/agy-heartbeat.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/agy-heartbeat.user.js
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.static.usercontent.goog/*
// @match        https://*.antigravity.static.usercontent.goog/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const IS_TOP = window.top === window.self;
  const IS_MCP_APP_FRAME = /\.scf\.usercontent\.goog$/i.test(location.host || '');
  if (IS_MCP_APP_FRAME) return;

  const PAGE_WIN = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
  const HAS_UNSAFE_WIN = typeof unsafeWindow !== 'undefined' && unsafeWindow !== window;

  const STORAGE_KEY = 'agy_hb_userscript_prefs_v1';
  const POS_KEY = 'agy_hb_userscript_pill_pos_v1';
  const HOST_ID = 'agy-hb-shadow-host';
  const DOCK_ITEM_ID = 'heartbeat';
  const FRAME_ID = IS_TOP ? 'top' : `hb_${Math.random().toString(36).slice(2, 7)}`;

  const DEFAULT_PROMPT = '【心跳保活】请仅回复「❤️」，不要推进剧情或调用任何工具。';
  const ALLOWED_INTERVALS = [2, 3, 4];
  const ALLOWED_MAX_COUNTS = [10, 20, 40, 0];

  function defaultPrefs() {
    return {
      intervalMinutes: 3,
      maxCount: 20,
      prompt: DEFAULT_PROMPT,
    };
  }

  function normalizePrefs(raw) {
    const base = defaultPrefs();
    if (!raw || typeof raw !== 'object') return base;
    const intervalMinutes = ALLOWED_INTERVALS.includes(Number(raw.intervalMinutes))
      ? Number(raw.intervalMinutes)
      : base.intervalMinutes;
    const maxCount = ALLOWED_MAX_COUNTS.includes(Number(raw.maxCount))
      ? Number(raw.maxCount)
      : base.maxCount;
    const prompt = typeof raw.prompt === 'string' && raw.prompt.trim()
      ? raw.prompt
      : DEFAULT_PROMPT;
    return { intervalMinutes, maxCount, prompt };
  }

  function gmGetJson(key, fallback) {
    let raw;
    try {
      if (typeof GM_getValue === 'function') raw = GM_getValue(key, undefined);
    } catch {}
    if (raw === undefined || raw === null || raw === '') {
      try { raw = localStorage.getItem(key); } catch {}
    }
    if (raw === undefined || raw === null || raw === '') return fallback;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return fallback; }
    }
    return typeof raw === 'object' ? raw : fallback;
  }

  function gmSetJson(key, value) {
    const serialized = JSON.stringify(value);
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, serialized);
    } catch {}
    try { localStorage.setItem(key, serialized); } catch {}
    return serialized;
  }

  function postToTop(msg) {
    try { window.top.postMessage(msg, '*'); } catch {}
    if (HAS_UNSAFE_WIN && PAGE_WIN.top && PAGE_WIN.top !== window.top) {
      try { PAGE_WIN.top.postMessage(msg, '*'); } catch {}
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  let prefs = normalizePrefs(gmGetJson(STORAGE_KEY, null));

  function savePrefs() {
    prefs = normalizePrefs(prefs);
    gmSetJson(STORAGE_KEY, prefs);
  }

  // =========================================================
  // PART 1: 对话帧探针与安全发送器（子帧与单帧通用）
  // =========================================================
  function getComposerInput() {
    const candidates = [
      ...document.querySelectorAll('[data-testid="agent-input-box"] div[contenteditable="true"][data-lexical-editor="true"]'),
      ...document.querySelectorAll('[data-testid="agent-input-box"] div[contenteditable="true"][role="combobox"]'),
      ...document.querySelectorAll('[data-testid="agent-input-box"] textarea'),
      ...document.querySelectorAll('div[contenteditable="true"][data-lexical-editor="true"]'),
      ...document.querySelectorAll('div[contenteditable="true"][role="combobox"]'),
      ...document.querySelectorAll('textarea'),
    ];
    const visible = candidates.filter((el) => {
      if (el.closest(`#${HOST_ID}`)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 10 && getComputedStyle(el).visibility !== 'hidden';
    });
    const main = visible.find((el) => !el.closest('[data-testid="side-panel-v2"], [data-aux-pane-open]'));
    return main || visible[0] || null;
  }

  function isComposerEmpty(inputEl) {
    if (!inputEl) return true;
    const txt = (inputEl.innerText || inputEl.value || '').replace(/[\u200B\uFEFF\u00A0]/g, '').trim();
    const hasChip = Boolean(inputEl.querySelector?.('[data-lexical-decorator], [data-chip]'));
    return txt.length === 0 && !hasChip;
  }

  function hasActiveInlineEditor(mainInput) {
    const editors = document.querySelectorAll('div[contenteditable="true"], textarea');
    for (const el of editors) {
      if (el === mainInput) continue;
      if (el.closest(`#${HOST_ID}, [data-testid="agent-input-box"], [data-testid="side-panel-v2"], [data-aux-pane-open]`)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 20 && r.height > 10 && getComputedStyle(el).visibility !== 'hidden') {
        return true;
      }
    }
    return false;
  }

  function readLiveAgentState() {
    const probes = [];
    const ib = getComposerInput()?.closest?.('[data-testid="agent-input-box"]');
    if (ib) probes.push(ib);
    const cv = document.querySelector('[data-testid="conversation-view"]');
    if (cv && !probes.includes(cv)) probes.push(cv);

    for (const el of probes) {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      for (let f = key && el[key], depth = 0; f && depth < 90; f = f.return, depth++) {
        for (let d = f.dependencies && f.dependencies.firstContext; d; d = d.next) {
          const v = d.memoizedValue;
          if (!v || typeof v !== 'object') continue;
          const prov = v.cascadeContext?.state?.agentStateProvider || v.agentStateProvider;
          if (prov && typeof prov.getState === 'function') {
            try {
              const st = prov.getState();
              if (st && (st.contextWindowUsage || st.conversationId)) {
                return st;
              }
            } catch {}
          }
        }
      }
    }
    return null;
  }

  function countConversationMessages() {
    const nodes = document.querySelectorAll(
      '[data-testid="user-message-content"], [data-testid="agent-response"], [data-testid="planner-response"]'
    );
    if (nodes.length > 0) return nodes.length;
    const fallback = document.querySelectorAll('[data-testid="conversation-view"] .prose, [data-testid="conversation-view"] .markdown-content');
    return fallback.length;
  }

  function hasPendingToolConfirm() {
    const btns = document.querySelectorAll('button');
    for (const btn of btns) {
      if (btn.closest(`#${HOST_ID}`)) continue;
      const label = ((btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '')).trim();
      if (/^(Accept|Approve|Run|Allow Once|Allow|允许|批准|执行|接受)$/i.test(label)) {
        const r = btn.getBoundingClientRect();
        if (r.width > 12 && r.height > 12 && !btn.disabled) return true;
      }
    }
    return false;
  }

  function readChatSnapshot() {
    const inputEl = getComposerInput();
    if (!inputEl) return null;
    const live = readLiveAgentState();
    const usedTokens = Number(live?.contextWindowUsage?.estimatedTokensUsed || 0);
    const msgCount = countConversationMessages();
    const hasFirstTurn = msgCount > 0 || usedTokens > 0;
    const cid =
      live?.conversationId ||
      (location.pathname && location.pathname.length > 1 ? `path:${location.pathname}` : '') ||
      'default';
    const generating =
      Boolean(document.querySelector('button[data-testid="input-cancel-button"], button[data-testid="cancel-button"]')) ||
      (live ? live.fullyIdle === false : false);
    const hasDraft = !isComposerEmpty(inputEl) || hasActiveInlineEditor(inputEl);
    const pendingConfirm = hasPendingToolConfirm();
    return {
      cid,
      hasFirstTurn,
      generating,
      hasDraft,
      pendingConfirm,
      msgCount,
    };
  }

  // --- Lexical 原生填入与发送（复用已验证逻辑） ---
  function findLexCommand(lex, name) {
    if (!lex || !lex._commands) return null;
    for (const k of lex._commands.keys()) {
      if (k && k.type === name) return k;
    }
    return null;
  }

  async function focusLexical(inputEl) {
    const lex = inputEl?.__lexicalEditor;
    try { inputEl.focus(); } catch {}
    if (lex && typeof lex.focus === 'function') {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        const t = setTimeout(finish, 180);
        try {
          lex.focus(() => { clearTimeout(t); finish(); });
        } catch {
          clearTimeout(t);
          finish();
        }
      });
    }
    await sleep(60);
  }

  async function clearComposer(inputEl) {
    if (!inputEl) return;
    const lex = inputEl.__lexicalEditor;
    if (lex) {
      try {
        const clearSticky = findLexCommand(lex, 'CLEAR_DISMISSED_STICKY_MENTION_COMMAND');
        if (clearSticky) lex.dispatchCommand(clearSticky, undefined);
      } catch {}
      try {
        lex.update(() => {
          const root = lex._pendingEditorState?._nodeMap?.get?.('root') || lex._editorState?._nodeMap?.get?.('root');
          if (root && typeof root.clear === 'function') {
            root.clear();
            if (typeof root.select === 'function') root.select();
          }
        }, { discrete: true });
      } catch {}
      await sleep(50);
      if (!isComposerEmpty(inputEl)) {
        try {
          const selAll = findLexCommand(lex, 'SELECT_ALL_COMMAND');
          const rem = findLexCommand(lex, 'REMOVE_TEXT_COMMAND');
          if (selAll) lex.dispatchCommand(selAll, null);
          if (rem) lex.dispatchCommand(rem, null);
        } catch {}
        await sleep(50);
      }
    } else if (inputEl.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(inputEl, '');
      else inputEl.value = '';
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      try {
        inputEl.focus();
        document.execCommand('selectAll', false);
        document.execCommand('delete', false);
      } catch {}
      await sleep(50);
    }
  }

  async function fillPlainText(inputEl, text) {
    if (!inputEl) return false;
    const want = String(text || '');
    if (inputEl.tagName === 'TEXTAREA') {
      inputEl.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(inputEl, want);
      else inputEl.value = want;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }

    await clearComposer(inputEl);
    await focusLexical(inputEl);

    const lex = inputEl.__lexicalEditor;
    if (lex) {
      const insertCmd = findLexCommand(lex, 'CONTROLLED_TEXT_INSERTION_COMMAND');
      if (insertCmd) {
        try { lex.dispatchCommand(insertCmd, want); } catch {}
        await sleep(90);
        if ((inputEl.innerText || '').trim().length > 0) return true;
      }
    }
    try {
      inputEl.focus();
      document.execCommand('insertText', false, want);
    } catch {}
    await sleep(90);
    if ((inputEl.innerText || '').trim().length > 0) return true;

    try {
      inputEl.focus();
      inputEl.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, data: want, inputType: 'insertText' }));
    } catch {}
    await sleep(90);
    return (inputEl.innerText || '').trim().length > 0;
  }

  function findSendButton() {
    const selectors = [
      'button[data-testid="send-button"]',
      'button[data-testid="input-send-button"]',
      'button[data-tooltip-id*="send"]',
      'button[aria-label="发送"]',
      'button[aria-label="Send"]',
      'button[aria-label*="发送消息"]',
      'button[aria-label*="Send message"]',
    ];
    for (const sel of selectors) {
      const btns = [...document.querySelectorAll(sel)].filter((btn) => {
        if (btn.closest(`#${HOST_ID}`)) return false;
        const r = btn.getBoundingClientRect();
        return r.width > 6 && r.height > 6 && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true';
      });
      const mainBtn = btns.find((b) => !b.closest('[data-testid="side-panel-v2"], [data-aux-pane-open]'));
      if (mainBtn) return mainBtn;
      if (btns[0]) return btns[0];
    }
    return null;
  }

  async function triggerSendInCurrentFrame(text, manual) {
    const content = String(text || '').trim() || DEFAULT_PROMPT;
    const snap = readChatSnapshot();
    if (!snap) return { ok: false, reason: 'no-composer' };
    if (!snap.hasFirstTurn) return { ok: false, reason: 'no-first-turn' };
    if (snap.generating || snap.pendingConfirm) return { ok: false, reason: 'busy' };
    if (snap.hasDraft) return { ok: false, reason: 'has-draft' };

    const inputEl = getComposerInput();
    if (!inputEl) return { ok: false, reason: 'no-composer' };

    const filled = await fillPlainText(inputEl, content);
    if (!filled) return { ok: false, reason: 'fill-failed' };

    for (let i = 0; i < 12; i++) {
      const btn = findSendButton();
      if (btn) {
        btn.click();
        await sleep(160);
        return { ok: true, cid: snap.cid, manual: Boolean(manual) };
      }
      await sleep(80);
    }

    try {
      inputEl.focus();
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      inputEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      await sleep(160);
      if (isComposerEmpty(inputEl)) {
        return { ok: true, cid: snap.cid, manual: Boolean(manual) };
      }
    } catch {}

    return { ok: false, reason: 'send-btn-missing' };
  }

  // 子帧与单帧状态上报
  let lastReportedMsgCount = -1;
  let lastReportedCid = '';
  let lastActivityAtFrame = Date.now();
  let frameSending = false;

  function markFrameActivity() {
    lastActivityAtFrame = Date.now();
    if (!IS_TOP) {
      postToTop({ type: 'agy-hb-activity', frameId: FRAME_ID, ts: lastActivityAtFrame });
    } else {
      handleTopActivity(lastActivityAtFrame);
    }
  }

  function reportFrameSnapshot() {
    const snap = readChatSnapshot();
    if (!snap) return;
    if (snap.cid !== lastReportedCid) {
      lastReportedCid = snap.cid;
      lastReportedMsgCount = snap.msgCount;
    } else if (snap.msgCount !== lastReportedMsgCount) {
      lastReportedMsgCount = snap.msgCount;
      lastActivityAtFrame = Date.now();
    }
    const payload = {
      type: 'agy-hb-state',
      frameId: FRAME_ID,
      ...snap,
      lastActivityTs: lastActivityAtFrame,
    };
    if (IS_TOP) {
      handleTopStateUpdate(payload, null);
    } else {
      postToTop(payload);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.target && e.target.closest && e.target.closest(`#${HOST_ID}`)) return;
    if (getComposerInput()) markFrameActivity();
  }, true);

  document.addEventListener('paste', (e) => {
    if (e.target && e.target.closest && e.target.closest(`#${HOST_ID}`)) return;
    if (getComposerInput()) markFrameActivity();
  }, true);

  document.addEventListener('pointerdown', (e) => {
    if (IS_TOP) return;
    if (e.target && e.target.closest && e.target.closest(`#${HOST_ID}, #agy-cream-qr-dock`)) return;
    postToTop({ type: 'agy-hb-outside-click' });
  }, true);

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn || btn.closest(`#${HOST_ID}`)) return;
    const tid = btn.getAttribute('data-testid') || '';
    if (tid.includes('send') && getComposerInput()) {
      markFrameActivity();
    }
  }, true);

  setInterval(reportFrameSnapshot, 1000);
  setTimeout(reportFrameSnapshot, 400);

  // =========================================================
  // PART 2: 顶层界面与调度中心（Shadow DOM · 自动跟随主题）
  // =========================================================
  let hostEl = null;
  let shadowRoot = null;
  let panelEl = null;
  let pillEl = null;
  let pillHeartEl = null;
  let pillTextEl = null;
  let toastEl = null;
  let toastTimer = null;

  let panelOpen = false;
  let qrDockActive = false;
  let lastActionTs = 0;
  let lastDarkCheck = false;
  const knownChatFrames = new Set();

  let liveState = {
    cid: 'default',
    hasFirstTurn: false,
    generating: false,
    hasDraft: false,
    pendingConfirm: false,
    msgCount: 0,
  };

  // 按对话 ID 独立维护当前页面会话状态（刷新默认关闭）
  const convoMap = new Map();

  function getConvoState(cid) {
    const key = cid || 'default';
    if (!convoMap.has(key)) {
      convoMap.set(key, {
        enabled: false,
        sentCount: 0,
        lastActivityAt: Date.now(),
        sending: false,
        sendingSince: 0,
      });
    }
    return convoMap.get(key);
  }

  function handleTopActivity(ts) {
    if (!IS_TOP) return;
    const conv = getConvoState(liveState.cid);
    const now = Number(ts) || Date.now();
    if (now > conv.lastActivityAt) conv.lastActivityAt = now;
  }

  function handleTopStateUpdate(data, sourceWin) {
    if (!IS_TOP || !data) return;
    if (sourceWin && sourceWin !== window && sourceWin !== PAGE_WIN) {
      knownChatFrames.add(sourceWin);
    }
    const prevCid = liveState.cid;
    const prevGenerating = liveState.generating;
    const prevMsgCount = liveState.msgCount;

    liveState = {
      cid: data.cid || liveState.cid || 'default',
      hasFirstTurn: Boolean(data.hasFirstTurn),
      generating: Boolean(data.generating),
      hasDraft: Boolean(data.hasDraft),
      pendingConfirm: Boolean(data.pendingConfirm),
      msgCount: Number(data.msgCount || 0),
    };

    const conv = getConvoState(liveState.cid);
    const now = Date.now();
    if (liveState.cid !== prevCid) {
      conv.lastActivityAt = now;
      if (panelOpen) renderPanel();
    } else if (liveState.generating || prevGenerating !== liveState.generating || liveState.msgCount !== prevMsgCount) {
      conv.lastActivityAt = now;
    } else if (data.lastActivityTs && data.lastActivityTs > conv.lastActivityAt) {
      conv.lastActivityAt = data.lastActivityTs;
    }

    syncLiveDisplays();
  }

  function computeStatusInfo() {
    const conv = getConvoState(liveState.cid);
    const intervalMs = prefs.intervalMinutes * 60 * 1000;
    const elapsedMs = Math.max(0, Date.now() - conv.lastActivityAt);
    const remainSec = Math.max(0, Math.ceil((intervalMs - elapsedMs) / 1000));
    const isBusy = liveState.generating || liveState.pendingConfirm || conv.sending;
    const hasFirstTurn = liveState.hasFirstTurn;
    const hasDraft = liveState.hasDraft;
    const canFire = hasFirstTurn && !isBusy && !hasDraft;

    let statusText = '未开启';
    let isBeating = false;
    if (conv.enabled) {
      if (!hasFirstTurn) {
        statusText = '待首轮对话';
      } else if (isBusy) {
        statusText = '对话进行中';
      } else if (hasDraft) {
        statusText = '有草稿暂停';
      } else {
        statusText = `保活中 · ${fmtTimer(remainSec)}`;
        isBeating = true;
      }
    }

    const counterText = prefs.maxCount === 0
      ? `已发 ${conv.sentCount} 次`
      : `已发 ${conv.sentCount}/${prefs.maxCount} 次`;
    const showMiniTimer = conv.enabled && hasFirstTurn && !isBusy && !hasDraft;

    return {
      conv,
      remainSec,
      elapsedMs,
      intervalMs,
      isBusy,
      hasFirstTurn,
      hasDraft,
      canFire,
      statusText,
      isBeating,
      counterText,
      showMiniTimer,
    };
  }

  function detectDarkTheme() {
    try {
      const root = document.documentElement;
      const body = document.body;
      const ds = root?.dataset || {};
      if (ds.theme === 'dark' || root?.classList.contains('dark') || body?.classList.contains('dark') || body?.classList.contains('vscode-dark')) {
        return true;
      }
      const creamBg = getComputedStyle(root).getPropertyValue('--cream-bg').trim()
        || getComputedStyle(body).backgroundColor
        || '';
      const hex = creamBg.match(/^#([0-9a-f]{6})$/i);
      if (hex) {
        const n = parseInt(hex[1], 16);
        const r = (n >> 16) & 255;
        const g = (n >> 8) & 255;
        const b = n & 255;
        return 0.299 * r + 0.587 * g + 0.114 * b < 135;
      }
      const rgb = creamBg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (rgb) {
        return 0.299 * Number(rgb[1]) + 0.587 * Number(rgb[2]) + 0.114 * Number(rgb[3]) < 135;
      }
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  }

  function applyThemeClass() {
    if (!hostEl) return;
    const isDark = detectDarkTheme();
    if (isDark !== lastDarkCheck) {
      lastDarkCheck = isDark;
    }
    hostEl.classList.toggle('hb-dark', isDark);
  }

  function sendCommandToChatFrames(cmd) {
    const msg = { type: 'agy-hb-cmd', ...cmd };
    const sent = new Set();
    for (const f of document.querySelectorAll('iframe')) {
      try {
        const cw = f.contentWindow;
        if (cw && !sent.has(cw)) {
          sent.add(cw);
          cw.postMessage(msg, '*');
        }
      } catch {}
    }
    for (const win of Array.from(knownChatFrames)) {
      try {
        if (!win || win.closed) {
          knownChatFrames.delete(win);
          continue;
        }
        if (!sent.has(win)) {
          sent.add(win);
          win.postMessage(msg, '*');
        }
      } catch {}
    }
    if (getComposerInput()) {
      handleSendCommand(msg, null);
    }
  }

  function requestHeartbeatSend(manual) {
    const info = computeStatusInfo();
    const conv = info.conv;
    if (conv.sending) return;
    if (!info.hasFirstTurn) {
      if (manual) showToast('请先进行首轮对话');
      return;
    }
    if (info.isBusy) {
      if (manual) showToast('当前对话正在回复中，请稍候');
      return;
    }
    if (info.hasDraft) {
      if (manual) showToast('输入框有未发送草稿，已跳过以保护草稿');
      return;
    }
    if (!manual && prefs.maxCount > 0 && conv.sentCount >= prefs.maxCount) {
      conv.enabled = false;
      showToast(`心跳保活已达到单次上限（${prefs.maxCount} 次），已自动关闭`);
      renderPanel();
      syncLiveDisplays();
      return;
    }

    const promptText = (prefs.prompt || '').trim() || DEFAULT_PROMPT;
    const reqId = `hb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    conv.sending = true;
    conv.sendingSince = Date.now();
    syncLiveDisplays();

    sendCommandToChatFrames({
      action: 'send',
      reqId,
      cid: liveState.cid,
      text: promptText,
      manual: Boolean(manual),
    });
  }

  function handleSendResult(data) {
    if (!IS_TOP || !data) return;
    const conv = getConvoState(data.cid || liveState.cid);
    conv.sending = false;
    conv.sendingSince = 0;

    if (data.ok) {
      conv.sentCount += 1;
      conv.lastActivityAt = Date.now();
      if (!data.manual && prefs.maxCount > 0 && conv.sentCount >= prefs.maxCount) {
        conv.enabled = false;
        showToast(`心跳保活已发满 ${prefs.maxCount} 次上限，已自动关闭`);
      } else if (data.manual) {
        if (prefs.maxCount > 0 && conv.sentCount >= prefs.maxCount && conv.enabled) {
          conv.enabled = false;
          showToast(`心跳保活已发满 ${prefs.maxCount} 次上限，已自动关闭`);
        } else {
          showToast('已发送一次心跳保活');
        }
      }
    } else if (data.manual) {
      const reasonMap = {
        'has-draft': '输入框有草稿，已取消发送',
        busy: '当前对话正在进行中，请稍候',
        'no-first-turn': '请先进行首轮对话',
        'no-composer': '未找到输入框，请先打开对话',
      };
      showToast(reasonMap[data.reason] || '发送未完成，请稍后重试');
    }

    if (panelOpen) renderPanel();
    syncLiveDisplays();
  }

  function showToast(msg, duration = 2600) {
    if (!toastEl || !msg) return;
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.add('open');
    toastTimer = setTimeout(() => toastEl.classList.remove('open'), duration);
  }

  function registerToQrDock() {
    if (!IS_TOP) return;
    const info = computeStatusInfo();
    const label = info.showMiniTimer
      ? fmtTimer(info.remainSec)
      : info.conv.enabled
      ? '保活中'
      : '保活';
    const title = info.conv.enabled
      ? `心跳保活：${info.statusText}（${info.counterText}）`
      : '心跳保活（防 5 分钟缓存过期）';
    const msg = {
      type: 'agy-qr-dock-register',
      id: DOCK_ITEM_ID,
      label,
      title,
      order: 46,
      online: Boolean(info.conv.enabled),
      badge: 0,
      icon: '',
    };
    try { PAGE_WIN.postMessage(msg, '*'); } catch {}
    if (HAS_UNSAFE_WIN) {
      try { window.postMessage(msg, '*'); } catch {}
    }
  }

  function queryQrDockStatus() {
    if (!IS_TOP) return;
    const msg = { type: 'agy-qr-dock-query' };
    try { PAGE_WIN.postMessage(msg, '*'); } catch {}
    if (HAS_UNSAFE_WIN) {
      try { window.postMessage(msg, '*'); } catch {}
    }
    for (const f of document.querySelectorAll('iframe')) {
      try { f.contentWindow?.postMessage(msg, '*'); } catch {}
    }
  }

  function syncFabVisibility() {
    if (!pillEl) return;
    pillEl.style.display = qrDockActive ? 'none' : 'inline-flex';
  }

  function syncLiveDisplays() {
    if (!IS_TOP) return;
    applyThemeClass();
    const info = computeStatusInfo();

    if (pillEl) {
      pillEl.classList.toggle('active', info.conv.enabled);
      pillEl.title = info.conv.enabled
        ? `心跳保活：${info.statusText}（${info.counterText}）`
        : '心跳保活（防 5 分钟缓存过期）';
    }
    if (pillHeartEl) {
      pillHeartEl.style.display = 'none';
      pillHeartEl.classList.toggle('on', info.conv.enabled);
      pillHeartEl.classList.toggle('beating', info.isBeating);
    }
    if (pillTextEl) {
      pillTextEl.textContent = info.showMiniTimer
        ? fmtTimer(info.remainSec)
        : info.conv.enabled
        ? '保活中'
        : '保活';
    }

    if (panelOpen && shadowRoot) {
      const pillStatus = shadowRoot.getElementById('hbStatusPill');
      if (pillStatus) {
        pillStatus.textContent = info.statusText;
        pillStatus.classList.toggle('active', info.conv.enabled);
      }
      const counter = shadowRoot.getElementById('hbCounter');
      if (counter) counter.textContent = info.counterText;
      const fireBtn = shadowRoot.getElementById('hbFireBtn');
      if (fireBtn) {
        fireBtn.disabled = !info.canFire;
        fireBtn.title = info.hasFirstTurn ? '立刻发送一次保活心跳' : '请先进行首轮对话';
      }
    }

    registerToQrDock();
  }

  function setPanelOpen(next) {
    panelOpen = Boolean(next);
    if (!panelEl) return;
    panelEl.classList.toggle('open', panelOpen);
    if (panelOpen) {
      applyThemeClass();
      renderPanel();
    }
  }

  function getShadowCss() {
    return `
      :host {
        all: initial;
        position: fixed;
        right: 14px;
        bottom: calc(182px + env(safe-area-inset-bottom, 0px));
        z-index: 2147483012;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
        font-size: 12px;
        line-height: 1.4;
        -webkit-tap-highlight-color: transparent;
        --hb-popover: var(--cream-popover, rgba(251, 252, 249, 0.98));
        --hb-surface: var(--cream-pre-bg, color-mix(in srgb, var(--cream-accent, #528974) 9%, transparent));
        --hb-surface-hover: var(--cream-accent-soft, color-mix(in srgb, var(--cream-accent, #528974) 16%, transparent));
        --hb-text: var(--cream-text, #26302c);
        --hb-strong: var(--cream-strong, var(--cream-text, #1b2420));
        --hb-sub: var(--cream-text-sub, #64736c);
        --hb-muted: var(--cream-text-muted, #8a9790);
        --hb-accent: var(--cream-accent, #528974);
        --hb-accent-text: #ffffff;
        --hb-heart: #d95668;
        --hb-heart-soft: rgba(217, 86, 104, 0.14);
        --hb-switch-off: rgba(138, 151, 144, 0.36);
        --hb-shadow: 0 14px 36px rgba(24, 36, 30, 0.16);
      }
      :host(.hb-dark) {
        --hb-popover: var(--cream-popover, rgba(34, 39, 47, 0.98));
        --hb-surface: var(--cream-pre-bg, rgba(255, 255, 255, 0.07));
        --hb-surface-hover: var(--cream-accent-soft, rgba(255, 255, 255, 0.13));
        --hb-text: var(--cream-text, #e6ebf1);
        --hb-strong: var(--cream-strong, var(--cream-text, #f5f7fa));
        --hb-sub: var(--cream-text-sub, #9aa5b4);
        --hb-muted: var(--cream-text-muted, #7b8696);
        --hb-accent: var(--cream-accent, #6ea892);
        --hb-accent-text: #ffffff;
        --hb-heart: #e86c7d;
        --hb-heart-soft: rgba(232, 108, 125, 0.18);
        --hb-switch-off: rgba(148, 163, 184, 0.32);
        --hb-shadow: 0 18px 44px rgba(0, 0, 0, 0.42);
      }
      * {
        box-sizing: border-box;
        border: none;
        outline: none;
        font-family: inherit;
      }
      .hb-pill {
        display: none;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 24px;
        padding: 0 10px;
        border-radius: 999px;
        cursor: pointer;
        touch-action: none;
        background: var(--hb-popover);
        color: var(--hb-text);
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-size: 11px;
        font-weight: 500;
        line-height: 1;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        user-select: none;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .hb-pill.active {
        background: var(--hb-heart-soft);
        color: var(--hb-heart);
        font-weight: 600;
      }
      .hb-heart-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--hb-muted);
        flex-shrink: 0;
      }
      .hb-heart-dot.on {
        background: var(--hb-heart);
      }
      .hb-heart-dot.beating {
        animation: hbBeat 1.8s ease-in-out infinite;
      }
      @keyframes hbBeat {
        0%, 100% { transform: scale(1); }
        18% { transform: scale(1.18); }
        36% { transform: scale(1); }
      }
      .hb-panel {
        position: fixed;
        right: 12px;
        bottom: calc(146px + env(safe-area-inset-bottom, 0px));
        width: min(336px, calc(100vw - 24px));
        max-height: min(74dvh, 520px);
        display: none;
        flex-direction: column;
        gap: 12px;
        padding: 15px;
        border-radius: 18px;
        background: var(--hb-popover);
        color: var(--hb-text);
        box-shadow: var(--hb-shadow);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        user-select: none;
      }
      .hb-panel.open {
        display: flex;
      }
      .hb-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .hb-title-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .hb-title-heart {
        font-size: 14px;
        line-height: 1;
      }
      .hb-title {
        font-size: 14.5px;
        font-weight: 650;
        color: var(--hb-strong);
        white-space: nowrap;
      }
      .hb-head-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .hb-close-btn {
        padding: 4px 9px;
        border-radius: 9px;
        background: var(--hb-surface);
        color: var(--hb-sub);
        font-size: 11.5px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }
      .hb-close-btn:hover {
        background: var(--hb-surface-hover);
        color: var(--hb-strong);
      }
      .hb-status-pill {
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 11.5px;
        font-weight: 550;
        background: var(--hb-surface);
        color: var(--hb-sub);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .hb-status-pill.active {
        background: var(--hb-heart-soft);
        color: var(--hb-heart);
        font-weight: 600;
      }
      .hb-toggle-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 11px 13px;
        border-radius: 13px;
        background: var(--hb-surface);
        cursor: pointer;
      }
      .hb-toggle-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .hb-toggle-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--hb-strong);
      }
      .hb-toggle-sub {
        font-size: 11px;
        color: var(--hb-sub);
        line-height: 1.4;
      }
      .hb-switch {
        position: relative;
        width: 42px;
        height: 24px;
        border-radius: 999px;
        background: var(--hb-switch-off);
        padding: 2px;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.18s ease;
      }
      .hb-switch.on {
        background: var(--hb-accent);
      }
      .hb-switch-thumb {
        display: block;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.22);
        transform: translateX(0);
        transition: transform 0.18s ease;
      }
      .hb-switch.on .hb-switch-thumb {
        transform: translateX(18px);
      }
      .hb-section {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .hb-label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .hb-label {
        font-size: 12px;
        font-weight: 550;
        color: var(--hb-sub);
      }
      .hb-reset-btn {
        background: transparent;
        color: var(--hb-muted);
        font-size: 11.5px;
        padding: 2px 6px;
        border-radius: 6px;
        cursor: pointer;
      }
      .hb-reset-btn:hover {
        background: var(--hb-surface);
        color: var(--hb-strong);
      }
      .hb-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
      }
      .hb-chip {
        height: 30px;
        padding: 0 12px;
        border-radius: 10px;
        background: var(--hb-surface);
        color: var(--hb-text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .hb-chip:hover {
        background: var(--hb-surface-hover);
      }
      .hb-chip.active {
        background: var(--hb-accent);
        color: var(--hb-accent-text);
        font-weight: 600;
      }
      .hb-prompt-input {
        width: 100%;
        min-height: 54px;
        padding: 8px 11px;
        border-radius: 11px;
        background: var(--hb-surface);
        color: var(--hb-strong);
        font-size: 12px;
        line-height: 1.5;
        resize: none;
        display: block;
      }
      .hb-prompt-input::placeholder {
        color: var(--hb-muted);
      }
      .hb-prompt-input:focus {
        background: var(--hb-surface-hover);
      }
      .hb-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 2px;
      }
      .hb-counter {
        font-size: 12px;
        color: var(--hb-sub);
        font-variant-numeric: tabular-nums;
      }
      .hb-fire-btn {
        height: 34px;
        padding: 0 16px;
        border-radius: 11px;
        background: var(--hb-accent);
        color: var(--hb-accent-text);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition: opacity 0.14s ease;
      }
      .hb-fire-btn:hover:not(:disabled) {
        opacity: 0.9;
      }
      .hb-fire-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .hb-toast {
        position: fixed;
        left: 50%;
        top: 18px;
        transform: translateX(-50%) translateY(-10px);
        opacity: 0;
        pointer-events: none;
        padding: 7px 14px;
        border-radius: 999px;
        background: var(--hb-strong);
        color: var(--hb-popover);
        font-size: 12px;
        font-weight: 550;
        white-space: nowrap;
        max-width: calc(100vw - 32px);
        overflow: hidden;
        text-overflow: ellipsis;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
        transition: opacity 0.18s ease, transform 0.18s ease;
        z-index: 2147483020;
      }
      .hb-toast.open {
        opacity: 0.96;
        transform: translateX(-50%) translateY(0);
      }
    `;
  }

  function makeEl(tag, cls, text, attrs) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'disabled') el.disabled = true;
        else if (k === 'value') el.value = String(v);
        else el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  function renderPanel() {
    if (!panelEl) return;
    const info = computeStatusInfo();
    const conv = info.conv;

    while (panelEl.firstChild) panelEl.removeChild(panelEl.firstChild);

    // 1. 顶栏（标题 + 状态胶囊 + 收起按钮）
    const head = makeEl('div', 'hb-head');
    const titleRow = makeEl('div', 'hb-title-row');
    titleRow.append(
      makeEl('span', 'hb-title-heart', '❤️'),
      makeEl('span', 'hb-title', '心跳保活')
    );
    const headRight = makeEl('div', 'hb-head-right');
    const statusPill = makeEl(
      'span',
      `hb-status-pill${conv.enabled ? ' active' : ''}`,
      info.statusText,
      { id: 'hbStatusPill' }
    );
    const closeBtn = makeEl('button', 'hb-close-btn', '收起', { type: 'button' });
    closeBtn.addEventListener('click', () => setPanelOpen(false));
    headRight.append(statusPill, closeBtn);
    head.append(titleRow, headRight);

    // 2. 自动保活开关卡片
    const toggleEnable = () => {
      conv.enabled = !conv.enabled;
      if (conv.enabled) {
        conv.lastActivityAt = Date.now();
        if (prefs.maxCount > 0 && conv.sentCount >= prefs.maxCount) {
          conv.sentCount = 0;
        }
      }
      renderPanel();
      syncLiveDisplays();
    };

    const toggleCard = makeEl('div', 'hb-toggle-card');
    const toggleText = makeEl('div', 'hb-toggle-text');
    toggleText.append(
      makeEl('div', 'hb-toggle-title', '当前对话自动保活'),
      makeEl('div', 'hb-toggle-sub', '仅在空闲且无草稿时触发，防 5 分钟缓存过期')
    );
    const switchBtn = makeEl('button', `hb-switch${conv.enabled ? ' on' : ''}`, null, {
      type: 'button',
      role: 'switch',
      'aria-checked': String(conv.enabled),
    });
    switchBtn.append(makeEl('span', 'hb-switch-thumb'));
    toggleCard.addEventListener('click', toggleEnable);
    switchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleEnable();
    });
    toggleCard.append(toggleText, switchBtn);

    // 3. 心跳间隔档位
    const secInt = makeEl('div', 'hb-section');
    secInt.append(makeEl('div', 'hb-label', '心跳间隔'));
    const intRow = makeEl('div', 'hb-chip-row');
    [
      [2, '2 分钟'],
      [3, '3 分钟 (推荐)'],
      [4, '4 分钟'],
    ].forEach(([val, label]) => {
      const btn = makeEl('button', `hb-chip${prefs.intervalMinutes === val ? ' active' : ''}`, label, { type: 'button' });
      btn.addEventListener('click', () => {
        prefs.intervalMinutes = val;
        savePrefs();
        renderPanel();
        syncLiveDisplays();
      });
      intRow.append(btn);
    });
    secInt.append(intRow);

    // 4. 单次上限档位
    const secMax = makeEl('div', 'hb-section');
    secMax.append(makeEl('div', 'hb-label', '单次上限（防忘记关闭）'));
    const maxRow = makeEl('div', 'hb-chip-row');
    [
      [10, '10 次'],
      [20, '20 次 (~1h)'],
      [40, '40 次 (~2h)'],
      [0, '不限'],
    ].forEach(([val, label]) => {
      const btn = makeEl('button', `hb-chip${prefs.maxCount === val ? ' active' : ''}`, label, { type: 'button' });
      btn.addEventListener('click', () => {
        prefs.maxCount = val;
        savePrefs();
        renderPanel();
        syncLiveDisplays();
      });
      maxRow.append(btn);
    });
    secMax.append(maxRow);

    // 5. 心跳指令输入区
    const secPrompt = makeEl('div', 'hb-section');
    const promptHead = makeEl('div', 'hb-label-row');
    promptHead.append(makeEl('span', 'hb-label', '心跳指令'));
    const resetBtn = makeEl('button', 'hb-reset-btn', '恢复默认', { type: 'button' });
    resetBtn.addEventListener('click', () => {
      prefs.prompt = DEFAULT_PROMPT;
      savePrefs();
      renderPanel();
      showToast('已恢复默认心跳指令');
    });
    promptHead.append(resetBtn);

    const promptInput = makeEl('textarea', 'hb-prompt-input', null, {
      rows: '2',
      placeholder: DEFAULT_PROMPT,
    });
    promptInput.value = prefs.prompt;
    promptInput.addEventListener('input', (e) => {
      prefs.prompt = e.target.value;
      savePrefs();
    });
    secPrompt.append(promptHead, promptInput);

    // 6. 底部计数与立即心跳
    const footer = makeEl('div', 'hb-footer');
    const counter = makeEl('span', 'hb-counter', info.counterText, { id: 'hbCounter' });
    const fireBtn = makeEl('button', 'hb-fire-btn', '立即心跳', {
      id: 'hbFireBtn',
      type: 'button',
      disabled: !info.canFire,
      title: info.hasFirstTurn ? '立刻发送一次保活心跳' : '请先进行首轮对话',
    });
    fireBtn.addEventListener('click', () => {
      requestHeartbeatSend(true);
    });
    footer.append(counter, fireBtn);

    panelEl.append(head, toggleCard, secInt, secMax, secPrompt, footer);
  }

  function makePillDraggable(host, pill) {
    const saved = gmGetJson(POS_KEY, null);
    if (saved && typeof saved.right === 'number' && typeof saved.bottom === 'number') {
      host.style.right = `${Math.max(8, Math.min(window.innerWidth - 60, saved.right))}px`;
      host.style.bottom = `${Math.max(60, Math.min(window.innerHeight - 60, saved.bottom))}px`;
    }

    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let startRight = 14;
    let startBottom = 182;

    pill.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = host.getBoundingClientRect();
      startRight = Math.max(8, window.innerWidth - rect.right);
      startBottom = Math.max(60, window.innerHeight - rect.bottom);
      try { pill.setPointerCapture(e.pointerId); } catch {}
    });

    pill.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      if (!moved) return;
      const nextRight = Math.max(8, Math.min(window.innerWidth - 60, startRight - dx));
      const nextBottom = Math.max(60, Math.min(window.innerHeight - 60, startBottom - dy));
      host.style.right = `${Math.round(nextRight)}px`;
      host.style.bottom = `${Math.round(nextBottom)}px`;
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      if (moved) {
        const rect = host.getBoundingClientRect();
        gmSetJson(POS_KEY, {
          right: Math.round(window.innerWidth - rect.right),
          bottom: Math.round(window.innerHeight - rect.bottom),
        });
      } else {
        setPanelOpen(!panelOpen);
      }
    };

    pill.addEventListener('pointerup', endDrag);
    pill.addEventListener('pointercancel', endDrag);
  }

  function mountUI() {
    if (!IS_TOP) return;
    document.getElementById(HOST_ID)?.remove();

    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.setAttribute('data-ag-rewrite-ignore', '1');
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = getShadowCss();
    shadowRoot.appendChild(style);

    panelEl = document.createElement('div');
    panelEl.className = 'hb-panel';

    pillEl = document.createElement('button');
    pillEl.type = 'button';
    pillEl.className = 'hb-pill';
    pillHeartEl = document.createElement('span');
    pillHeartEl.className = 'hb-heart-dot';
    pillHeartEl.style.display = 'none';
    pillTextEl = document.createElement('span');
    pillTextEl.textContent = '保活';
    pillEl.append(pillHeartEl, pillTextEl);

    toastEl = document.createElement('div');
    toastEl.className = 'hb-toast';

    shadowRoot.append(panelEl, pillEl, toastEl);
    document.body.appendChild(hostEl);

    makePillDraggable(hostEl, pillEl);
    applyThemeClass();
    syncLiveDisplays();
  }

  // 主调度循环（基于真实时间戳 Date.now()，兼容后台节流）
  function startScheduler() {
    if (!IS_TOP) return;
    setInterval(() => {
      const info = computeStatusInfo();
      const conv = info.conv;

      // 防止跨帧超时卡死 sending 锁
      if (conv.sending && Date.now() - conv.sendingSince > 15000) {
        conv.sending = false;
        conv.sendingSince = 0;
      }

      if (conv.enabled) {
        if (info.isBusy) {
          conv.lastActivityAt = Date.now();
        } else if (info.hasFirstTurn && !info.hasDraft && !conv.sending) {
          if (info.elapsedMs >= info.intervalMs) {
            requestHeartbeatSend(false);
          }
        }
      }

      syncLiveDisplays();
    }, 1000);
  }

  // =========================================================
  // PART 3: 跨帧消息路由
  // =========================================================
  async function handleSendCommand(data, replyTarget) {
    if (frameSending) return;
    frameSending = true;
    let res;
    try {
      res = await triggerSendInCurrentFrame(data.text, data.manual);
    } catch {
      res = { ok: false, reason: 'error' };
    } finally {
      frameSending = false;
    }
    const payload = {
      type: 'agy-hb-send-result',
      reqId: data.reqId,
      cid: res.cid || data.cid,
      manual: Boolean(data.manual),
      ok: Boolean(res.ok),
      reason: res.reason || '',
    };
    if (IS_TOP) {
      handleSendResult(payload);
    } else if (replyTarget) {
      try { replyTarget.postMessage(payload, '*'); } catch {}
    } else {
      postToTop(payload);
    }
  }

  function handleMessage(e) {
    const data = e?.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'agy-hb-cmd' && data.action === 'send') {
      if (!getComposerInput()) return;
      handleSendCommand(data, e.source);
      return;
    }

    if (!IS_TOP) return;

    if (data.type === 'agy-hb-state') {
      handleTopStateUpdate(data, e.source);
      return;
    }

    if (data.type === 'agy-hb-activity') {
      handleTopActivity(data.ts);
      return;
    }

    if (data.type === 'agy-hb-outside-click') {
      if (panelOpen) setPanelOpen(false);
      return;
    }

    if (data.type === 'agy-hb-send-result') {
      handleSendResult(data);
      return;
    }

    if (data.type === 'agy-qr-dock-status') {
      const nextActive = Boolean(data.active);
      if (qrDockActive !== nextActive) {
        qrDockActive = nextActive;
        syncFabVisibility();
      }
      if (nextActive) registerToQrDock();
      return;
    }

    if (data.type === 'agy-qr-dock-action' && data.id === DOCK_ITEM_ID) {
      const now = Date.now();
      if (now - lastActionTs < 120) return;
      lastActionTs = now;
      const next = data.action === 'open' ? true : (data.action === 'close' ? false : !panelOpen);
      setPanelOpen(next);
    }
  }

  window.addEventListener('message', handleMessage);
  if (HAS_UNSAFE_WIN) {
    try { PAGE_WIN.addEventListener('message', handleMessage); } catch {}
  }

  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(STORAGE_KEY, (_name, _oldVal, newVal) => {
        try {
          const parsed = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
          prefs = normalizePrefs(parsed);
          if (IS_TOP) {
            if (panelOpen) renderPanel();
            syncLiveDisplays();
          }
        } catch {}
      });
    }
  } catch {}

  if (IS_TOP) {
    mountUI();
    startScheduler();
    registerToQrDock();
    queryQrDockStatus();
    syncFabVisibility();

    document.addEventListener('pointerdown', (e) => {
      if (!panelOpen || !hostEl) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(hostEl)) return;
      setPanelOpen(false);
    }, true);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && panelOpen) {
        setPanelOpen(false);
      }
    });

    [500, 1500, 3500].forEach((ms) => setTimeout(() => {
      registerToQrDock();
      queryQrDockStatus();
      syncFabVisibility();
    }, ms));

    setInterval(() => {
      syncFabVisibility();
      if (!qrDockActive) {
        registerToQrDock();
        queryQrDockStatus();
      }
    }, 6000);

    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand('打开/关闭 心跳保活面板', () => setPanelOpen(!panelOpen));
      }
    } catch {}
  }
})();
