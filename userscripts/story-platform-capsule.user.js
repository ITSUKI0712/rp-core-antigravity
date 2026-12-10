// ==UserScript==
// @name         故事月台胶囊（月台）
// @namespace    agy-rp-story-platform-capsule
// @version      0.1.2
// @description  Antigravity 手机/网页端「故事月台」油猴浮层，挂接底部「月台」胶囊按钮：平行控制剧情 CG（开关、概率张数、画师串下拉与模型、角色 DNA、固定衣柜、CG 库与防裂图看图）与预留语音（TTS）待开发页。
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

  const state = {
    bridgeWin: null,
    qrDockActive: false,
    qrDockWin: null,
    open: false,
    module: 'cg', // cg | tts
    cgTab: 'control', // control | dna | wardrobe | gallery | presets
    scope: 'save',
    data: null,
    selectedChar: '',
    selectedWardrobeChar: '',
    imgCache: new Map(),
    theme: {
      bgPage: '#FAF6EE',
      bgCard: '#FDFBF6',
      bgSoft: '#F3EFE4',
      fgPrimary: '#2F332F',
      fgSecondary: '#767E76',
      border: 'rgba(118, 141, 113, 0.24)',
      accent: '#768D71',
      accentFg: '#FFFFFF',
      danger: '#B44A39',
    },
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

  // =========================================================================
  // 手机网页端对话流防裂图：拦截本地路径 <img> 并经免端口桥接拉取压缩预览 JPG
  // =========================================================================

  function isLocalImageSrc(src) {
    if (!src) return false;
    return /^(?:file:\/\/\/|[A-Za-z]:[\\/])/i.test(src) || /%5C|\\.*?\.(?:jpg|jpeg|png|webp)$/i.test(src);
  }

  const hydratedLocalImgs = new WeakSet();

  async function hydrateChatLocalImages() {
    if (!state.bridgeWin) return;
    const imgs = document.querySelectorAll('img');
    for (const img of imgs) {
      if (hydratedLocalImgs.has(img)) continue;
      const rawSrc = img.getAttribute('src') || '';
      if (!isLocalImageSrc(rawSrc)) continue;
      hydratedLocalImgs.add(img);
      const cached = state.imgCache.get(rawSrc);
      if (cached) {
        img.src = cached;
        continue;
      }
      try {
        const res = await sendBridgeAction('getImage', { filePath: rawSrc });
        if (res?.ok && res.dataUrl) {
          state.imgCache.set(rawSrc, res.dataUrl);
          img.src = res.dataUrl;
          img.style.maxWidth = '100%';
          img.style.borderRadius = '10px';
        }
      } catch {
        // 下次扫描再试
        hydratedLocalImgs.delete(img);
      }
    }
  }

  function applyThemeVars() {
    const host = shadowRoot?.host;
    if (!host) return;
    const t = state.theme;
    host.style.setProperty('--sp-bg', t.bgPage);
    host.style.setProperty('--sp-card', t.bgCard);
    host.style.setProperty('--sp-soft', t.bgSoft);
    host.style.setProperty('--sp-text', t.fgPrimary);
    host.style.setProperty('--sp-muted', t.fgSecondary);
    host.style.setProperty('--sp-border', t.border);
    host.style.setProperty('--sp-accent', t.accent);
    host.style.setProperty('--sp-accent-fg', t.accentFg || '#FFFFFF');
    host.style.setProperty('--sp-danger', t.danger || '#B44A39');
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

  // =========================================================================
  // 移动端「月台」抽屉 UI（与桌面「故事月台」完全同构，零手改文件）
  // =========================================================================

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
    let html = `<option value="">跟随出图面板默认</option>`;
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
        <div class="sp-card sp-empty">
          <div style="font-weight:600;margin-bottom:6px;">${state.bridgeWin ? '正在同步故事月台数据…' : '等待连接故事月台'}</div>
          <div class="sp-muted">请确认桌面/侧栏已启用「故事月台」插件并保持对话窗口在线。</div>
          <div style="margin-top:10px;"><button class="sp-btn sp-btn-primary" data-retry="1" type="button">重新连接</button></div>
        </div>
      `;
    }
    if (state.module === 'tts') {
      return `
        <div class="sp-card sp-empty">
          <div class="sp-chip" style="display:inline-block;margin-bottom:8px;">平行功能 · 预留模块</div>
          <div style="font-weight:600;font-size:15px;">语音朗读（TTS）待开发</div>
          <div class="sp-muted" style="margin-top:6px;">后续在此控制角色音色、对白自动朗读与内联播放。</div>
        </div>
      `;
    }

    const cfg = state.scope === 'global' ? d.globalConfig : d.config;
    if (state.cgTab === 'control') {
      const ov = cfg.overrides || { cg: {}, nsfwCg: {}, waitCg: {} };
      const kinds = [['cg', '日常剧情 CG'], ['nsfwCg', '亲密剧情 CG'], ['waitCg', '过场等待 CG']];
      return `
        <div class="sp-card">
          <div class="sp-row">
            <label class="sp-switch"><input id="mEnabled" type="checkbox" ${cfg.enabled ? 'checked' : ''}/><span>开启自动剧情 CG</span></label>
            <div class="sp-chips">
              <button class="sp-chip ${state.scope === 'save' ? 'is-active' : ''}" data-scope="save" type="button">当前周目</button>
              <button class="sp-chip ${state.scope === 'global' ? 'is-active' : ''}" data-scope="global" type="button">全局</button>
            </div>
          </div>
          <div class="sp-actions">
            <button class="sp-btn sp-btn-primary" data-quick="drawFloor" type="button">为本楼补画 CG</button>
            <button class="sp-btn" data-quick="drawWait" type="button">画一张过场图</button>
            <button class="sp-btn" data-quick="openStudio" type="button">打开画师与接口台</button>
          </div>
        </div>

        <div class="sp-card">
          <div class="sp-card-title">触发频率与张数</div>
          <div class="sp-grid-2">
            <label class="sp-switch"><input id="mInterlude" type="checkbox" ${cfg.interludeEnabled ? 'checked' : ''}/><span>日常过场</span></label>
            <label class="sp-switch"><input id="mNsfw" type="checkbox" ${cfg.nsfwEnabled ? 'checked' : ''}/><span>亲密剧情</span></label>
          </div>
          <div class="sp-grid-2">
            <label class="sp-field"><span>日常概率（%）</span><input id="mProb" class="sp-input" type="number" min="0" max="100" value="${Number(cfg.interludeProbability ?? 100)}"/></label>
            <label class="sp-field"><span>日常每楼张数</span><input id="mMax" class="sp-input" type="number" min="1" max="16" value="${Number(cfg.interludeMaxCount ?? 1)}"/></label>
            <label class="sp-field"><span>亲密每楼张数</span><input id="mNsfwCount" class="sp-input" type="number" min="1" max="16" value="${Number(cfg.nsfwCount ?? 1)}"/></label>
            <label class="sp-field"><span>最少字数门槛</span><input id="mMinChars" class="sp-input" type="number" min="0" max="2000" value="${Number(cfg.minBodyChars ?? 50)}"/></label>
          </div>
        </div>

        <div class="sp-card">
          <div class="sp-row">
            <span class="sp-card-title">画师串与模型</span>
            <label class="sp-switch"><input id="mPart" type="checkbox" ${cfg.partitionEnabled ? 'checked' : ''}/><span>分区画师串</span></label>
          </div>
          <label class="sp-field"><span>全局画师串</span><select id="mGlobalArtist" class="sp-select">${artistOptionsHtml(d.nai?.artists, '', d.nai?.defaultArtistId, '不使用画师串')}</select></label>
          ${kinds.map(([k, title]) => {
            const row = ov[k] || {};
            return `
              <div class="sp-block">
                <div class="sp-block-title">${title}</div>
                <label class="sp-field"><span>画师串</span><select class="sp-select" data-ov-artist="${k}">${artistOptionsHtml(d.nai?.artists, row.artistName, row.artistId, '使用全局画师')}</select></label>
                <div class="sp-grid-2">
                  <label class="sp-field"><span>模型</span><select class="sp-select" data-ov-model="${k}">${modelOptionsHtml(d.models, row.model)}</select></label>
                  <label class="sp-field"><span>尺寸</span><select class="sp-select" data-ov-size="${k}">${sizeOptionsHtml(d.sizes, row.size || '1216x832')}</select></label>
                </div>
              </div>`;
          }).join('')}
        </div>

        <div class="sp-card">
          <div class="sp-card-title">构图方案、等待图与重绘</div>
          <div class="sp-grid-2">
            <label class="sp-field"><span>构图方案</span><select id="mScheme" class="sp-select"><option value="standard" ${cfg.scheme === 'standard' ? 'selected' : ''}>标准</option><option value="lively" ${cfg.scheme === 'lively' ? 'selected' : ''}>灵动</option></select></label>
            <label class="sp-field"><span>灵动偏向</span><select id="mSubj" class="sp-select"><option value="character" ${cfg.cgSubject === 'character' ? 'selected' : ''}>角色</option><option value="user" ${cfg.cgSubject === 'user' ? 'selected' : ''}>主角</option></select></label>
            <label class="sp-field"><span>重绘模型</span><select id="mConsModel" class="sp-select">${(d.consistencyModels || []).map((m) => `<option value="${esc(m.id)}" ${cfg.consistencyModel === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
            <label class="sp-field"><span>重绘强度</span><input id="mConsStr" class="sp-input" type="number" step="0.05" min="0.1" max="1" value="${Number(cfg.consistencyStrength ?? 0.6)}"/></label>
          </div>
          <div class="sp-grid-2">
            <label class="sp-switch"><input id="mWaitOn" type="checkbox" ${cfg.waitCg?.enabled ? 'checked' : ''}/><span>过场等待图</span></label>
            <select id="mWaitWv" class="sp-select">${(d.worldviews || []).map((w) => `<option value="${esc(w.id)}" ${cfg.waitCg?.worldview === w.id ? 'selected' : ''}>${esc(w.label)}</option>`).join('')}</select>
          </div>
          <div class="sp-row">
            <label class="sp-switch"><input id="mAutoAdopt" type="checkbox" ${cfg.autoAdoptNewOutfits ? 'checked' : ''}/><span>新衣自动入柜</span></label>
            <button id="mSaveControl" class="sp-btn sp-btn-primary" type="button">保存设置</button>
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
        <div class="sp-card">
          <div class="sp-row">
            <span class="sp-card-title">角色外貌（${keys.length}）</span>
            <div class="sp-actions">
              <button id="mNewChar" class="sp-btn" type="button">新建</button>
              <button id="mImportIgs" class="sp-btn" type="button">导入酒馆资料</button>
            </div>
          </div>
          <div class="sp-chips">
            ${keys.map((k) => `<button class="sp-chip ${k === curKey ? 'is-active' : ''}" data-pick-char="${esc(k)}" type="button">${esc(k)}</button>`).join('') || '<span class="sp-muted">暂无已建档角色</span>'}
          </div>
        </div>
        <div class="sp-card">
          <div class="sp-grid-2">
            <label class="sp-field"><span>角色名</span><input id="mDnaName" class="sp-input" value="${esc(curKey)}"/></label>
            <label class="sp-field"><span>别名</span><input id="mDnaAlias" class="sp-input" value="${esc((d.assets?.characterAliases?.[curKey] || []).join(', '))}"/></label>
          </div>
          <div class="sp-grid-2">
            <label class="sp-field"><span>性格</span><input id="mDnaPers" class="sp-input" value="${esc(cur.personality || '')}"/></label>
            <label class="sp-switch" style="padding-top:16px;"><input id="mDnaUser" type="checkbox" ${d.assets?.userCharacter === curKey && curKey ? 'checked' : ''}/><span>设为主角</span></label>
          </div>
          ${[['full_body', '全身'], ['half_body', '半身'], ['portrait', '头像']].map(([v, lbl]) => `
            <label class="sp-field"><span>${lbl}外貌（正向英文标签）</span><textarea class="sp-textarea" data-dna-subj="${v}" rows="2">${esc(views[v]?.subject || '')}</textarea></label>
            <input class="sp-input" data-dna-neg="${v}" value="${esc(views[v]?.negative || '')}" placeholder="${lbl}排除项（可选）"/>
          `).join('')}
          <div class="sp-row">
            ${curKey ? `<button id="mDelChar" class="sp-btn sp-btn-danger" type="button">删除</button>` : '<span></span>'}
            <button id="mSaveDna" class="sp-btn sp-btn-primary" type="button">保存外貌</button>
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
        ${pending.length ? `
          <div class="sp-card">
            <div class="sp-card-title">新衣待确认（${pending.length}）</div>
            ${pending.map((c) => `
              <div class="sp-block">
                <div class="sp-row"><strong>${esc(c.characterKey)} · ${esc(c.name)}</strong>
                  <div class="sp-actions">
                    <button class="sp-btn sp-btn-primary" data-cand-adopt="${esc(c.id)}" type="button">收入</button>
                    <button class="sp-btn" data-cand-discard="${esc(c.id)}" type="button">忽略</button>
                  </div>
                </div>
                <div class="sp-muted">${esc(c.description)}</div>
              </div>`).join('')}
          </div>` : ''}
        <div class="sp-card">
          <div class="sp-card-title">固定衣柜</div>
          <div class="sp-chips">${charKeys.map((k) => `<button class="sp-chip ${k === curChar ? 'is-active' : ''}" data-pick-w="${esc(k)}" type="button">${esc(k)}</button>`).join('')}</div>
          ${outfits.map((o) => `
            <div class="sp-block">
              <div class="sp-row"><strong>${esc(o.name)}${o.isDefault ? '（默认）' : ''}</strong>
                <div class="sp-actions">
                  <button class="sp-btn" data-edit-o="${esc(o.name)}" type="button">编辑</button>
                  <button class="sp-btn sp-btn-danger" data-del-o="${esc(o.name)}" type="button">删</button>
                </div>
              </div>
              <div class="sp-muted">${esc(o.description || '')}</div>
            </div>`).join('') || '<div class="sp-muted">暂无固定衣装</div>'}
        </div>
        <div class="sp-card">
          <div class="sp-card-title">新增 / 修改衣装</div>
          <div class="sp-grid-2">
            <label class="sp-field"><span>角色</span><input id="mOwChar" class="sp-input" value="${esc(curChar)}"/></label>
            <label class="sp-field"><span>衣装名</span><input id="mOwName" class="sp-input"/></label>
          </div>
          <label class="sp-field"><span>完整衣装标签</span><textarea id="mOwDesc" class="sp-textarea" rows="2"></textarea></label>
          <label class="sp-field"><span>半身衣装标签（可选）</span><textarea id="mOwHalf" class="sp-textarea" rows="2"></textarea></label>
          <div class="sp-row">
            <label class="sp-switch"><input id="mOwDef" type="checkbox"/><span>设为默认</span></label>
            <button id="mSaveOutfit" class="sp-btn sp-btn-primary" type="button">保存衣装</button>
          </div>
        </div>
      `;
    }

    if (state.cgTab === 'gallery') {
      const list = d.gallery || [];
      if (!list.length) return `<div class="sp-card sp-empty">本周目暂无剧情 CG</div>`;
      return `
        <div class="sp-card">
          <div class="sp-card-title">本周目 CG 库（${list.length}）</div>
          <div class="sp-gallery">
            ${list.map((g) => `
              <div class="sp-g-item">
                <img class="sp-g-thumb" data-g-thumb="${esc(g.id)}" alt="${esc(g.analysis || 'CG')}"/>
                <div class="sp-g-meta">
                  <div class="sp-g-title">${esc(g.analysis || '剧情画面')}</div>
                  <div class="sp-actions">
                    <button class="sp-btn" data-g-reroll="${esc(g.id)}" type="button">重画</button>
                    <button class="sp-btn sp-btn-danger" data-g-del="${esc(g.id)}" type="button">删</button>
                  </div>
                </div>
              </div>`).join('')}
          </div>
        </div>
      `;
    }

    const logs = d.logs || [];
    return `
      <div class="sp-card">
        <div class="sp-card-title">附加提示词与补充规则</div>
        <label class="sp-field"><span>亲密温和模式本地附加词</span><textarea id="mNsfwExtra" class="sp-textarea" rows="2">${esc(cfg.nsfwExtra || '')}</textarea></label>
        <label class="sp-field"><span>写词补充要求</span><textarea id="mAppendix" class="sp-textarea" rows="2">${esc(cfg.customSystemAppendix || '')}</textarea></label>
        <div class="sp-row"><span></span><button id="mSavePresets" class="sp-btn sp-btn-primary" type="button">保存</button></div>
      </div>
      <div class="sp-card">
        <div class="sp-card-title">最近记录（${logs.length}）</div>
        ${logs.slice(0, 20).map((l) => `<div class="sp-block"><div>${esc(l.message)}</div><div class="sp-muted">${esc(String(l.time || '').replace('T', ' ').slice(0, 19))}</div></div>`).join('') || '<div class="sp-muted">暂无记录</div>'}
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
    const sel = shadowRoot.getElementById('spSaveSel');
    if (sel && state.data) {
      sel.innerHTML = (state.data.saves || []).map((s) => `<option value="${esc(s.saveName)}" ${s.saveName === state.data.activeSave ? 'selected' : ''}>${esc(s.saveName)}</option>`).join('') || '<option value="">无周目</option>';
    }
    shadowRoot.querySelectorAll('.sp-p-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.mod === state.module));
    const subNav = shadowRoot.getElementById('spSubNav');
    if (subNav) subNav.style.display = state.module === 'cg' ? 'flex' : 'none';
    shadowRoot.querySelectorAll('.sp-s-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === state.cgTab));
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
        :host { --sp-bg:#FAF6EE; --sp-card:#FDFBF6; --sp-soft:#F3EFE4; --sp-text:#2F332F; --sp-muted:#767E76; --sp-border:rgba(118,141,113,.24); --sp-accent:#768D71; --sp-accent-fg:#fff; --sp-danger:#B44A39; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; }
        * { box-sizing:border-box; }
        .sp-fab { position:fixed; right:14px; bottom:78px; z-index:2147483000; border:1px solid var(--sp-border); background:var(--sp-card); color:var(--sp-text); border-radius:999px; padding:8px 14px; font-size:13px; font-weight:600; box-shadow:0 6px 20px rgba(0,0,0,.14); cursor:pointer; }
        .sp-fab[hidden] { display:none; }
        .sp-backdrop { position:fixed; inset:0; z-index:2147483100; background:rgba(0,0,0,.35); display:flex; align-items:flex-end; justify-content:center; }
        .sp-backdrop[hidden] { display:none; }
        .sp-sheet { width:min(520px, 100vw); max-height:86vh; background:var(--sp-bg); color:var(--sp-text); border-radius:18px 18px 0 0; border-top:1px solid var(--sp-border); display:flex; flex-direction:column; overflow:hidden; font-size:13px; }
        .sp-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; background:var(--sp-card); border-bottom:1px solid var(--sp-border); }
        .sp-title { font-weight:700; font-size:14px; }
        .sp-p-nav { display:grid; grid-template-columns:1fr 1fr; gap:6px; padding:8px 12px; background:var(--sp-card); border-bottom:1px solid var(--sp-border); }
        .sp-p-tab { border:1px solid var(--sp-border); background:var(--sp-soft); color:var(--sp-text); border-radius:10px; padding:7px; font-weight:600; font-size:13px; cursor:pointer; }
        .sp-p-tab.is-active { background:var(--sp-accent); color:var(--sp-accent-fg); border-color:var(--sp-accent); }
        .sp-s-nav { display:flex; flex-wrap:wrap; gap:6px; padding:8px 12px; border-bottom:1px solid var(--sp-border); }
        .sp-s-tab { flex:1 1 calc(33.33% - 6px); min-width:84px; border:1px solid var(--sp-border); background:var(--sp-card); color:var(--sp-text); border-radius:9px; padding:7px 8px; font-size:12.5px; font-weight:500; text-align:center; white-space:nowrap; cursor:pointer; }
        .sp-s-tab.is-active { background:var(--sp-accent); color:var(--sp-accent-fg); border-color:var(--sp-accent); font-weight:600; }
        .sp-body { flex:1; overflow-y:auto; padding:10px 12px 24px; display:flex; flex-direction:column; gap:10px; }
        .sp-card { background:var(--sp-card); border:1px solid var(--sp-border); border-radius:12px; padding:10px 12px; display:flex; flex-direction:column; gap:8px; }
        .sp-card-title { font-weight:600; font-size:13px; }
        .sp-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .sp-grid-2 { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .sp-field { display:flex; flex-direction:column; gap:3px; font-size:11.5px; color:var(--sp-muted); }
        .sp-input, .sp-select, .sp-textarea { width:100%; border:1px solid rgba(118,141,113,.38); background:var(--sp-soft); color:var(--sp-text); border-radius:8px; padding:7px 9px; font-size:12.5px; font-family:inherit; }
        .sp-btn { border:1px solid var(--sp-border); background:var(--sp-soft); color:var(--sp-text); border-radius:8px; padding:6px 10px; font-size:12px; cursor:pointer; }
        .sp-btn-primary { background:var(--sp-accent); color:var(--sp-accent-fg); border-color:var(--sp-accent); }
        .sp-btn-danger { color:var(--sp-danger); border-color:rgba(180,74,57,.35); }
        .sp-actions { display:flex; flex-wrap:wrap; gap:6px; }
        .sp-chips { display:flex; flex-wrap:wrap; gap:6px; }
        .sp-chip { border:1px solid var(--sp-border); background:var(--sp-soft); color:var(--sp-text); border-radius:999px; padding:4px 10px; font-size:12px; cursor:pointer; }
        .sp-chip.is-active { background:var(--sp-accent); color:var(--sp-accent-fg); border-color:var(--sp-accent); }
        .sp-switch { display:inline-flex; align-items:center; gap:6px; font-size:12.5px; }
        .sp-switch input { width:16px; height:16px; accent-color:var(--sp-accent); }
        .sp-block { border-top:1px dashed var(--sp-border); padding-top:6px; display:flex; flex-direction:column; gap:5px; }
        .sp-block-title { font-weight:600; font-size:12px; }
        .sp-muted { color:var(--sp-muted); font-size:11.5px; word-break:break-word; }
        .sp-empty { text-align:center; padding:24px 12px; }
        .sp-gallery { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .sp-g-item { border:1px solid var(--sp-border); border-radius:10px; overflow:hidden; background:var(--sp-bg); }
        .sp-g-thumb { width:100%; aspect-ratio:4/3; object-fit:cover; background:var(--sp-soft); }
        .sp-g-meta { padding:6px; display:flex; flex-direction:column; gap:4px; }
        .sp-g-title { font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sp-toast { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); background:#232623; color:#fff; padding:7px 14px; border-radius:999px; font-size:12px; z-index:2147483200; }
      </style>
      <button id="spFab" class="sp-fab" hidden type="button">月台</button>
      <div id="spBackdrop" class="sp-backdrop" hidden>
        <div class="sp-sheet">
          <div class="sp-head">
            <span class="sp-title">故事月台</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <select id="spSaveSel" class="sp-select" style="max-width:150px;padding:4px 6px;"></select>
              <button id="spClose" class="sp-btn" type="button">收起</button>
            </div>
          </div>
          <div class="sp-p-nav">
            <button class="sp-p-tab is-active" data-mod="cg" type="button">剧情 CG</button>
            <button class="sp-p-tab" data-mod="tts" type="button">语音（TTS · 待开发）</button>
          </div>
          <div id="spSubNav" class="sp-s-nav">
            <button class="sp-s-tab is-active" data-tab="control" type="button">开关与分区</button>
            <button class="sp-s-tab" data-tab="dna" type="button">角色 DNA</button>
            <button class="sp-s-tab" data-tab="wardrobe" type="button">固定衣柜</button>
            <button class="sp-s-tab" data-tab="gallery" type="button">CG 库</button>
            <button class="sp-s-tab" data-tab="presets" type="button">预设与日志</button>
          </div>
          <div id="spBody" class="sp-body"></div>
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

    shadowRoot.getElementById('spSaveSel').addEventListener('change', async (e) => {
      try {
        state.data = await sendBridgeAction('getState', { saveName: e.target.value });
        state.selectedChar = '';
        state.selectedWardrobeChar = '';
        renderDrawer();
      } catch (err) { showToast(err.message); }
    });

    shadowRoot.querySelectorAll('.sp-p-tab').forEach((b) => {
      b.addEventListener('click', () => { state.module = b.dataset.mod; renderDrawer(); });
    });
    shadowRoot.querySelectorAll('.sp-s-tab').forEach((b) => {
      b.addEventListener('click', () => { state.cgTab = b.dataset.tab; renderDrawer(); });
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
          await sendBridgeAction('sendChat', { text: `请使用 cg-director 为当前周目「${saveName}」的上一楼完整正文手动补画剧情 CG（加 --manual），并在回复末尾直接贴图。` });
          toggleOpen(false);
          return;
        }
        if (t.dataset.quick === 'drawWait') {
          await sendBridgeAction('sendChat', { text: `请为周目「${saveName}」生成一张过场等待 CG 并展示。` });
          toggleOpen(false);
          return;
        }
        if (t.dataset.quick === 'openStudio') {
          await sendBridgeAction('sendChat', { text: '请打开 NovelAI Studio 侧栏面板。' });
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
            await sendBridgeAction('sendChat', { text: `请使用 nai_generate 按原提示词换随机种子重画这张剧情 CG 并贴图：\n${g.imageBlock}` });
            toggleOpen(false);
          }
          return;
        }
        if (t.dataset.gDel) {
          state.data = await sendBridgeAction('deleteCg', { saveName, cgId: t.dataset.gDel });
          renderDrawer();
          showToast('已移出画廊');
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
    if (d.type === 'agy-cream-theme-sync' && d.palette) {
      state.theme = { ...state.theme, ...d.palette };
      applyThemeVars();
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
      hydrateChatLocalImages();
      return;
    }
    if (d.type === 'story-platform-sync') {
      if (event.source && event.source !== window) state.bridgeWin = event.source;
      state.data = d.state;
      registerWithQrDock();
      if (state.open) renderDrawer();
      hydrateChatLocalImages();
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
    hydrateChatLocalImages();
  }, 5000);

  setTimeout(() => {
    if (!state.qrDockActive && fabBtn) fabBtn.hidden = false;
  }, DOCK_FALLBACK_DELAY_MS);

  const obs = new MutationObserver(() => hydrateChatLocalImages());
  obs.observe(document.body, { childList: true, subtree: true });

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开故事月台（月台）', () => toggleOpen(true));
  }
})();
