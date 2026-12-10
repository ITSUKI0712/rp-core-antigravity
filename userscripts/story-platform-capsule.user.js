// ==UserScript==
// @name         故事月台胶囊（月台）
// @namespace    agy-rp-story-platform-capsule
// @version      0.1.5
// @description  Antigravity 手机/网页端「故事月台」油猴浮层，挂接底部「月台」胶囊按钮：复刻原版 IGS 无描边平面 UI 并与鼠尾草皮肤台实时联动，平行控制剧情 CG 与预留语音（TTS）模块。
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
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
  if (window.__STORY_PLATFORM_CAPSULE_LOADED__) return;
  window.__STORY_PLATFORM_CAPSULE_LOADED__ = true;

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
  };

  const state = {
    bridgeWin: null,
    qrDockActive: false,
    qrDockWin: null,
    open: false,
    navOpen: false,
    module: 'cg',
    cgTab: 'control',
    scope: 'save',
    data: null,
    selectedChar: '',
    selectedWardrobeChar: '',
    openFolds: { cg: true, nsfwCg: false, waitCg: false },
    imgCache: new Map(),
    themeSynced: false,
    tokens: { ...CREAM_THEMES.sage },
  };

  let reqSeq = 0;
  const pendingActions = new Map();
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

  function postToChildFrames(msg, rootDoc = document, depth = 0) {
    if (depth > 4 || !rootDoc) return;
    const frames = rootDoc.querySelectorAll('iframe');
    for (const f of frames) {
      try {
        const cw = f.contentWindow;
        if (cw && cw !== window) {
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
    try { if (state.qrDockWin && state.qrDockWin !== window) state.qrDockWin.postMessage(payload, '*'); } catch { /* ignore */ }
    try { window.postMessage(payload, '*'); } catch { /* ignore */ }
    postToChildFrames(payload);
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

  function syncCreamMessage(msg) {
    const id = msg.themeId || msg.theme?.id || msg.prefs?.theme || '';
    if (id && CREAM_THEMES[id]) {
      state.themeSynced = true;
      state.tokens = { ...CREAM_THEMES[id] };
      applyThemeVars();
      return;
    }
    const t = msg.theme || msg.palette;
    if (!t || typeof t !== 'object') return;
    state.themeSynced = true;
    const isDark = t.mode === 'dark';
    state.tokens = {
      ...state.tokens,
      mode: t.mode || 'light',
      shellBg: t.canvas || t.bgPage || state.tokens.shellBg,
      panel: t.sidebar || t.bgSoft || state.tokens.panel,
      surface: (typeof t.preBg === 'string' && !t.preBg.startsWith('rgba') ? t.preBg : null) || t.bgSoft || t.sidebar || state.tokens.surface,
      field: t.oat || t.bgOat || state.tokens.field,
      highlight: t.oatDeep || t.bgHoverDeep || state.tokens.highlight,
      raised: isDark ? (t.oatDeep || t.popover) : (t.popover || t.bgCard || state.tokens.raised),
      paper: t.oat || t.bgOat || state.tokens.paper,
      line: t.hairline || t.border || state.tokens.line,
      lineStrong: t.hairlineStrong || t.borderStrong || state.tokens.lineStrong,
      ink: t.strong || t.fgStrong || t.text || state.tokens.ink,
      ink2: t.text || t.fgPrimary || state.tokens.ink2,
      ink3: t.textSub || t.fgSecondary || state.tokens.ink3,
      ink4: t.textMuted || t.fgMuted || state.tokens.ink4,
      accent: t.accent || state.tokens.accent,
      onAccent: t.accentText || t.accentFg || state.tokens.onAccent,
      knob: isDark ? '#ECF0F6' : '#FDFBF6',
    };
    applyThemeVars();
  }

  function setNavOpen(open) {
    state.navOpen = Boolean(open);
    shadowRoot?.getElementById('spSheet')?.setAttribute('data-igs-nav', state.navOpen ? 'open' : 'closed');
  }

  function toggleOpen(force) {
    state.open = typeof force === 'boolean' ? force : !state.open;
    if (drawerBackdrop) drawerBackdrop.hidden = !state.open;
    if (state.open) {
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
          <div class="igs-source-filter-title">语音朗读（TTS）· 待开发</div>
          <div class="igs-source-filter-note">本模块与「剧情 CG」平行，后续在此支持角色音色绑定、对白自动朗读与对话内播放控制。</div>
        </div>
      `;
    }

    const cfg = state.scope === 'global' ? d.globalConfig : d.config;
    if (state.cgTab === 'control') {
      const ov = cfg.overrides || { cg: {}, nsfwCg: {}, waitCg: {} };
      const kinds = [['cg', '日常剧情 CG'], ['nsfwCg', '亲密剧情 CG'], ['waitCg', '过场等待 CG']];
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">剧情 CG</div>
              <div class="igs-segmented">
                <button class="igs-segmented-btn ${state.scope === 'save' ? 'is-active' : ''}" data-scope="save" type="button">当前周目</button>
                <button class="igs-segmented-btn ${state.scope === 'global' ? 'is-active' : ''}" data-scope="global" type="button">全局默认</button>
              </div>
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
            <div class="igs-source-filter-title">画师与模型</div>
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
            <div class="igs-settings-row">
              <span></span>
              <button id="mSaveControl" class="igs-settings-action is-active" type="button">保存设置</button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'dna') {
      const dnaMap = d.assets?.characterDna || {};
      const keys = Object.keys(dnaMap);
      if (!state.selectedChar && keys.length) state.selectedChar = keys[0];
      const curKey = state.selectedChar;
      const cur = curKey ? dnaMap[curKey] || {} : {};
      const views = cur.views || {};
      return `
        <div class="igs-settings-grid">
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">角色外貌（${keys.length}）</div>
              <div class="igs-text-links">
                <button id="mNewChar" class="igs-review-link is-primary" type="button">新建</button>
                <span>·</span>
                <button id="mImportIgs" class="igs-review-link" type="button">导入酒馆资料</button>
              </div>
            </div>
            <div class="igs-trait-row">
              ${keys.map((k) => `<button class="igs-trait-chip ${k === curKey ? 'is-active' : ''}" data-pick-char="${esc(k)}" type="button">${esc(k)}${d.assets?.userCharacter === k ? ' · 主角' : ''}</button>`).join('') || '<span class="igs-source-filter-note">暂无已建档角色</span>'}
            </div>
          </div>
          <div class="igs-source-filter">
            <div class="igs-source-filter-head">
              <div class="igs-source-filter-title">${curKey ? esc(curKey) : '新增角色'}</div>
              ${curKey ? `<button id="mDelChar" class="igs-review-link" style="color:var(--igs-settings-danger);" type="button">删除</button>` : ''}
            </div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>角色名</span><input id="mDnaName" value="${esc(curKey)}" placeholder="如：林见微"/></label>
              <label class="igs-settings-field"><span>别名</span><input id="mDnaAlias" value="${esc((d.assets?.characterAliases?.[curKey] || []).join(', '))}"/></label>
            </div>
            <div class="igs-source-filter-grid is-wide">
              <label class="igs-settings-field"><span>稳定性格</span><input id="mDnaPers" value="${esc(cur.personality || '')}"/></label>
              ${igsSwitchHtml('mDnaUser', d.assets?.userCharacter === curKey && Boolean(curKey), '设为主角')}
            </div>
            ${[['full_body', '全身外貌'], ['half_body', '半身外貌'], ['portrait', '头像外貌']].map(([v, lbl]) => `
              <div class="igs-settings-field">
                <span>${lbl}（正向英文标签）</span>
                <textarea data-dna-subj="${v}" rows="2">${esc(views[v]?.subject || '')}</textarea>
                <input data-dna-neg="${v}" value="${esc(views[v]?.negative || '')}" placeholder="${lbl}排除项（可选）"/>
              </div>
            `).join('')}
            <div class="igs-settings-row">
              <span class="igs-source-filter-note">同卡所有周目自动共用</span>
              <button id="mSaveDna" class="igs-settings-action is-active" type="button">保存角色外貌</button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'wardrobe') {
      const pending = (d.candidates || []).filter((c) => c.status === 'pending');
      const charKeys = Array.from(new Set([...Object.keys(d.assets?.characterDna || {}), ...Object.keys(d.assets?.characterOutfits || {})]));
      if (!state.selectedWardrobeChar && charKeys.length) state.selectedWardrobeChar = charKeys[0];
      const curChar = state.selectedWardrobeChar;
      const outfits = Object.values((curChar && d.assets?.characterOutfits?.[curChar]) || {});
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
            <div class="igs-source-filter-title">衣柜提示词</div>
            <div class="igs-trait-row">${charKeys.map((k) => `<button class="igs-trait-chip ${k === curChar ? 'is-active' : ''}" data-pick-w="${esc(k)}" type="button">${esc(k)}</button>`).join('')}</div>
            ${outfits.length ? `
              <div class="igs-edit-card">
                ${outfits.map((o) => `
                  <div class="igs-edit-row">
                    <div class="igs-edit-main"><b>${esc(o.name)}${o.isDefault ? '（默认）' : ''}</b><span>${esc(o.description || '')}</span></div>
                    <div class="igs-edit-ops">
                      <button class="igs-settings-action" data-edit-o="${esc(o.name)}" type="button">编辑</button>
                      <button class="igs-settings-action is-danger" data-del-o="${esc(o.name)}" type="button">删除</button>
                    </div>
                  </div>`).join('')}
              </div>` : '<div class="igs-source-filter-note">暂无固定衣装</div>'}
          </div>
          <div class="igs-source-filter">
            <div class="igs-source-filter-title">新增 / 修改衣装</div>
            <div class="igs-source-filter-grid">
              <label class="igs-settings-field"><span>所属角色</span><input id="mOwChar" value="${esc(curChar)}"/></label>
              <label class="igs-settings-field"><span>衣装名</span><input id="mOwName"/></label>
            </div>
            <label class="igs-settings-field"><span>完整衣装标签</span><textarea id="mOwDesc" rows="2"></textarea></label>
            <label class="igs-settings-field"><span>半身衣装标签（可选）</span><textarea id="mOwHalf" rows="2"></textarea></label>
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
            <div class="igs-source-filter-title">CG 库（${list.length}）</div>
            <div class="igs-source-filter-note">${list.length ? '本周目已生成的 CG。' : '本周目暂无剧情 CG。'}</div>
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
              </div>` : ''}
          </div>
        </div>
      `;
    }

    const logs = d.logs || [];
    return `
      <div class="igs-settings-grid">
        <div class="igs-source-filter">
          <div class="igs-source-filter-title">生图提示词补充</div>
          <label class="igs-settings-field"><span>亲密温和模式本地附加词</span><textarea id="mNsfwExtra" rows="2">${esc(cfg.nsfwExtra || '')}</textarea></label>
          <label class="igs-settings-field"><span>写词补充要求</span><textarea id="mAppendix" rows="2">${esc(cfg.customSystemAppendix || '')}</textarea></label>
          <div class="igs-settings-row"><span></span><button id="mSavePresets" class="igs-settings-action is-active" type="button">保存补充词</button></div>
        </div>
        <div class="igs-source-filter">
          <div class="igs-source-filter-title">生图日志（${logs.length}）</div>
          ${logs.length ? `<div class="igs-image-log-list">${logs.slice(0, 20).map((l) => `<div class="igs-image-log-item"><div>${esc(l.message)}</div><div class="igs-image-log-time">${esc(String(l.time || '').replace('T', ' ').slice(0, 19))}</div></div>`).join('')}</div>` : '<div class="igs-source-filter-note">暂无记录</div>'}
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
    if (state.data?.activeCreamTheme && CREAM_THEMES[state.data.activeCreamTheme] && !state.themeSynced) {
      state.tokens = { ...CREAM_THEMES[state.data.activeCreamTheme] };
      applyThemeVars();
    }
    const sel = shadowRoot.getElementById('spSaveSel');
    if (sel && state.data) {
      sel.innerHTML = (state.data.saves || []).map((s) => `<option value="${esc(s.saveName)}" ${s.saveName === state.data.activeSave ? 'selected' : ''}>${esc(s.saveName)}</option>`).join('') || '<option value="">无周目</option>';
    }
    const badge = shadowRoot.getElementById('spModBadge');
    if (badge) badge.textContent = state.module === 'tts' ? '语音 TTS' : '剧情 CG';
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
    const host = document.createElement('div');
    host.id = 'story-platform-capsule-host';
    shadowRoot = host.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `
      <style>
        :host { --igs-settings-shell-bg:#FAF6EE; --igs-settings-panel:#F3EFE4; --igs-settings-surface:#F1ECE0; --igs-settings-field:#E9E3D3; --igs-settings-highlight:#E1DAC7; --igs-settings-raised:#FDFBF6; --igs-settings-paper:#EAE4D4; --igs-settings-line:rgba(118,141,113,.14); --igs-settings-line-strong:rgba(118,141,113,.28); --igs-settings-ink:#232623; --igs-settings-ink-2:#353835; --igs-settings-ink-3:#788078; --igs-settings-ink-4:#969E95; --igs-settings-accent:#768D71; --igs-settings-on-accent:#fff; --igs-settings-knob:#FDFBF6; --igs-settings-danger:#A64632; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; }
        * { box-sizing:border-box; box-shadow:none !important; }
        [hidden] { display:none !important; }
        .sp-fab { position:fixed; right:14px; bottom:78px; z-index:2147483000; border:0; background:var(--igs-settings-surface); color:var(--igs-settings-ink); border-radius:6px; padding:8px 14px; font-size:13px; font-weight:600; cursor:pointer; }
        .sp-backdrop { position:fixed; inset:0; z-index:2147483100; background:rgba(0,0,0,.36); display:flex; align-items:flex-end; justify-content:center; }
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
        .igs-page-tabs { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:2px; margin:0 0 12px; padding:3px; border:0; background:var(--igs-settings-field); border-radius:6px; }
        .igs-page-tab { height:32px; padding:0 6px; border:0; border-radius:4px; background:transparent; color:var(--igs-settings-ink-3); font:inherit; font-size:12px; text-align:center; white-space:nowrap; cursor:pointer; }
        .igs-page-tab.is-active { background:var(--igs-settings-raised); color:var(--igs-settings-ink); font-weight:600; }
        .igs-settings-grid { display:flex; flex-direction:column; gap:12px; }
        .igs-source-filter { padding:14px 15px; border:0; border-radius:6px; background:var(--igs-settings-surface); display:flex; flex-direction:column; gap:11px; }
        .igs-source-filter-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .igs-source-filter-title { font-size:13px; font-weight:600; letter-spacing:.04em; color:var(--igs-settings-ink); }
        .igs-source-filter-note { font-size:11.5px; color:var(--igs-settings-ink-4); word-break:break-word; }
        .igs-source-filter-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px 12px; align-items:end; }
        @media (max-width:400px) { .igs-source-filter-grid.is-wide { grid-template-columns:1fr; } }
        .igs-settings-action { border:0; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); border-radius:6px; height:34px; padding:0 12px; font:inherit; font-size:12px; cursor:pointer; white-space:nowrap; }
        .igs-settings-action.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .igs-settings-action.is-danger { color:var(--igs-settings-danger); }
        .igs-stats-hero-actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .igs-settings-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .igs-text-links { display:inline-flex; align-items:center; gap:6px; font-size:12px; color:var(--igs-settings-ink-3); }
        .igs-review-link { border:0; background:transparent; padding:2px 6px; border-radius:4px; color:var(--igs-settings-ink-3); font:inherit; font-size:12px; cursor:pointer; }
        .igs-review-link.is-primary { color:var(--igs-settings-accent); font-weight:600; }
        .igs-segmented { height:32px; display:inline-grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:2px; padding:3px; border:0; background:var(--igs-settings-field); border-radius:6px; }
        .igs-segmented-btn { height:26px; padding:0 9px; border:0; border-radius:4px; background:transparent; color:var(--igs-settings-ink-3); font:inherit; font-size:11.5px; cursor:pointer; white-space:nowrap; }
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
        .igs-edit-row { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 0; border-bottom:1px solid var(--igs-settings-line); }
        .igs-edit-row:last-child { border-bottom:0; }
        .igs-edit-main { display:flex; flex-direction:column; gap:2px; min-width:0; font-size:12px; color:var(--igs-settings-ink-3); }
        .igs-edit-main > b { font-size:12.5px; color:var(--igs-settings-ink); }
        .igs-edit-ops { display:flex; gap:6px; flex-shrink:0; }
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
        .sp-toast { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); background:var(--igs-settings-ink); color:var(--igs-settings-shell-bg); padding:7px 14px; border-radius:6px; font-size:12px; z-index:2147483200; }
      </style>
      <button id="spFab" class="sp-fab" hidden type="button">月台</button>
      <div id="spBackdrop" class="sp-backdrop" hidden>
        <div id="spSheet" class="igs-settings-shell" data-igs-nav="closed">
          <div class="igs-settings-head">
            <button id="spNavBtn" type="button" class="igs-settings-nav-toggle" aria-label="分类菜单"><i></i></button>
            <button id="spTitleBtn" type="button" class="igs-title-btn">
              <span class="igs-settings-title">故事月台</span>
              <span id="spModBadge" class="igs-cat-pill">剧情 CG</span>
            </button>
            <div style="flex:1;"></div>
            <select id="spSaveSel" class="sp-head-sel" style="width:auto;max-width:138px;height:30px;padding:0 8px;font-size:12px;"></select>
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
    document.body.appendChild(host);
    applyThemeVars();

    fabBtn = shadowRoot.getElementById('spFab');
    drawerBackdrop = shadowRoot.getElementById('spBackdrop');

    fabBtn.addEventListener('click', () => toggleOpen());
    shadowRoot.getElementById('spClose').addEventListener('click', () => toggleOpen(false));
    drawerBackdrop.addEventListener('click', (e) => { if (e.target === drawerBackdrop) toggleOpen(false); });
    shadowRoot.getElementById('spNavBtn').addEventListener('click', () => setNavOpen(!state.navOpen));
    shadowRoot.getElementById('spTitleBtn').addEventListener('click', () => setNavOpen(!state.navOpen));
    shadowRoot.getElementById('spNavMask').addEventListener('click', () => setNavOpen(false));

    shadowRoot.getElementById('spSaveSel').addEventListener('change', async (e) => {
      try {
        state.data = await sendBridgeAction('getState', { saveName: e.target.value });
        state.selectedChar = '';
        state.selectedWardrobeChar = '';
        renderDrawer();
      } catch (err) { showToast(err.message); }
    });

    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => {
      b.addEventListener('click', () => { state.module = b.dataset.mod; setNavOpen(false); renderDrawer(); });
    });
    shadowRoot.querySelectorAll('.igs-page-tab').forEach((b) => {
      b.addEventListener('click', () => { state.cgTab = b.dataset.tab; renderDrawer(); });
    });

    shadowRoot.getElementById('spBody').addEventListener('toggle', (e) => {
      const det = e.target;
      if (det?.tagName === 'DETAILS' && det.dataset.fold) state.openFolds[det.dataset.fold] = det.open;
    }, true);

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

    shadowRoot.getElementById('spBody').addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      const saveName = state.data?.activeSave || '';
      const q = (id) => shadowRoot.getElementById(id);
      try {
        if (t.dataset.retry) {
          pingBridge();
          state.data = await sendBridgeAction('getState', {});
          renderDrawer();
          return;
        }
        if (t.dataset.scope) { state.scope = t.dataset.scope; renderDrawer(); return; }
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
        if (t.id === 'mSaveControl') {
          const gSel = q('mGlobalArtist')?.value || '';
          const globalArtistId = gSel ? Number(gSel.split('::')[0]) : -1;
          const overrides = {};
          for (const k of ['cg', 'nsfwCg', 'waitCg']) {
            const selVal = shadowRoot.querySelector(`[data-ov-artist="${k}"]`)?.value || '';
            let artistId = null;
            let artistName = '';
            if (selVal) {
              const [idPart, ...rest] = selVal.split('::');
              artistId = Number(idPart);
              artistName = rest.join('::');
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
            scope: state.scope,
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
          renderDrawer();
          showToast('已保存');
          return;
        }
        if (t.dataset.pickChar) { state.selectedChar = t.dataset.pickChar; renderDrawer(); return; }
        if (t.id === 'mNewChar') { state.selectedChar = ''; renderDrawer(); return; }
        if (t.id === 'mImportIgs') { shadowRoot.getElementById('spFile').click(); return; }
        if (t.id === 'mSaveDna') {
          const key = q('mDnaName')?.value.trim();
          if (!key) return showToast('请填写角色名');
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
            payload: { views, aliases, personality: q('mDnaPers')?.value.trim() || '', isUserCharacter: Boolean(q('mDnaUser')?.checked) },
          });
          state.selectedChar = key;
          renderDrawer();
          showToast('已保存角色外貌');
          return;
        }
        if (t.id === 'mDelChar' && state.selectedChar) {
          state.data = await sendBridgeAction('deleteDna', { saveName, characterKey: state.selectedChar });
          state.selectedChar = '';
          renderDrawer();
          showToast('已删除');
          return;
        }
        if (t.dataset.pickW) { state.selectedWardrobeChar = t.dataset.pickW; renderDrawer(); return; }
        if (t.dataset.editO) {
          const o = state.data?.assets?.characterOutfits?.[state.selectedWardrobeChar]?.[t.dataset.editO];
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
          state.data = await sendBridgeAction('deleteOutfit', { saveName, characterKey: state.selectedWardrobeChar, outfitName: t.dataset.delO });
          renderDrawer();
          showToast('已删除衣装');
          return;
        }
        if (t.id === 'mSaveOutfit') {
          const charKey = q('mOwChar')?.value.trim();
          const name = q('mOwName')?.value.trim();
          if (!charKey || !name) return showToast('请填写角色和衣装名');
          state.data = await sendBridgeAction('saveOutfit', {
            saveName,
            characterKey: charKey,
            outfit: { name, description: q('mOwDesc')?.value.trim() || '', descriptionHalfBody: q('mOwHalf')?.value.trim() || '', isDefault: Boolean(q('mOwDef')?.checked) },
          });
          state.selectedWardrobeChar = charKey;
          renderDrawer();
          showToast('已保存衣装');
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
        if (t.id === 'mSavePresets') {
          state.data = await sendBridgeAction('saveConfig', {
            saveName,
            scope: state.scope,
            patch: { nsfwExtra: q('mNsfwExtra')?.value.trim() || '', customSystemAppendix: q('mAppendix')?.value.trim() || '' },
          });
          renderDrawer();
          showToast('已保存');
        }
      } catch (err) { showToast(err?.message || String(err)); }
    });
  }

  window.addEventListener('message', (event) => {
    const d = event?.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'agy-qr-dock-status') {
      state.qrDockActive = Boolean(d.active);
      if (event.source && event.source !== window) state.qrDockWin = event.source;
      if (fabBtn) fabBtn.hidden = state.qrDockActive;
      if (state.qrDockActive) registerWithQrDock();
      return;
    }
    if (d.type === 'agy-qr-dock-action' && d.id === 'story-platform') {
      if (d.action === 'open') toggleOpen(true);
      else if (d.action === 'close') toggleOpen(false);
      else toggleOpen();
      return;
    }
    if (d.type === 'agy-cream-theme-sync') {
      syncCreamMessage(d);
      return;
    }
    if (d.type === 'story-platform-bridge-hello') {
      if (event.source && event.source !== window) state.bridgeWin = event.source;
      try {
        if (state.bridgeWin) {
          state.bridgeWin.postMessage({ type: 'story-platform-host-ready', version: '1.0.0' }, '*');
        }
      } catch { /* ignore */ }
      registerWithQrDock();
      return;
    }
    if (d.type === 'story-platform-sync') {
      if (event.source && event.source !== window) state.bridgeWin = event.source;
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
  });

  mountUi();
  registerWithQrDock();
  queryQrDockStatus();
  pingBridge();
  setTimeout(() => {
    registerWithQrDock();
    queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
  }, 500);
  setTimeout(() => {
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
    GM_registerMenuCommand('打开故事月台（月台）', () => toggleOpen(true));
  }
})();
