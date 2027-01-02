// ==UserScript==
// @name         故事月台
// @namespace    agy-rp-story-platform-capsule
// @version      0.5.1
// @description  在网页端打开故事月台，管理剧情 CG、角色外貌、衣柜与在线语音朗读。
// @homepageURL  https://github.com/ITSUKI0712/rp-core-antigravity
// @updateURL    https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
// @downloadURL  https://raw.githubusercontent.com/ITSUKI0712/rp-core-antigravity/main/userscripts/story-platform-capsule.user.js
// @match        https://antigravity.google/*
// @match        https://*.antigravity.google/*
// @match        https://antigravity.google.com/*
// @match        https://*.antigravity.google.com/*
// @match        https://antigravity.static.usercontent.goog/*
// @match        https://*.antigravity.static.usercontent.goog/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  const IS_TOP = window.top === window.self;
  const IS_MCP_APP_FRAME = /\.scf\.usercontent\.goog$/i.test(location.host || '');
  if (IS_MCP_APP_FRAME) return;

  // =========================================================================
  // 说话人标记共享解析与可视化隐藏（顶层与聊天子帧共用，可逆且不丢说话人）
  // =========================================================================
  const SP_TAG_DETECT_RE = /\[(?:igs-(?:char|thought):|[^\]\[\r\n]{1,28}\][ \t]*[“「『])|[\[［【]\s*(?:音效|配乐|环境|声场)\s*[:：]/i;
  const SP_IGS_TAG_RE = /\[igs-(char|thought):([^\[\]\r\n]+)\]/gi;
  const SP_IGS_STREAM_TAIL_RE = /\[igs-(char|thought):[^\]|\r\n]+(?:\|[^\]|\r\n]*)?\|([^\[\]\r\n]*)$/i;
  const SP_PREFIX_HIDE_RE = /\[([^\[\]\r\n]{1,28})\][ \t]*(?=[“「『])/g;
  const SP_TRAIL_PREFIX_RE = /\[([^\[\]\r\n]{1,28})\][ \t]*$/;
  const SP_SOUND_TAG_RE = /[\[［【]\s*(?:音效|配乐|环境|声场)\s*[:：][^\]］】\r\n]{1,40}[\]］】]/g;
  const SP_SOUND_STREAM_TAIL_RE = /[\[［【]\s*(?:音效|配乐|环境|声场)\s*[:：][^\]］】\r\n]{0,40}$/;
  const SP_NODE_SKIP_SEL = '[data-sp-tts-bar], [data-ag-rewrite-ignore], pre, code, details, button, svg, style, script, iframe, nav, aside, textarea, input';

  function isLikelySpeakerBracket(inner) {
    const s = String(inner || '').trim();
    if (!s || s.length > 28) return false;
    if (/^\d+$/.test(s)) return false;
    if (/https?:\/\/|www\.|mailto:/i.test(s)) return false;
    if (/^igs-/i.test(s)) return false;
    return true;
  }

  function wrapQuoteIfNeeded(text, openQ, closeQ) {
    const t = String(text || '').trim();
    if (!t) return '';
    if (/^[“「『"]/.test(t) && /[”」』"]$/.test(t)) return t;
    return `${openQ}${t}${closeQ}`;
  }

  function stripSpeakerMarkupForDisplay(raw) {
    let out = String(raw ?? '');
    if (!out || out.indexOf('[') < 0) return out;
    out = out.replace(SP_IGS_TAG_RE, (full, kind, body) => {
      const parts = String(body || '').split('|');
      if (parts.length < 2) return full;
      const spoken = parts[parts.length - 1].trim();
      if (!spoken) return '';
      const isThought = String(kind || '').toLowerCase() === 'thought';
      return wrapQuoteIfNeeded(spoken, isThought ? '『' : '“', isThought ? '』' : '”');
    });
    out = out.replace(SP_IGS_STREAM_TAIL_RE, (_, kind, partial) => {
      const isThought = String(kind || '').toLowerCase() === 'thought';
      const openQ = isThought ? '『' : '“';
      const p = String(partial || '');
      return /^[“「『"]/.test(p) ? p : `${openQ}${p}`;
    });
    out = out.replace(SP_PREFIX_HIDE_RE, (full, inner) => (isLikelySpeakerBracket(inner) ? '' : full));
    return out;
  }

  function stripSoundMarkupForDisplay(raw) {
    let out = String(raw ?? '');
    if (!out || (!out.includes('[') && !out.includes('［') && !out.includes('【'))) return out;
    out = out.replace(SP_SOUND_TAG_RE, '');
    out = out.replace(SP_SOUND_STREAM_TAIL_RE, '');
    return out;
  }

  let spMutatingTags = false;

  function processFloorSpeakerTags(floorEl, hideTags, rawTextMap, hideSoundTags = true) {
    if (!floorEl || !floorEl.isConnected) return;
    const walker = document.createTreeWalker(floorEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest(SP_NODE_SKIP_SEL)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) textNodes.push(node);

    spMutatingTags = true;
    try {
      for (let i = 0; i < textNodes.length; i += 1) {
        const tn = textNodes[i];
        const cur = tn.nodeValue || '';
        let rec = rawTextMap.get(tn);

        // 检查跨节点拆分：当前节点末尾是 `[角色全名]` 且下一个非空节点以 `“`/`「`/`『` 开头
        let crossSplitMatch = null;
        const baseRaw = rec ? (cur !== rec.rendered ? cur : rec.raw) : cur;
        if (baseRaw && baseRaw.indexOf('[') >= 0) {
          const m = baseRaw.match(SP_TRAIL_PREFIX_RE);
          if (m && isLikelySpeakerBracket(m[1])) {
            for (let j = i + 1; j < textNodes.length; j += 1) {
              const nxt = textNodes[j];
              const nxtRec = rawTextMap.get(nxt);
              const nxtRaw = nxtRec ? ((nxt.nodeValue || '') !== nxtRec.rendered ? (nxt.nodeValue || '') : nxtRec.raw) : (nxt.nodeValue || '');
              if (!nxtRaw) continue;
              if (/^[ \t]*[“「『]/.test(nxtRaw)) {
                crossSplitMatch = m[0];
              }
              break;
            }
          }
        }

        if (!rec) {
          if (!cur || (!SP_TAG_DETECT_RE.test(cur) && !crossSplitMatch)) continue;
          rec = { raw: cur, rendered: cur };
          rawTextMap.set(tn, rec);
        } else if (cur !== rec.rendered) {
          rec.raw = cur;
          rec.rendered = cur;
        }

        let nextText = rec.raw;
        if (hideTags) {
          nextText = stripSpeakerMarkupForDisplay(nextText);
          if (crossSplitMatch && nextText.endsWith(crossSplitMatch)) {
            nextText = nextText.slice(0, nextText.length - crossSplitMatch.length);
          }
        }
        if (hideSoundTags) {
          nextText = stripSoundMarkupForDisplay(nextText);
        }
        if (tn.nodeValue !== nextText) {
          rec.rendered = nextText;
          tn.nodeValue = nextText;
        }
        // 纯声音标记独立成段被隐藏成空段落时，顺手收起空白占位，取消隐藏时原样恢复
        const pEl = tn.parentElement;
        if (pEl && pEl.tagName === 'P' && pEl.childNodes.length === 1) {
          const hadSound = SP_SOUND_TAG_RE.test(rec.raw);
          SP_SOUND_TAG_RE.lastIndex = 0;
          if (hideSoundTags && hadSound && !nextText.trim()) {
            pEl.style.display = 'none';
            pEl.dataset.spSoundHidden = '1';
          } else if (pEl.dataset.spSoundHidden === '1') {
            pEl.style.display = '';
            delete pEl.dataset.spSoundHidden;
          }
        }
      }
    } finally {
      spMutatingTags = false;
    }
  }

  function readRawTextFromElement(el, rawTextMap) {
    if (!el) return '';
    let out = '';
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const rec = rawTextMap.get(node);
        if (rec) {
          const cur = node.nodeValue || '';
          if (cur !== rec.rendered) {
            rec.raw = cur;
            rec.rendered = cur;
          }
          out += rec.raw;
        } else {
          out += node.nodeValue || '';
        }
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.matches && node.matches(SP_NODE_SKIP_SEL)) return;
      if (node.tagName === 'BR') {
        out += '\n';
        return;
      }
      for (let child = node.firstChild; child; child = child.nextSibling) {
        walk(child);
      }
    };
    walk(el);
    return out;
  }

  function extractRawParagraphsFromFloor(floorEl, rawTextMap) {
    if (!floorEl) return [];
    const blocks = Array.from(floorEl.querySelectorAll('p, li, blockquote, h1, h2, h3, h4'))
      .filter((b) => !b.closest(SP_NODE_SKIP_SEL));
    const paras = [];
    const seen = new Set();
    if (blocks.length) {
      for (const b of blocks) {
        if (blocks.some((other) => other !== b && other.contains(b))) continue;
        const txt = readRawTextFromElement(b, rawTextMap).trim();
        if (txt && !seen.has(txt)) {
          seen.add(txt);
          paras.push(txt);
        }
      }
    } else {
      const raw = readRawTextFromElement(floorEl, rawTextMap).trim();
      for (const line of raw.split(/\n+/)) {
        const t = line.trim();
        if (t) paras.push(t);
      }
    }
    return paras;
  }

  const SP_AUTO_PLAY_IDLE_MS = 1200;
  const SP_AUTO_PLAY_WHILE_BUSY_MS = 2600;
  const SP_AUTO_PLAY_MIN_CHARS = 15;

  function computeAutoFloorDigest(paragraphs) {
    const plain = (Array.isArray(paragraphs) ? paragraphs : [])
      .map((s) => String(s || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/\[igs-(?:char|thought):([^\[\]\r\n]+)\]/gi, (_, body) => {
          const parts = String(body || '').split('|');
          return parts.length >= 2 ? parts[parts.length - 1] : body;
        })
        .replace(/\[[^\[\]\r\n]{1,28}\][ \t]*(?=[“「『])/g, '')
        .replace(/[\s\u3000]+/g, '')
        .trim())
      .filter(Boolean)
      .join('');
    if (!plain) return '';
    return `${plain.length}|${plain.slice(0, 60)}|${plain.slice(-60)}`;
  }

  function isEligibleAutoFloorParagraphs(paragraphs) {
    const joined = (Array.isArray(paragraphs) ? paragraphs : [])
      .map((s) => String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/\[[^\]]{1,28}\][ \t]*(?=[“「『])/g, '').trim())
      .filter(Boolean)
      .join(' ');
    const chars = joined.match(/[\p{L}\p{N}]/gu) || [];
    return chars.length >= SP_AUTO_PLAY_MIN_CHARS;
  }

  function isDocumentCurrentlyGenerating(doc, liveState = null) {
    try {
      const root = doc || document;
      if (root.querySelector('button[data-testid="input-cancel-button"], button[data-testid="cancel-button"]')) {
        return true;
      }
      if (liveState && typeof liveState === 'object' && liveState.fullyIdle === false) {
        return true;
      }
      const stopCandidates = root.querySelectorAll(
        'button[aria-label="Stop"], button[aria-label="停止"], button[aria-label="停止生成"], button[title="Stop"], button[title="停止生成"]'
      );
      for (const el of stopCandidates) {
        if (!el || !el.isConnected) continue;
        if (el.closest?.('#story-platform-capsule-host, [data-sp-tts-bar="1"], [data-ag-rewrite-ignore]')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity || '1') === 0) continue;
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  function cleanLiveProseText(raw) {
    return String(raw || '')
      .replace(/<agent-embed\b[^>]*>[\s\S]*?<\/agent-embed>/gi, '')
      .replace(/<agent-embed\b[^>]*\/>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\r\n/g, '\n')
      .trim();
  }

  function readLiveAgentBundleFromDoc(doc) {
    try {
      const root = doc || document;
      const probes = [];
      const ib = root.querySelector('[data-testid="agent-input-box"]');
      if (ib) probes.push(ib);
      const cv = root.querySelector('[data-testid="conversation-view"]');
      if (cv && !probes.includes(cv)) probes.push(cv);
      for (const el of probes) {
        const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
        for (let f = key && el[key], depth = 0; f && depth < 90; f = f.return, depth += 1) {
          for (let d = f.dependencies && f.dependencies.firstContext; d; d = d.next) {
            const v = d.memoizedValue;
            if (!v || typeof v !== 'object') continue;
            const prov = v.cascadeContext?.state?.agentStateProvider || v.agentStateProvider;
            if (prov && typeof prov.getState === 'function') {
              try {
                const st = prov.getState();
                if (st && (st.contextWindowUsage || st.conversationId || typeof st.fullyIdle === 'boolean')) {
                  return { state: st, cascadeContext: v.cascadeContext || null, provider: prov };
                }
              } catch { /* ignore */ }
            }
          }
        }
      }
    } catch { /* ignore */ }
    return null;
  }

  function looksLikeStepItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.plannerResponse || item.userInput || item.modifiedResponse) return true;
    const t = String(item.type || item.kind || '').toUpperCase();
    if (t.includes('PLANNER_RESPONSE') || t.includes('USER_INPUT') || t.includes('MODEL_RESPONSE')) return true;
    if ((item.role === 'assistant' || item.role === 'user') && (typeof item.content === 'string' || typeof item.text === 'string')) return true;
    return false;
  }

  function findStepsArrayInBundle(bundle) {
    if (!bundle) return null;
    const directCandidates = [
      bundle.state?.steps,
      bundle.state?.trajectory?.steps,
      bundle.state?.cascadeTrajectory?.steps,
      bundle.state?.data?.steps,
      bundle.state?.messages,
      bundle.cascadeContext?.state?.steps,
      bundle.cascadeContext?.state?.trajectory?.steps,
    ];
    for (const arr of directCandidates) {
      if (Array.isArray(arr) && arr.length && arr.some(looksLikeStepItem)) return arr;
    }
    // 轻量广度优先兜底（深度 <= 4，最多扫描 100 节点，防环）
    const visited = new WeakSet();
    const queue = [];
    if (bundle.state && typeof bundle.state === 'object') queue.push({ obj: bundle.state, depth: 0 });
    if (bundle.cascadeContext?.state && typeof bundle.cascadeContext.state === 'object') {
      queue.push({ obj: bundle.cascadeContext.state, depth: 0 });
    }
    let scanned = 0;
    while (queue.length && scanned < 100) {
      const { obj, depth } = queue.shift();
      if (!obj || typeof obj !== 'object' || visited.has(obj)) continue;
      visited.add(obj);
      scanned += 1;
      if (Array.isArray(obj)) {
        if (obj.length && obj.some(looksLikeStepItem)) return obj;
        continue;
      }
      if (depth >= 4) continue;
      let keys;
      try { keys = Object.keys(obj); } catch { continue; }
      for (const k of keys) {
        if (k === 'parent' || k === 'return' || k === 'window' || k === 'document' || k.startsWith('__')) continue;
        let val;
        try { val = obj[k]; } catch { continue; }
        if (!val || typeof val !== 'object') continue;
        if (Array.isArray(val)) {
          if (val.length && val.some(looksLikeStepItem)) return val;
        } else {
          queue.push({ obj: val, depth: depth + 1 });
        }
      }
    }
    return null;
  }

  function extractLatestProseParagraphsFromLiveBundle(bundle) {
    const steps = findStepsArrayInBundle(bundle);
    if (!steps || !steps.length) return [];
    let lastUserIdx = -1;
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      const s = steps[i];
      if (!s || typeof s !== 'object') continue;
      const t = String(s.type || s.kind || '').toUpperCase();
      if (s.userInput || t.includes('USER_INPUT') || s.role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    const turnSteps = lastUserIdx >= 0 ? steps.slice(lastUserIdx + 1) : steps;
    const parts = [];
    for (const s of turnSteps) {
      if (!s || typeof s !== 'object') continue;
      let raw = '';
      if (s.plannerResponse && typeof s.plannerResponse === 'object') {
        raw = String(s.plannerResponse.modifiedResponse || s.plannerResponse.response || '');
      } else {
        const t = String(s.type || s.kind || '').toUpperCase();
        if (t.includes('PLANNER_RESPONSE') || t.includes('MODEL_RESPONSE') || s.role === 'assistant') {
          raw = String(s.modifiedResponse || s.response || s.content || s.text || '');
        }
      }
      const cleaned = cleanLiveProseText(raw);
      if (cleaned) parts.push(cleaned);
    }
    const joined = parts.join('\n\n').trim();
    if (!joined) return [];
    return joined.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  }

  const SP_DOCK_SHIMMER_STYLE_ID = 'sp-tts-dock-shimmer-style';

  function parseSpColor(str, fallback = [118, 141, 113]) {
    const s = String(str || '').trim();
    const m6 = /^#([0-9a-f]{6})$/i.exec(s);
    if (m6) {
      const n = parseInt(m6[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const m3 = /^#([0-9a-f]{3})$/i.exec(s);
    if (m3) {
      return [parseInt(m3[1][0] + m3[1][0], 16), parseInt(m3[1][1] + m3[1][1], 16), parseInt(m3[1][2] + m3[1][2], 16)];
    }
    const mr = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i.exec(s);
    if (mr) return [Math.round(Number(mr[1])), Math.round(Number(mr[2])), Math.round(Number(mr[3]))];
    return fallback;
  }

  function mixSpColor(a, b, ratio, fallbackA, fallbackB) {
    const [r1, g1, b1] = parseSpColor(a, fallbackA || [253, 251, 246]);
    const [r2, g2, b2] = parseSpColor(b, fallbackB || [118, 141, 113]);
    const k = Math.max(0, Math.min(1, ratio));
    return `rgb(${Math.round(r1 + (r2 - r1) * k)}, ${Math.round(g1 + (g2 - g1) * k)}, ${Math.round(b1 + (b2 - b1) * k)})`;
  }

  function spRgba(colorStr, alpha, fallback) {
    const [r, g, b] = parseSpColor(colorStr, fallback || [118, 141, 113]);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function buildSpShimmerPalette({ tone = '', base = '', fg = '', isDark = false } = {}) {
    const dark = Boolean(isDark);
    const toneColor = String(tone || '').trim() || (dark ? '#88A3B0' : '#768D71');
    const baseColor = String(base || '').trim() || (dark ? '#1E2126' : '#FDFBF6');
    const fgColor = String(fg || '').trim() || (dark ? '#ECF0F6' : '#2E2823');
    const bgColor = dark
      ? mixSpColor(baseColor, toneColor, 0.14, [30, 33, 38], [136, 163, 176])
      : mixSpColor(baseColor, toneColor, 0.08, [253, 251, 246], [118, 141, 113]);
    const bgImg = dark
      ? `linear-gradient(110deg, ${mixSpColor(baseColor, toneColor, 0.14)} 0%, ${mixSpColor(baseColor, toneColor, 0.28)} 26%, ${mixSpColor(baseColor, toneColor, 0.46)} 46%, ${mixSpColor(toneColor, '#ffffff', 0.30)} 52%, ${mixSpColor(baseColor, toneColor, 0.46)} 58%, ${mixSpColor(baseColor, toneColor, 0.28)} 76%, ${mixSpColor(baseColor, toneColor, 0.14)} 100%)`
      : `linear-gradient(110deg, ${mixSpColor(baseColor, toneColor, 0.07)} 0%, ${mixSpColor(baseColor, toneColor, 0.19)} 26%, ${mixSpColor(baseColor, toneColor, 0.33)} 46%, ${mixSpColor(baseColor, '#ffffff', 0.76)} 52%, ${mixSpColor(baseColor, toneColor, 0.33)} 58%, ${mixSpColor(baseColor, toneColor, 0.19)} 76%, ${mixSpColor(baseColor, toneColor, 0.07)} 100%)`;
    const glowA = `0 2px 10px ${spRgba(toneColor, dark ? 0.30 : 0.22)}, 0 0 0 0 ${spRgba(toneColor, 0.16)}`;
    const glowB = `0 4px 16px ${spRgba(toneColor, dark ? 0.48 : 0.38)}, 0 0 10px 1px ${spRgba(toneColor, dark ? 0.26 : 0.22)}`;
    const sig = `${dark ? 'd' : 'l'}|${toneColor}|${baseColor}|${fgColor}`;
    return { bgColor, bgImg, fgColor, glowA, glowB, sig };
  }

  function ensureDockShimmerStyleInRoot(root, palette) {
    if (!root) return;
    try {
      const p = palette || buildSpShimmerPalette();
      let st = root.getElementById ? root.getElementById(SP_DOCK_SHIMMER_STYLE_ID) : root.querySelector?.(`#${SP_DOCK_SHIMMER_STYLE_ID}`);
      if (!st) {
        st = document.createElement('style');
        st.id = SP_DOCK_SHIMMER_STYLE_ID;
        if (root === document) (document.head || document.documentElement).appendChild(st);
        else root.appendChild(st);
      }
      if (st.dataset.toneSig === p.sig) return;
      st.dataset.toneSig = p.sig;
      st.textContent = `
        @keyframes spTtsThemeFlow {
          0% { background-position:220% 50%; }
          100% { background-position:-40% 50%; }
        }
        @keyframes spTtsThemeGlow {
          0%, 100% { box-shadow:${p.glowA}; }
          50% { box-shadow:${p.glowB}; }
        }
      `;
    } catch { /* ignore */ }
  }

  function syncQrDockTtsPillInDoc(doc, { shouldShow = true, shimmer = false, isDark = false, dockLabel = '', tone = '', base = '', fg = '' } = {}) {
    try {
      const rootDoc = doc || document;
      let resolvedTone = String(tone || '').trim();
      let resolvedBase = String(base || '').trim();
      let resolvedFg = String(fg || '').trim();
      if (!resolvedTone || !resolvedBase || !resolvedFg) {
        try {
          const cs = getComputedStyle(rootDoc.documentElement);
          if (!resolvedTone) resolvedTone = cs.getPropertyValue('--sp-tts-accent').trim() || cs.getPropertyValue('--cream-accent').trim();
          if (!resolvedBase) resolvedBase = cs.getPropertyValue('--cream-popover').trim();
          if (!resolvedFg) resolvedFg = cs.getPropertyValue('--cream-strong').trim() || cs.getPropertyValue('--cream-text').trim();
        } catch { /* ignore */ }
      }
      const palette = buildSpShimmerPalette({ tone: resolvedTone, base: resolvedBase, fg: resolvedFg, isDark });
      ensureDockShimmerStyleInRoot(rootDoc, palette);
      const containers = [];
      const pushUnique = (n) => { if (n && !containers.includes(n)) containers.push(n); };
      pushUnique(rootDoc.getElementById?.('agy-cream-qr-dock'));
      pushUnique(rootDoc.getElementById?.('agy-cream-switcher-host'));
      rootDoc.querySelectorAll?.('[data-agy-qr-dock], .agy-qr-dock').forEach(pushUnique);
      if (!containers.length) return;
      const wantLbl = String(dockLabel || '').trim();
      const applyBtn = (btn) => {
        if (shouldShow) btn.style.setProperty('display', 'inline-flex', 'important');
        else btn.style.setProperty('display', 'none', 'important');
        btn.classList.toggle('sp-tts-dock-theme-shimmer', Boolean(shimmer));
        btn.classList.toggle('is-dark', Boolean(isDark));
        if (shimmer) {
          if (btn.dataset.spThemeApplied === palette.sig) return;
          if (btn.dataset.spOrigCss === undefined) {
            btn.dataset.spOrigCss = btn.getAttribute('style') || '';
          }
          btn.dataset.spThemeApplied = palette.sig;
          btn.style.setProperty('background-color', palette.bgColor, 'important');
          btn.style.setProperty('background-image', palette.bgImg, 'important');
          btn.style.setProperty('background-size', '260% 100%', 'important');
          btn.style.setProperty('color', palette.fgColor, 'important');
          btn.style.setProperty('font-weight', '600', 'important');
          btn.style.setProperty('animation', 'spTtsThemeFlow 2.7s linear infinite, spTtsThemeGlow 2.7s ease-in-out infinite', 'important');
          btn.querySelectorAll?.('span').forEach((sp) => {
            if (sp.dataset.spOrigCss === undefined) sp.dataset.spOrigCss = sp.getAttribute('style') || '';
            sp.style.setProperty('color', palette.fgColor, 'important');
          });
        } else if (btn.dataset.spOrigCss !== undefined) {
          btn.setAttribute('style', btn.dataset.spOrigCss);
          delete btn.dataset.spOrigCss;
          delete btn.dataset.spThemeApplied;
          if (!shouldShow) btn.style.setProperty('display', 'none', 'important');
          btn.querySelectorAll?.('span').forEach((sp) => {
            if (sp.dataset.spOrigCss !== undefined) {
              sp.setAttribute('style', sp.dataset.spOrigCss);
              delete sp.dataset.spOrigCss;
            }
          });
        }
      };
      for (const box of containers) {
        const searchRoots = [box];
        if (box.shadowRoot) {
          ensureDockShimmerStyleInRoot(box.shadowRoot, palette);
          searchRoots.push(box.shadowRoot);
        }
        for (const r of searchRoots) {
          const matched = new Set(
            r.querySelectorAll('button[title="语音朗读控制"], [data-qr-id="story-platform-tts"], [data-id="story-platform-tts"]')
          );
          r.querySelectorAll('button').forEach((b) => {
            const txt = String(b.textContent || '').trim();
            if ((wantLbl && txt === wantLbl) || /^(?:自动准备|自动合成|自动朗读|点此开播)/.test(txt)) {
              matched.add(b);
            }
          });
          matched.forEach(applyBtn);
        }
      }
    } catch { /* ignore */ }
  }

  // =========================================================================
  // 聊天子帧轻量挂载器（antigravity 网页端正文位于子 iframe 内）
  // =========================================================================
  if (!IS_TOP) {
    if (window.__STORY_PLATFORM_TTS_SUB_LOADED__) return;
    window.__STORY_PLATFORM_TTS_SUB_LOADED__ = true;

    const SUB_STYLE_ID = 'sp-tts-page-style';
    const SUB_CONFIG_KEY = 'story_platform_tts_config_v1';
    let subShowFloorButton = true;
    let subHideTags = true;
    let subHideSoundTags = true;
    let subAutoPlay = false;

    const subState = {
      activeFloorKey: '',
      status: 'idle',
      currentIndex: 0,
      total: 0,
      capsuleShimmer: false,
      capsuleDark: false,
      shimmerTone: '',
      shimmerBase: '',
      shimmerFg: '',
      dockLabel: '',
    };
    const subFloorIdMap = new WeakMap();
    const subFloorBarMap = new WeakMap();
    const subRawTextMap = new WeakMap();
    const subBaselineFloors = new WeakSet();
    const subAutoHandledKeys = new Set();
    let subBaselineReady = false;
    const subBootAt = Date.now();
    let subSawUserSend = false;
    let subPrevFloorsRef = [];
    let subAutoPending = null;
    let subAutoTimer = null;
    let subLiveCid = '';
    let subLiveBaselineReady = false;
    let subLiveLastDigest = '';
    let subLivePendingDigest = '';
    let subLivePendingAt = 0;
    let subSawGenerating = false;
    let subFloorSeq = 0;
    let lastReportedCount = -1;
    let subScanTimer = null;

    function applySubStoredConfig(rawVal) {
      if (!rawVal) return;
      try {
        const parsed = typeof rawVal === 'string' ? JSON.parse(rawVal) : rawVal;
        if (!parsed || typeof parsed !== 'object') return;
        if (typeof parsed.showFloorButton === 'boolean') subShowFloorButton = parsed.showFloorButton;
        else if (typeof parsed.enabled === 'boolean') subShowFloorButton = parsed.enabled;
        if (typeof parsed.hideSpeakerTags === 'boolean') subHideTags = parsed.hideSpeakerTags;
        if (typeof parsed.hideSoundTags === 'boolean') subHideSoundTags = parsed.hideSoundTags;
        if (typeof parsed.autoPlay === 'boolean') {
          const prevAuto = subAutoPlay;
          subAutoPlay = parsed.autoPlay;
          if (!prevAuto && subAutoPlay && subBaselineReady) seedSubAutoBaseline();
        }
      } catch { /* ignore */ }
    }

    try {
      const saved = typeof GM_getValue === 'function' ? GM_getValue(SUB_CONFIG_KEY, null) : null;
      applySubStoredConfig(saved);
    } catch { /* ignore */ }

    function seedSubAutoBaseline(floorsInput) {
      const floors = Array.isArray(floorsInput) ? floorsInput : findSubAiFloors();
      for (const el of floors) {
        subBaselineFloors.add(el);
        subAutoHandledKeys.add(getSubFloorKey(el));
      }
      subPrevFloorsRef = floors.slice();
      subBaselineReady = true;
      subAutoPending = null;
      clearTimeout(subAutoTimer);
    }

    function scheduleSubAutoCheck(delayMs = SP_AUTO_PLAY_IDLE_MS) {
      clearTimeout(subAutoTimer);
      subAutoTimer = setTimeout(() => {
        try { evaluateSubAutoPlay(); } catch { /* ignore */ }
      }, Math.max(250, delayMs));
    }

    function evaluateSubAutoPlay() {
      if (!subAutoPlay || !subAutoPending) return;
      const { el, fKey, lastDigest, lastParagraphs, lastChangedAt } = subAutoPending;
      if (subAutoHandledKeys.has(fKey)) {
        subAutoPending = null;
        return;
      }
      const stillConnected = Boolean(el && el.isConnected);
      let paragraphs = Array.isArray(lastParagraphs) ? lastParagraphs : [];
      let curDigest = lastDigest || '';
      if (stillConnected) {
        const freshParas = extractSubParagraphs(el);
        const freshDigest = computeAutoFloorDigest(freshParas);
        if (freshDigest) {
          paragraphs = freshParas;
          subAutoPending.lastParagraphs = freshParas.slice();
          if (freshDigest !== lastDigest) {
            subAutoPending.lastDigest = freshDigest;
            subAutoPending.lastChangedAt = Date.now();
            scheduleSubAutoCheck(SP_AUTO_PLAY_IDLE_MS);
            return;
          }
          curDigest = freshDigest;
        }
      } else {
        // 正文刚被折叠收进 Worked for 块而卸载：保留已缓存的完整正文立即放行，绝不丢弃
        if (!paragraphs.length || !isEligibleAutoFloorParagraphs(paragraphs)) {
          subAutoPending = null;
          return;
        }
      }
      const generating = isDocumentCurrentlyGenerating(document, readLiveAgentBundleFromDoc(document)?.state);
      const elapsed = Date.now() - lastChangedAt;
      if (stillConnected) {
        // 页面已退出生成态：静止 1.2s 即播；页面仍在跑 CG/行动卡等后续工具：只要正文自己已静止 2.6s 且足够长，不等 CG 直接开播
        const requiredIdle = generating ? SP_AUTO_PLAY_WHILE_BUSY_MS : SP_AUTO_PLAY_IDLE_MS;
        if (elapsed < requiredIdle) {
          scheduleSubAutoCheck(requiredIdle - elapsed + 60);
          return;
        }
      }
      subAutoPending = null;
      if (!isEligibleAutoFloorParagraphs(paragraphs)) return;
      subAutoHandledKeys.add(fKey);
      if (el) subBaselineFloors.add(el);
      try {
        window.top.postMessage({
          type: 'sp-tts-auto-play-floor',
          floorKey: fKey,
          paragraphs,
          digest: curDigest || computeAutoFloorDigest(paragraphs),
        }, '*');
      } catch { /* ignore */ }
    }

    function tickSubLiveAutoPlay() {
      const bundle = readLiveAgentBundleFromDoc(document);
      const live = bundle?.state || null;
      const cid = String(live?.conversationId || '').trim();
      if (cid && cid !== subLiveCid) {
        subLiveCid = cid;
        subLiveBaselineReady = false;
        subLiveLastDigest = '';
        subLivePendingDigest = '';
        subSawGenerating = false;
        seedSubAutoBaseline();
        notifyTopHello(findSubAiFloors().length);
      }
      const generating = isDocumentCurrentlyGenerating(document, live);
      if (generating) subSawGenerating = true;
      if (!subAutoPlay) {
        if (bundle) {
          const paras = extractLatestProseParagraphsFromLiveBundle(bundle);
          const d = computeAutoFloorDigest(paras);
          subLiveBaselineReady = true;
          subLiveLastDigest = d;
        }
        return;
      }
      if (!bundle) return;
      const paras = extractLatestProseParagraphsFromLiveBundle(bundle);
      const digest = computeAutoFloorDigest(paras);
      if (!subLiveBaselineReady) {
        subLiveBaselineReady = true;
        if (!digest) {
          subLiveLastDigest = '';
          return;
        }
        if (!subSawGenerating) {
          subLiveLastDigest = digest;
          return;
        }
      }
      if (!digest || digest === subLiveLastDigest) return;
      const now = Date.now();
      if (subLivePendingDigest !== digest) {
        subLivePendingDigest = digest;
        subLivePendingAt = now;
        return;
      }
      const needWaitMs = generating ? SP_AUTO_PLAY_WHILE_BUSY_MS : (subSawGenerating ? 450 : SP_AUTO_PLAY_IDLE_MS);
      if (now - subLivePendingAt < needWaitMs) return;
      subLiveLastDigest = digest;
      subLivePendingDigest = '';
      if (!generating) subSawGenerating = false;
      if (!isEligibleAutoFloorParagraphs(paras)) return;
      try {
        window.top.postMessage({
          type: 'sp-tts-auto-play-floor',
          floorKey: `live_${digest.slice(0, 16)}`,
          paragraphs: paras,
          digest,
        }, '*');
      } catch { /* ignore */ }
    }

    function trackSubFloorsForAutoPlay(floors) {
      if (!subBaselineReady) {
        if (!floors.length && !subSawUserSend && !subSawGenerating && (Date.now() - subBootAt) < 2500) {
          return;
        }
        seedSubAutoBaseline(floors);
        return;
      }
      const liveCid = String(readLiveAgentBundleFromDoc(document)?.state?.conversationId || '').trim();
      if (liveCid && subLiveCid && liveCid !== subLiveCid) {
        subLiveCid = liveCid;
        seedSubAutoBaseline(floors);
        return;
      }
      if (!liveCid) {
        const prevConnected = subPrevFloorsRef.filter((n) => n && n.isConnected).length;
        const switchedConversation = (subPrevFloorsRef.length > 0 && prevConnected === 0 && floors.length > 0)
          || (floors.length < subPrevFloorsRef.length && prevConnected === 0);
        if (switchedConversation) {
          seedSubAutoBaseline(floors);
          return;
        }
      }
      subPrevFloorsRef = floors.slice();
      if (!floors.length) return;
      if (!subAutoPlay) {
        for (const el of floors) subBaselineFloors.add(el);
        subAutoPending = null;
        clearTimeout(subAutoTimer);
        return;
      }
      // 倒序找最新一个未处理且不在历史基线中的楼层（绝不拉黑位于行动卡/状态卡之前的新展开正文）
      let targetEl = null;
      let targetKey = '';
      let targetDigest = '';
      let targetParas = null;
      for (let i = floors.length - 1; i >= 0; i -= 1) {
        const el = floors[i];
        const fKey = getSubFloorKey(el);
        if (subAutoHandledKeys.has(fKey) || subBaselineFloors.has(el)) continue;
        const paragraphs = extractSubParagraphs(el);
        const digest = computeAutoFloorDigest(paragraphs);
        if (!digest || !isEligibleAutoFloorParagraphs(paragraphs)) continue;
        targetEl = el;
        targetKey = fKey;
        targetDigest = digest;
        targetParas = paragraphs;
        break;
      }
      if (!targetEl) {
        // 如果之前在观察的楼层刚被折叠卸载（不在 floors 里了），立刻走 evaluateSubAutoPlay 用缓存正文收尾
        if (subAutoPending && subAutoPending.el && !subAutoPending.el.isConnected) {
          scheduleSubAutoCheck(300);
        }
        return;
      }
      if (!subAutoPending || subAutoPending.fKey !== targetKey) {
        subAutoPending = { el: targetEl, fKey: targetKey, lastDigest: targetDigest, lastParagraphs: targetParas.slice(), lastChangedAt: Date.now() };
        scheduleSubAutoCheck(SP_AUTO_PLAY_IDLE_MS);
      } else if (subAutoPending.lastDigest !== targetDigest) {
        subAutoPending.el = targetEl;
        subAutoPending.lastDigest = targetDigest;
        subAutoPending.lastParagraphs = targetParas.slice();
        subAutoPending.lastChangedAt = Date.now();
        scheduleSubAutoCheck(SP_AUTO_PLAY_IDLE_MS);
      }
    }

    function makeSubSpeakerSvg() {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M2.5 6.2H5.2L8.6 3.4V12.6L5.2 9.8H2.5V6.2Z');
      p1.setAttribute('fill', 'currentColor');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M10.8 5.5C11.6 6.2 12 7.05 12 8C12 8.95 11.6 9.8 10.8 10.5');
      p2.setAttribute('stroke', 'currentColor');
      p2.setAttribute('stroke-width', '1.4');
      p2.setAttribute('stroke-linecap', 'round');
      const p3 = document.createElementNS(ns, 'path');
      p3.setAttribute('d', 'M12.6 3.8C13.8 4.9 14.4 6.35 14.4 8C14.4 9.65 13.8 11.1 12.6 12.2');
      p3.setAttribute('stroke', 'currentColor');
      p3.setAttribute('stroke-width', '1.35');
      p3.setAttribute('stroke-linecap', 'round');
      svg.appendChild(p1);
      svg.appendChild(p2);
      svg.appendChild(p3);
      return svg;
    }

    function ensureSubStyle() {
      if (document.getElementById(SUB_STYLE_ID)) return;
      const st = document.createElement('style');
      st.id = SUB_STYLE_ID;
      st.textContent = `
        .sp-tts-floor-bar { display:flex; align-items:center; gap:6px; margin-top:8px; padding:2px 0; flex-wrap:wrap; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; user-select:none; -webkit-user-select:none; }
        .sp-tts-floor-btn { display:inline-flex; align-items:center; gap:5px; height:26px; padding:0 10px; border:0; border-radius:999px; background:var(--sp-tts-field, #E9E3D3); color:var(--sp-tts-ink-2, #353835); font:inherit; font-size:11.5px; font-weight:500; line-height:1; cursor:pointer; -webkit-tap-highlight-color:transparent; }
        .sp-tts-floor-btn:hover { background:var(--sp-tts-highlight, #E1DAC7); }
        .sp-tts-floor-btn.is-active { background:var(--sp-tts-accent, #768D71); color:var(--sp-tts-on-accent, #FFFFFF); }
        .sp-tts-floor-stop { display:inline-flex; align-items:center; justify-content:center; height:26px; padding:0 9px; border:0; border-radius:999px; background:var(--sp-tts-field, #E9E3D3); color:var(--sp-tts-ink-3, #788078); font:inherit; font-size:11.5px; cursor:pointer; }
      `;
      (document.head || document.documentElement).appendChild(st);
    }

    function applySubThemeVars(vars) {
      if (!vars || typeof vars !== 'object') return;
      const rs = document.documentElement?.style;
      if (!rs) return;
      for (const [k, v] of Object.entries(vars)) {
        if (v) rs.setProperty(k, String(v));
      }
    }

    const SUB_EXCLUDED_SEL = '[data-testid="user-message-content"], [data-testid="agent-input-box"], [data-testid="sidebar"], aside, nav, header, footer, form, details, summary, [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"], [class*="thought" i], [class*="thinking" i], [class*="tool-call" i], [class*="toolCall"], [data-ag-rewrite-ignore], #agy-cream-switcher-host, #agy-cream-qr-dock';

    function findSubAiFloors() {
      const primary = Array.from(document.querySelectorAll('[data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], .prose, [class*="markdown" i]'));
      const valid = [];
      for (const el of primary) {
        if (!el || !el.isConnected) continue;
        if (el.closest(SUB_EXCLUDED_SEL)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 18) continue;
        const text = String(el.innerText || '').trim();
        if (text.length < 12) continue;
        valid.push(el);
      }
      const deduped = valid.filter((el) => !valid.some((other) => other !== el && other.contains(el)));
      if (deduped.length) return deduped;

      // 兜底：若页面未使用 markdown/prose 类名，按含有效中文或长文本段落的直接容器聚合
      const pNodes = Array.from(document.querySelectorAll('p'));
      const containerSet = new Set();
      for (const p of pNodes) {
        if (!p.isConnected || p.closest(SUB_EXCLUDED_SEL)) continue;
        const t = String(p.innerText || '').trim();
        if (t.length < 14) continue;
        const parent = p.parentElement;
        if (!parent || parent === document.body || parent.closest(SUB_EXCLUDED_SEL)) continue;
        const rect = parent.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 20) continue;
        containerSet.add(parent);
      }
      const fallback = Array.from(containerSet);
      return fallback.filter((el) => !fallback.some((other) => other !== el && other.contains(el)));
    }

    function extractSubParagraphs(floorEl) {
      return extractRawParagraphsFromFloor(floorEl, subRawTextMap);
    }

    function syncSubQrDockTtsPill() {
      ensureSubStyle();
      syncQrDockTtsPillInDoc(document, {
        shouldShow: subShowFloorButton || subAutoPlay || Boolean(subState.capsuleShimmer),
        shimmer: Boolean(subState.capsuleShimmer),
        isDark: Boolean(subState.capsuleDark),
        dockLabel: String(subState.dockLabel || ''),
        tone: String(subState.shimmerTone || ''),
        base: String(subState.shimmerBase || ''),
        fg: String(subState.shimmerFg || ''),
      });
    }

    function getSubFloorKey(el) {
      let key = subFloorIdMap.get(el);
      if (!key) {
        key = `sub_floor_${++subFloorSeq}`;
        subFloorIdMap.set(el, key);
      }
      return key;
    }

    function measureSubDockClearance() {
      try {
        const vh = window.innerHeight || 0;
        if (!vh) return 0;
        const dock = document.getElementById('agy-cream-qr-dock') || document.querySelector('[data-agy-qr-dock], .agy-qr-dock');
        if (dock) {
          const r = dock.getBoundingClientRect();
          if (r.height > 0 && r.top > vh * 0.35 && r.top < vh) {
            return Math.round(vh - r.top);
          }
        }
        const inputs = document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]');
        let maxClearance = 0;
        for (const el of inputs) {
          const r = el.getBoundingClientRect();
          if (r.width >= 160 && r.height >= 18 && r.top > vh * 0.45 && r.top < vh) {
            const c = Math.round(vh - r.top + 48);
            if (c > maxClearance) maxClearance = c;
          }
        }
        return maxClearance;
      } catch {
        return 0;
      }
    }

    function notifyTopHello(floorCount) {
      try {
        const liveCid = subLiveCid || String(readLiveAgentBundleFromDoc(document)?.state?.conversationId || '').trim();
        window.top.postMessage({
          type: 'sp-tts-sub-hello',
          floorCount,
          dockClearance: measureSubDockClearance(),
          href: String(location.href || ''),
          cid: liveCid,
        }, '*');
      } catch { /* ignore */ }
    }

    function syncSubFloorBars() {
      syncSubQrDockTtsPill();
      const floors = findSubAiFloors();
      for (const el of floors) {
        processFloorSpeakerTags(el, subHideTags, subRawTextMap, subHideSoundTags);
      }
      trackSubFloorsForAutoPlay(floors);
      // 无论是否显示朗读按钮，都先向顶层报到，确保顶层始终握有子帧引用并能实时下发隐藏标记开关
      if (floors.length !== lastReportedCount) {
        lastReportedCount = floors.length;
        notifyTopHello(floors.length);
      }
      if (!subShowFloorButton) {
        document.querySelectorAll('[data-sp-tts-bar="1"]').forEach((n) => n.remove());
        return;
      }
      ensureSubStyle();
      for (const el of floors) {
        const fKey = getSubFloorKey(el);
        let bar = subFloorBarMap.get(el);
        if (!bar || !bar.isConnected) {
          const sibling = el.nextElementSibling;
          if (sibling && sibling.getAttribute('data-sp-tts-bar') === '1' && sibling.dataset.floorKey === fKey) {
            bar = sibling;
          } else {
            bar = document.createElement('div');
            bar.className = 'sp-tts-floor-bar';
            bar.setAttribute('data-sp-tts-bar', '1');
            bar.setAttribute('data-ag-rewrite-ignore', '1');
            bar.dataset.floorKey = fKey;
            const playBtn = document.createElement('button');
            playBtn.type = 'button';
            playBtn.className = 'sp-tts-floor-btn';
            playBtn.appendChild(makeSubSpeakerSvg());
            const lbl = document.createElement('span');
            lbl.className = 'sp-tts-floor-lbl';
            lbl.textContent = '朗读';
            playBtn.appendChild(lbl);
            playBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              subAutoHandledKeys.add(fKey);
              subBaselineFloors.add(el);
              const paragraphs = extractSubParagraphs(el);
              try {
                window.top.postMessage({ type: 'sp-tts-play-floor', floorKey: fKey, paragraphs }, '*');
              } catch { /* ignore */ }
            });
            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'sp-tts-floor-stop';
            stopBtn.textContent = '停止';
            stopBtn.hidden = true;
            stopBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              try { window.top.postMessage({ type: 'sp-tts-stop' }, '*'); } catch { /* ignore */ }
            });
            bar.appendChild(playBtn);
            bar.appendChild(stopBtn);
            const parentStyle = el.parentElement ? getComputedStyle(el.parentElement) : null;
            if (el.parentElement && parentStyle && !(parentStyle.display.includes('flex') && parentStyle.flexDirection.startsWith('row'))) {
              el.insertAdjacentElement('afterend', bar);
            } else {
              el.appendChild(bar);
            }
          }
          subFloorBarMap.set(el, bar);
        }
        const isActive = subState.activeFloorKey === fKey && subState.status !== 'idle';
        const playBtn = bar.querySelector('.sp-tts-floor-btn');
        const lbl = bar.querySelector('.sp-tts-floor-lbl');
        const stopBtn = bar.querySelector('.sp-tts-floor-stop');
        if (playBtn && lbl && stopBtn) {
          playBtn.classList.toggle('is-active', isActive);
          stopBtn.hidden = !isActive;
          if (!isActive) {
            lbl.textContent = '朗读';
          } else if (subState.status === 'preparing') {
            lbl.textContent = `准备中 ${subState.readyCount || 0}/${subState.readyTarget || subState.total}`;
          } else if (subState.status === 'loading') {
            lbl.textContent = `合成中 ${subState.currentIndex + 1}/${subState.total}`;
          } else if (subState.status === 'playing') {
            lbl.textContent = `暂停 ${subState.currentIndex + 1}/${subState.total}`;
          } else if (subState.status === 'paused') {
            lbl.textContent = `继续 ${subState.currentIndex + 1}/${subState.total}`;
          } else if (subState.status === 'ready') {
            lbl.textContent = '点此开播';
          } else if (subState.status === 'error') {
            lbl.textContent = '重试朗读';
          }
        }
      }
    }

    function scheduleSubScan(ms = 260) {
      if (spMutatingTags) return;
      clearTimeout(subScanTimer);
      subScanTimer = setTimeout(() => { try { syncSubFloorBars(); } catch { /* ignore */ } }, ms);
    }

    let lastSubMsgSig = '';
    const onSubWindowMessage = (event) => {
      const d = event?.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'sp-tts-sub-sync') {
        const sig = `${d.showFloorButton}|${d.hideSpeakerTags}|${d.hideSoundTags}|${d.autoPlay}|${d.activeFloorKey}|${d.status}|${d.currentIndex}|${d.total}|${d.readyCount}|${d.readyTarget}|${d.capsuleShimmer}|${d.capsuleDark}|${d.shimmerTone || ''}|${d.shimmerBase || ''}|${d.shimmerFg || ''}|${d.dockLabel}`;
        if (sig === lastSubMsgSig && !d.themeVars) return;
        lastSubMsgSig = sig;
        if (typeof d.showFloorButton === 'boolean') subShowFloorButton = d.showFloorButton;
        else if (typeof d.enabled === 'boolean') subShowFloorButton = d.enabled;
        if (typeof d.hideSpeakerTags === 'boolean') subHideTags = d.hideSpeakerTags;
        if (typeof d.hideSoundTags === 'boolean') subHideSoundTags = d.hideSoundTags;
        if (typeof d.autoPlay === 'boolean') {
          const prevAuto = subAutoPlay;
          subAutoPlay = d.autoPlay;
          if (!prevAuto && subAutoPlay) {
            seedSubAutoBaseline();
            subLiveBaselineReady = false;
            subSawGenerating = false;
          }
        }
        if (d.themeVars) applySubThemeVars(d.themeVars);
        subState.activeFloorKey = String(d.activeFloorKey || '');
        subState.status = String(d.status || 'idle');
        subState.currentIndex = Number(d.currentIndex || 0);
        subState.total = Number(d.total || 0);
        subState.readyCount = Number(d.readyCount || 0);
        subState.readyTarget = Number(d.readyTarget || 0);
        subState.capsuleShimmer = Boolean(d.capsuleShimmer);
        subState.capsuleDark = Boolean(d.capsuleDark);
        subState.shimmerTone = String(d.shimmerTone || '');
        subState.shimmerBase = String(d.shimmerBase || '');
        subState.shimmerFg = String(d.shimmerFg || '');
        subState.dockLabel = String(d.dockLabel || '');
        syncSubFloorBars();
        if (subState.capsuleShimmer) {
          setTimeout(() => { syncSubQrDockTtsPill(); }, 80);
          setTimeout(() => { syncSubQrDockTtsPill(); }, 300);
        }
        return;
      }
      if (d.type === 'sp-tts-sub-mark-handled') {
        if (d.floorKey) subAutoHandledKeys.add(String(d.floorKey));
        if (d.seedBaseline) seedSubAutoBaseline();
        return;
      }
      if (d.type === 'sp-tts-sub-request-latest') {
        const liveParas = extractLatestProseParagraphsFromLiveBundle(readLiveAgentBundleFromDoc(document));
        if (liveParas.length && isEligibleAutoFloorParagraphs(liveParas)) {
          const digest = computeAutoFloorDigest(liveParas);
          try { window.top.postMessage({ type: 'sp-tts-play-floor', floorKey: `live_${digest.slice(0, 16)}`, paragraphs: liveParas }, '*'); } catch { /* ignore */ }
          return;
        }
        const floors = findSubAiFloors();
        if (!floors.length) {
          try { window.top.postMessage({ type: 'sp-tts-latest-empty' }, '*'); } catch { /* ignore */ }
          return;
        }
        const latest = floors[floors.length - 1];
        const fKey = getSubFloorKey(latest);
        const paragraphs = extractSubParagraphs(latest);
        try { window.top.postMessage({ type: 'sp-tts-play-floor', floorKey: fKey, paragraphs }, '*'); } catch { /* ignore */ }
      }
    };

    window.addEventListener('message', onSubWindowMessage);
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow && unsafeWindow !== window) {
      try { unsafeWindow.addEventListener('message', onSubWindowMessage); } catch { /* ignore */ }
    }
    // 实时监听油猴本地快照变更：即使跨 iframe postMessage 被浏览器限制，切换隐藏标记/显示按钮也能瞬间生效
    try {
      if (typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(SUB_CONFIG_KEY, (_name, _oldVal, newVal) => {
          applySubStoredConfig(newVal);
          syncSubFloorBars();
        });
      }
    } catch { /* ignore */ }

    ensureSubStyle();
    syncSubFloorBars();
    notifyTopHello(findSubAiFloors().length);
    // 监听子帧内发消息操作，通知顶层记录最近发送时间戳以防新窗首轮被吞成基线
    try {
      const notifyUserSend = () => {
        subSawUserSend = true;
        if (!subBaselineReady) seedSubAutoBaseline();
        try { window.top.postMessage({ type: 'sp-tts-user-send' }, '*'); } catch { /* ignore */ }
      };
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) notifyUserSend();
      }, { capture: true, passive: true });
      document.addEventListener('pointerdown', (e) => {
        const btn = e.target?.closest?.('button');
        if (!btn) return;
        const lbl = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.textContent || ''}`;
        if (/(?:send|发送|submit)/i.test(lbl)) notifyUserSend();
      }, { capture: true, passive: true });
    } catch { /* ignore */ }
    try {
      const obs = new MutationObserver(() => {
        if (spMutatingTags) return;
        syncSubQrDockTtsPill();
        scheduleSubScan(200);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    } catch { /* ignore */ }
    [600, 1800, 4000].forEach((ms) => setTimeout(() => { syncSubFloorBars(); notifyTopHello(findSubAiFloors().length); tickSubLiveAutoPlay(); }, ms));
    setInterval(() => { syncSubFloorBars(); }, 5000);
    setInterval(() => { try { tickSubLiveAutoPlay(); } catch { /* ignore */ } }, 1000);
    return;
  }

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
    utopia: {
      mode: 'light',
      shellBg: '#FAF9F6', panel: '#F3F5FB', surface: '#F1F4FA', field: '#E7EEF9',
      highlight: '#DCE6F6', raised: '#FFFFFF', paper: '#EBF1FA',
      line: 'rgba(127, 165, 219, 0.16)', lineStrong: 'rgba(127, 165, 219, 0.30)',
      ink: '#2A3142', ink2: '#3C4354', ink3: '#7F8AA1', ink4: '#9FA9BD',
      accent: '#7FA5DB', onAccent: '#FFFFFF', knob: '#FFFFFF', danger: '#B25B78',
    },
    strawberry: {
      mode: 'light',
      shellBg: '#FFF7F8', panel: '#F6E9EB', surface: '#F8ECEE', field: '#F4E2E5',
      highlight: '#ECD5D9', raised: '#FFFBFC', paper: '#F4E2E5',
      line: 'rgba(217, 154, 163, 0.18)', lineStrong: 'rgba(217, 154, 163, 0.34)',
      ink: '#46372C', ink2: '#5C4A3D', ink3: '#9B8579', ink4: '#BEA8A2',
      accent: '#D99AA3', onAccent: '#FFFFFF', knob: '#FFFFFF', danger: '#C97E8B',
    },
  };

  const DARK_FALLBACK_THEME = {
    mode: 'dark',
    shellBg: '#16181C', panel: '#121418', surface: '#1B1E23', field: '#21252B',
    highlight: '#2A2F37', raised: '#323842', paper: '#1E2126',
    line: 'rgba(216, 224, 236, 0.08)', lineStrong: 'rgba(216, 224, 236, 0.22)',
    ink: '#ECF0F6', ink2: '#D8DEE8', ink3: '#8E97A6', ink4: '#667080',
    accent: '#88A3B0', onAccent: '#121519', knob: '#ECF0F6', danger: '#D97365',
  };

  const SKIN_STORAGE_KEY = 'story_platform_skin_pref_v1';
  const FAB_POS_KEY = 'story_platform_fab_pos_v1';
  const SKIN_ITEMS = [
    { id: 'auto', name: '跟随皮肤台', short: '自动' },
    { id: 'sage', name: '燕麦鼠尾草', short: '鼠尾草' },
    { id: 'utopia', name: '少女乌托邦', short: '乌托邦' },
    { id: 'strawberry', name: '草莓奶龙', short: '草莓' },
  ];
  const SKIN_NAME_MAP = Object.fromEntries(SKIN_ITEMS.map((x) => [x.id, x.name]));

  function isSolidCssColor(val) {
    return typeof val === 'string' && val.trim().length > 0 && !/^rgba\(/i.test(val.trim()) && val.trim() !== 'transparent';
  }

  function deriveTokensFromCreamTheme(t, id = '') {
    const isDark = t?.mode === 'dark' || t?.isDark === true;
    const base = (id && CREAM_THEMES[id]) || (isDark ? DARK_FALLBACK_THEME : CREAM_THEMES.sage);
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
      tone: (isSolidCssColor(t.dot) && t.dot) || t.accent || base.accent,
      popover: (isSolidCssColor(t.popover) && t.popover) || raised,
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

  // =========================================================================
  // 在线语音朗读（TTS）配置存储与核心内核
  // =========================================================================
  const TTS_CONFIG_KEY = 'story_platform_tts_config_v1';
  const TTS_VOICES_KEY = 'story_platform_tts_voices_v1';
  const TTS_GENDER_MAP_KEY = 'story_platform_tts_voice_genders_v1';
  const TTS_NOTES_MAP_KEY = 'story_platform_tts_voice_notes_v1';
  const TTS_PRESET_TAGS = ['活泼', '沉稳', '温柔', '御姐', '清冷', '磁性', '爽朗', '少年', '知性', '低沉', '干练', '俏皮'];
  const TTS_AUDIO_CACHE_NAME = 'story-platform-tts-audio-v1';
  const TTS_SPEED_STEPS = [0.85, 0.95, 1.0, 1.1, 1.2, 1.3];
  const TTS_DEFAULT_CONFIG = Object.freeze({
    showFloorButton: true,
    markupEnabled: false,
    defaultNewSaveMarkupEnabled: false,
    markupEnabledBySave: {},
    enabled: false,
    defaultNewSaveEnabled: false,
    enabledBySave: {},
    hideSpeakerTags: true,
    baseUrl: '',
    panelUrl: '',
    apiFormat: 'fish',
    apiKey: '',
    responseFormat: 'mp3',
    readMode: 'dialogue', // 'dialogue' | 'full'
    scope: 'all', // 'all' | 'dialogue'
    bufferMode: 'buffer', // 'stream' | 'buffer' | 'full'
    bufferCount: 3, // 2~5
    autoPlay: false,
    readUserDialogue: true,
    speed: 1.0,
    maxSegmentChars: 75,
    narratorVoice: '',
    defaultDialogueVoice: '',
    userCharacterName: '',
    userVoice: '',
    characterVoices: {},
    lexicon: '',
    cacheMax: 300,
    soundCueEnabled: false,
    defaultNewSaveSoundCueEnabled: false,
    soundCueEnabledBySave: {},
    hideSoundTags: true,
    sfxEnabled: true,
    sfxVolume: 0.8,
    ambientEnabled: true,
    ambientVolume: 0.4,
    bgmEnabled: true,
    bgmVolume: 0.45,
    bgmAfterTurn: 'fade',
    bgmPack: 'modern',
    bgmPackBySave: {},
    bgmSupplementPacks: [],
    voiceFilterEnabled: true,
  });

  function readStorageJson(key, fallback) {
    let raw = null;
    try { if (typeof GM_getValue === 'function') raw = GM_getValue(key, null); } catch { /* ignore */ }
    if (raw === null || raw === undefined || raw === '') {
      try { raw = localStorage.getItem(key); } catch { /* ignore */ }
    }
    if (!raw) return fallback;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(String(raw)); } catch { return fallback; }
  }

  function writeStorageJson(key, value) {
    const str = JSON.stringify(value);
    try { if (typeof GM_setValue === 'function') GM_setValue(key, str); } catch { /* ignore */ }
    try { localStorage.setItem(key, str); } catch { /* ignore */ }
  }

  function normalizeTtsConfig(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const speedNum = Number(src.speed);
    const maxSeg = Number(src.maxSegmentChars);
    const cacheMax = Number(src.cacheMax);
    const charVoices = {};
    if (src.characterVoices && typeof src.characterVoices === 'object') {
      for (const [name, item] of Object.entries(src.characterVoices)) {
        const cleanName = String(name || '').trim();
        if (!cleanName) continue;
        if (typeof item === 'string') {
          charVoices[cleanName] = { voiceId: item.trim(), aliases: [] };
        } else if (item && typeof item === 'object') {
          const aliases = Array.isArray(item.aliases)
            ? item.aliases.map((x) => String(x || '').trim()).filter(Boolean)
            : String(item.aliases || '').split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
          charVoices[cleanName] = {
            voiceId: String(item.voiceId || '').trim(),
            aliases: Array.from(new Set(aliases)),
          };
        }
      }
    }
    const bufCnt = Number(src.bufferCount);
    const markupEnabledBySave = {};
    const rawSaveMap = (src.markupEnabledBySave && typeof src.markupEnabledBySave === 'object')
      ? src.markupEnabledBySave
      : ((src.enabledBySave && typeof src.enabledBySave === 'object') ? src.enabledBySave : {});
    for (const [k, v] of Object.entries(rawSaveMap)) {
      const ck = String(k || '').trim();
      if (ck && typeof v === 'boolean') markupEnabledBySave[ck] = v;
    }
    const defaultNewSaveMarkupEnabled = typeof src.defaultNewSaveMarkupEnabled === 'boolean'
      ? src.defaultNewSaveMarkupEnabled
      : (src.defaultNewSaveEnabled === true);
    const markupEnabled = typeof src.markupEnabled === 'boolean'
      ? src.markupEnabled
      : (src.enabled === true);
    const showFloorButton = typeof src.showFloorButton === 'boolean' ? src.showFloorButton : true;
    const readMode = src.readMode === 'full' ? 'full' : 'dialogue';
    const bufferMode = ['stream', 'buffer', 'full'].includes(src.bufferMode) ? src.bufferMode : 'buffer';
    const clamp01 = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, Number(n.toFixed(2)))) : fb;
    };
    const validPacks = new Set(['modern', 'ancient', 'magic', 'japanese', 'all']);
    const validSinglePacks = new Set(['modern', 'ancient', 'magic', 'japanese']);
    const soundCueEnabledBySave = {};
    if (src.soundCueEnabledBySave && typeof src.soundCueEnabledBySave === 'object') {
      for (const [k, v] of Object.entries(src.soundCueEnabledBySave)) {
        const ck = String(k || '').trim();
        if (ck && typeof v === 'boolean') soundCueEnabledBySave[ck] = v;
      }
    }
    const bgmPackBySave = {};
    if (src.bgmPackBySave && typeof src.bgmPackBySave === 'object') {
      for (const [k, v] of Object.entries(src.bgmPackBySave)) {
        const ck = String(k || '').trim();
        const pv = String(v || '').trim();
        if (ck && validPacks.has(pv)) bgmPackBySave[ck] = pv;
      }
    }
    const bgmSupplementPacks = Array.isArray(src.bgmSupplementPacks)
      ? Array.from(new Set(src.bgmSupplementPacks.map((x) => String(x || '').trim()).filter((x) => validSinglePacks.has(x))))
      : [];
    const bgmPack = validPacks.has(String(src.bgmPack || '').trim()) ? String(src.bgmPack).trim() : 'modern';
    return {
      showFloorButton,
      markupEnabled,
      defaultNewSaveMarkupEnabled,
      markupEnabledBySave,
      enabled: markupEnabled,
      defaultNewSaveEnabled: defaultNewSaveMarkupEnabled,
      enabledBySave: { ...markupEnabledBySave },
      hideSpeakerTags: src.hideSpeakerTags !== false,
      baseUrl: String(src.baseUrl || '').trim().replace(/\/+$/, ''),
      panelUrl: String(src.panelUrl || '').trim(),
      apiFormat: src.apiFormat === 'openai' ? 'openai' : 'fish',
      apiKey: String(src.apiKey || '').trim(),
      responseFormat: src.responseFormat === 'wav' ? 'wav' : 'mp3',
      readMode,
      scope: src.scope === 'dialogue' ? 'dialogue' : 'all',
      bufferMode,
      bufferCount: Number.isFinite(bufCnt) ? Math.max(2, Math.min(5, Math.round(bufCnt))) : 3,
      autoPlay: Boolean(src.autoPlay),
      readUserDialogue: src.readUserDialogue !== false,
      speed: Number.isFinite(speedNum) ? Math.max(0.7, Math.min(1.6, Number(speedNum.toFixed(2)))) : 1.0,
      maxSegmentChars: Number.isFinite(maxSeg) ? Math.max(30, Math.min(200, Math.round(maxSeg))) : 75,
      narratorVoice: String(src.narratorVoice ?? TTS_DEFAULT_CONFIG.narratorVoice).trim(),
      defaultDialogueVoice: String(src.defaultDialogueVoice || '').trim(),
      userCharacterName: String(src.userCharacterName || '').trim(),
      userVoice: String(src.userVoice || '').trim(),
      characterVoices: charVoices,
      lexicon: String(src.lexicon || ''),
      cacheMax: Number.isFinite(cacheMax) ? Math.max(20, Math.min(1000, Math.round(cacheMax))) : 300,
      soundCueEnabled: src.soundCueEnabled === true,
      defaultNewSaveSoundCueEnabled: src.defaultNewSaveSoundCueEnabled === true,
      soundCueEnabledBySave,
      hideSoundTags: src.hideSoundTags !== false,
      sfxEnabled: src.sfxEnabled !== false,
      sfxVolume: clamp01(src.sfxVolume, 0.8),
      ambientEnabled: src.ambientEnabled !== false,
      ambientVolume: clamp01(src.ambientVolume, 0.4),
      bgmEnabled: src.bgmEnabled !== false,
      bgmVolume: clamp01(src.bgmVolume, 0.45),
      bgmAfterTurn: src.bgmAfterTurn === 'keep' ? 'keep' : 'fade',
      bgmPack,
      bgmPackBySave,
      bgmSupplementPacks,
      voiceFilterEnabled: src.voiceFilterEnabled !== false,
    };
  }

  function loadTtsConfig() {
    return normalizeTtsConfig(readStorageJson(TTS_CONFIG_KEY, TTS_DEFAULT_CONFIG));
  }

  const TTS_LEGACY_MIGRATED_KEY = 'story_platform_tts_migrated_v1';
  let ttsMigratingLegacy = false;

  function hasMeaningfulTtsData(cfg, genders) {
    if (!cfg || typeof cfg !== 'object') return false;
    if (cfg.baseUrl || cfg.panelUrl || cfg.apiKey || cfg.narratorVoice || cfg.defaultDialogueVoice || cfg.userCharacterName || cfg.userVoice || cfg.lexicon) {
      return true;
    }
    if (cfg.characterVoices && Object.keys(cfg.characterVoices).length > 0) return true;
    if (genders && Object.keys(genders).length > 0) return true;
    return false;
  }

  function writeTtsReadonlySnapshot(snap) {
    if (!snap || typeof snap !== 'object') return;
    if (snap.config) writeStorageJson(TTS_CONFIG_KEY, normalizeTtsConfig(snap.config));
    if (snap.voiceGenders && typeof snap.voiceGenders === 'object') writeStorageJson(TTS_GENDER_MAP_KEY, snap.voiceGenders);
    if (snap.voiceNotes && typeof snap.voiceNotes === 'object') writeStorageJson(TTS_NOTES_MAP_KEY, snap.voiceNotes);
    if (Array.isArray(snap.voices)) writeStorageJson(TTS_VOICES_KEY, snap.voices);
  }

  function applyDesktopTtsSnapshot(remoteTts) {
    if (!remoteTts || typeof remoteTts !== 'object') return;
    const remoteTs = Number(remoteTts.updatedAt || 0);
    const alreadyMigrated = Boolean(readStorageJson(TTS_LEGACY_MIGRATED_KEY, false));

    // 首次升级迁移：若电脑插件尚无语音配置，而旧版油猴本地已有配置，自动迁入电脑插件唯一数据源一次
    if (remoteTs === 0 && !alreadyMigrated && !ttsMigratingLegacy && state.bridgeWin && hasMeaningfulTtsData(ttsState.config, ttsState.voiceGenders)) {
      ttsMigratingLegacy = true;
      const legacyPatch = { ...ttsState.config };
      delete legacyPatch.enabled;
      sendBridgeAction('saveTtsConfig', {
        saveName: state.data?.activeSave || '',
        patch: legacyPatch,
        voiceGenders: { ...(ttsState.voiceGenders || {}) },
      }, 10000).then((res) => {
        writeStorageJson(TTS_LEGACY_MIGRATED_KEY, true);
        if (res?.tts) applyDesktopTtsSnapshot(res.tts);
      }).catch(() => {}).finally(() => {
        ttsMigratingLegacy = false;
      });
      return;
    }

    if (remoteTs > 0 && !alreadyMigrated) {
      writeStorageJson(TTS_LEGACY_MIGRATED_KEY, true);
    }

    // 单一数据源：始终以电脑故事月台插件返回的配置为准，只做单向只读快照供楼层朗读按钮使用
    const prevAutoPlay = Boolean(ttsState.config.autoPlay);
    const nextCfg = normalizeTtsConfig(remoteTts.config || TTS_DEFAULT_CONFIG);
    const cfgChanged = JSON.stringify(nextCfg) !== JSON.stringify(ttsState.config);
    ttsState.config = nextCfg;
    if (!prevAutoPlay && nextCfg.autoPlay) {
      if (topBaselineReady) seedTopAutoBaseline();
      notifySubframeMarkHandled('', true);
      resetBridgeAutoBaseline();
      pollBridgeLatestTurnForAutoPlay();
    }
    if (remoteTts.globalCharacterVoices && typeof remoteTts.globalCharacterVoices === 'object') {
      ttsState.globalCharacterVoices = { ...remoteTts.globalCharacterVoices };
    }
    if (remoteTts.cardCharacterVoices && typeof remoteTts.cardCharacterVoices === 'object') {
      ttsState.cardCharacterVoices = { ...remoteTts.cardCharacterVoices };
    }
    if (remoteTts.charVoiceScopes && typeof remoteTts.charVoiceScopes === 'object') {
      ttsState.charVoiceScopes = { ...remoteTts.charVoiceScopes };
    }
    if (remoteTts.voiceGenders && typeof remoteTts.voiceGenders === 'object') {
      ttsState.voiceGenders = { ...remoteTts.voiceGenders };
    }
    if (remoteTts.voiceNotes && typeof remoteTts.voiceNotes === 'object') {
      ttsState.voiceNotes = { ...remoteTts.voiceNotes };
    }
    if (Array.isArray(remoteTts.voices)) {
      ttsState.voices = remoteTts.voices;
    }
    if (typeof remoteTts.cacheCount === 'number') {
      ttsState.cacheCount = remoteTts.cacheCount;
    }
    writeTtsReadonlySnapshot({
      config: ttsState.config,
      voiceGenders: ttsState.voiceGenders,
      voiceNotes: ttsState.voiceNotes,
      voices: ttsState.voices,
    });
    if (ttsAudioEl) {
      try { ttsAudioEl.playbackRate = ttsState.config.speed; } catch { /* ignore */ }
    }
    if (typeof syncAudioEngineWithConfig === 'function') {
      try { syncAudioEngineWithConfig(); } catch { /* ignore */ }
    }
    if (state.bridgeWin && !audioState.catalogLoaded && !audioState.catalogLoading) {
      refreshAudioCatalog({ silent: true });
    }
    if (cfgChanged) {
      syncTtsFloorButtons();
      renderTtsMiniPlayer();
    }
  }

  const SP_LOCAL_ALLOWED_KEYS = new Set([
    'autoPlay', 'hideSoundTags', 'sfxEnabled', 'sfxVolume',
    'ambientEnabled', 'ambientVolume', 'bgmEnabled', 'bgmVolume',
    'bgmAfterTurn', 'bgmPack', 'voiceFilterEnabled',
  ]);

  function saveTtsConfig(patch, opts = {}) {
    const keys = Object.keys(patch || {});
    const isLocalAllowedOnly = !opts?.charVoiceOp && keys.length > 0 && keys.every((k) => SP_LOCAL_ALLOWED_KEYS.has(k));
    if (!state.bridgeWin && !isLocalAllowedOnly) {
      showToast('请先打开一次故事月台侧栏');
      return ttsState.config;
    }
    const optimistic = normalizeTtsConfig({ ...ttsState.config, ...(patch || {}) });
    ttsState.config = optimistic;
    // 立刻写入只读快照，触发子 iframe 的 GM_addValueChangeListener，确保隐藏标记/显示按钮/自动朗读即时生效
    writeTtsReadonlySnapshot({ config: optimistic });
    if (ttsAudioEl) {
      try { ttsAudioEl.playbackRate = optimistic.speed; } catch { /* ignore */ }
    }
    if (typeof syncAudioEngineWithConfig === 'function') {
      try { syncAudioEngineWithConfig(); } catch { /* ignore */ }
    }
    syncTtsFloorButtons();
    renderTtsMiniPlayer();
    if (!state.bridgeWin) {
      return optimistic;
    }
    sendBridgeAction('saveTtsConfig', {
      saveName: state.data?.activeSave || '',
      patch: patch || {},
      ...(opts?.charVoiceOp ? { charVoiceOp: opts.charVoiceOp } : {}),
    }, 10000)
      .then((res) => {
        if (res?.tts) {
          applyDesktopTtsSnapshot(res.tts);
          if (state.data) state.data = { ...state.data, tts: res.tts };
          if (state.open && state.module === 'tts') renderDrawer();
        }
      })
      .catch((err) => {
        showToast(err?.message || '保存语音设置失败');
      });
    return optimistic;
  }

  function loadCachedTtsVoices() {
    const saved = readStorageJson(TTS_VOICES_KEY, []);
    return Array.isArray(saved) ? saved : [];
  }

  const ttsState = {
    config: loadTtsConfig(),
    globalCharacterVoices: {},
    cardCharacterVoices: {},
    charVoiceScopes: {},
    roleScopeFilter: 'all', // 'all' | 'card' | 'global'
    voices: loadCachedTtsVoices(),
    voiceGenders: readStorageJson(TTS_GENDER_MAP_KEY, {}),
    voiceNotes: readStorageJson(TTS_NOTES_MAP_KEY, {}),
    voicesLoading: false,
    voicesError: '',
    voiceTierFilter: 'all', // 'all' | 'private' | 'public'
    voiceGenderFilter: 'all', // 'all' | 'f' | 'm' | 'n' | 'u'
    voiceLangFilter: 'all',
    voiceTagFilter: '',
    voiceSearch: '',
    pickerSearch: '',
    showPreviewInput: false,
    pickerTarget: null, // { kind, title, emptyLabel, currentVal, charName, charScope }
    genderDialogVoiceId: '',
    tagDialogVoiceId: '',
    tagDraft: { presetTags: [], customText: '', note: '' },
    newCharDraft: { name: '', aliases: '', scope: 'card', voiceId: '' },
    previewText: '晚上好，外面的雨刚停，先把茶喝了吧。',
    previewingVoiceId: '',
    probeResult: null,
    cacheCount: null,
    // 播放与单路蓄水会话状态
    sessionId: 0,
    status: 'idle', // 'idle' | 'preparing' | 'loading' | 'playing' | 'paused' | 'ready' | 'error'
    isAutoSession: false,
    errorText: '',
    floorEl: null,
    floorKey: '',
    segments: [],
    currentIndex: -1,
    readyCount: 0,
    readyTarget: 1,
    playlistOpen: false,
    editingSegIdx: -1,
    creatingVoiceChar: false,
    subframeFloorCount: 0,
    panelOpen: false,
    dockClearance: 146,
  };

  let ttsSubframeWin = null;
  let lastTtsDockActionTs = 0;
  let ttsFabBtn = null;

  let ttsAudioEl = null;
  let ttsActiveBlobUrl = '';
  let ttsMemCache = new Map();
  let ttsSynthChain = Promise.resolve();
  let ttsFloorSeq = 0;
  const ttsFloorIdMap = new WeakMap();
  const ttsFloorBarMap = new WeakMap();
  const ttsRawTextMap = new WeakMap();
  const ttsPrefetchTasks = new Map();
  const topBaselineFloors = new WeakSet();
  const autoHandledFloorKeys = new Set();
  const autoHandledDigests = new Set();
  let topBaselineReady = false;
  let topPrevFloorsRef = [];
  let topAutoPending = null;
  let topAutoTimer = null;
  let queuedAutoFloor = null;
  let ttsSubframeHref = '';
  let ttsSubframeCid = '';
  let bridgeAutoScope = '';
  let bridgeAutoBaselineReady = false;
  let bridgeAutoLastDigest = '';
  let bridgeAutoPollInFlight = false;
  let lastUserSendTs = 0;

  function makeSpeakerSvg(size = 13) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M2.5 6.2H5.2L8.6 3.4V12.6L5.2 9.8H2.5V6.2Z');
    p1.setAttribute('fill', 'currentColor');
    const p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M10.8 5.5C11.6 6.2 12 7.05 12 8C12 8.95 11.6 9.8 10.8 10.5');
    p2.setAttribute('stroke', 'currentColor');
    p2.setAttribute('stroke-width', '1.4');
    p2.setAttribute('stroke-linecap', 'round');
    const p3 = document.createElementNS(ns, 'path');
    p3.setAttribute('d', 'M12.6 3.8C13.8 4.9 14.4 6.35 14.4 8C14.4 9.65 13.8 11.1 12.6 12.2');
    p3.setAttribute('stroke', 'currentColor');
    p3.setAttribute('stroke-width', '1.35');
    p3.setAttribute('stroke-linecap', 'round');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
    return svg;
  }

  function makeTtsHash(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
  }

  function parseLexiconRules(rawText) {
    const rules = [];
    for (const line of String(rawText || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.search(/[=＝:：]/);
      if (idx <= 0) continue;
      const from = trimmed.slice(0, idx).trim();
      const to = trimmed.slice(idx + 1).trim();
      if (from && to && from !== to) rules.push([from, to]);
    }
    rules.sort((a, b) => b[0].length - a[0].length);
    return rules;
  }

  function applyTtsLexicon(text) {
    let out = String(text || '');
    const rules = parseLexiconRules(ttsState.config.lexicon);
    for (const [from, to] of rules) {
      out = out.split(from).join(to);
    }
    return out;
  }

  function buildTtsCacheKey(text, voiceId) {
    const cfg = ttsState.config;
    const raw = `${cfg.apiFormat}|${cfg.baseUrl}|${voiceId}|${cfg.responseFormat}|${text}`;
    return `https://sp-tts.local/audio/${makeTtsHash(raw)}.${cfg.responseFormat}`;
  }

  async function readTtsCacheBlob(cacheKey) {
    if (ttsMemCache.has(cacheKey)) {
      const b = ttsMemCache.get(cacheKey);
      ttsMemCache.delete(cacheKey);
      ttsMemCache.set(cacheKey, b);
      return b;
    }
    if (typeof caches === 'undefined') return null;
    try {
      const cache = await caches.open(TTS_AUDIO_CACHE_NAME);
      const res = await cache.match(cacheKey);
      if (!res) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;
      ttsMemCache.set(cacheKey, blob);
      if (ttsMemCache.size > 50) {
        const firstKey = ttsMemCache.keys().next().value;
        ttsMemCache.delete(firstKey);
      }
      return blob;
    } catch {
      return null;
    }
  }

  async function writeTtsCacheBlob(cacheKey, blob) {
    if (!blob || blob.size === 0) return;
    ttsMemCache.set(cacheKey, blob);
    if (ttsMemCache.size > 50) {
      const firstKey = ttsMemCache.keys().next().value;
      ttsMemCache.delete(firstKey);
    }
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(TTS_AUDIO_CACHE_NAME);
      await cache.put(cacheKey, new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mpeg' } }));
      const keys = await cache.keys();
      ttsState.cacheCount = keys.length;
      const limit = Math.max(20, Number(ttsState.config.cacheMax || 300));
      if (keys.length > limit) {
        const over = keys.length - limit;
        for (let i = 0; i < over; i += 1) {
          await cache.delete(keys[i]);
        }
        ttsState.cacheCount = limit;
      }
    } catch { /* ignore */ }
  }

  async function refreshTtsCacheCount() {
    if (typeof caches === 'undefined') { ttsState.cacheCount = 0; return 0; }
    try {
      const cache = await caches.open(TTS_AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      ttsState.cacheCount = keys.length;
      return keys.length;
    } catch {
      ttsState.cacheCount = 0;
      return 0;
    }
  }

  async function clearTtsAudioCache() {
    ttsMemCache.clear();
    if (typeof caches !== 'undefined') {
      try { await caches.delete(TTS_AUDIO_CACHE_NAME); } catch { /* ignore */ }
    }
    ttsState.cacheCount = 0;
  }

  function detectVoiceIsPrivate(v, tags) {
    if (!v || typeof v !== 'object') return false;
    if (v.isPrivate === true || v.is_private === true || v.private === true) return true;
    const vis = String(v.visibility || v.tier || v.scope || v.source || '').trim().toLowerCase();
    if (vis === 'private' || vis === 'personal' || vis === 'user' || vis === 'custom') return true;
    if (vis && vis !== 'public' && vis !== 'global') return true;
    const lowerTags = (tags || []).map((x) => String(x || '').toLowerCase());
    if (lowerTags.some((t) => t === 'private' || t === 'personal' || t === 'custom' || t === '私有')) return true;
    const authorId = String(v.author?._id || v.author?.id || '').trim().toLowerCase();
    if (authorId && authorId !== 'local' && authorId !== 'public' && authorId !== 'system') return true;
    return false;
  }

  function detectVoiceGender(v, tags) {
    if (!v || typeof v !== 'object') return 'u';
    const rawG = String(v.gender || v.sex || '').trim().toLowerCase();
    if (rawG === 'f' || rawG === 'female' || rawG === 'woman' || rawG === '女' || rawG === '女声') return 'f';
    if (rawG === 'm' || rawG === 'male' || rawG === 'man' || rawG === '男' || rawG === '男声') return 'm';
    if (rawG === 'n' || rawG === 'neutral' || rawG === 'androgynous' || rawG === '中性') return 'n';
    const lowerTags = (tags || []).map((x) => String(x || '').toLowerCase());
    if (lowerTags.some((t) => t === 'female' || t === 'woman' || t === 'girl' || t === '女' || t === '女声')) return 'f';
    if (lowerTags.some((t) => t === 'male' || t === 'man' || t === 'boy' || t === '男' || t === '男声')) return 'm';
    if (lowerTags.some((t) => t === 'neutral' || t === 'androgynous' || t === '中性')) return 'n';
    const text = `${v.title || v.name || ''} ${v.description || ''}`;
    if (/中性|雌雄莫辨|电子音|机械音/.test(text)) return 'n';
    // 女声特征优先匹配，避免“雷电将军+御姐”“大叔系前辈少女”误判为男声
    if (/女声|少女|御姐|女王|大小姐|大姐姐|萝莉|女神|公主|魔女|女仆|姐妹|学姐|学妹|钉宫|甜美|清甜/.test(text)) return 'f';
    if (/男声|少年|男管|绅士|青年男|大叔|将军|审判官|王者|魔术师|武士|帝君|硬汉|低沉磁性/.test(text)) return 'm';
    return 'u';
  }

  function getEffectiveVoiceGender(v) {
    if (!v || !v.id) return 'u';
    const manual = ttsState.voiceGenders?.[v.id];
    if (manual === 'f' || manual === 'm' || manual === 'n' || manual === 'u') return manual;
    if (v.gender === 'f' || v.gender === 'm' || v.gender === 'n') return v.gender;
    return detectVoiceGender(v, v.tags);
  }

  function formatVoiceGenderLabel(g) {
    if (g === 'f') return '女声';
    if (g === 'm') return '男声';
    if (g === 'n') return '中性';
    return '未标';
  }

  function setVoiceGender(voiceId, g) {
    if (!voiceId) return 'u';
    if (!state.bridgeWin) {
      showToast('请先打开一次故事月台侧栏');
      return getEffectiveVoiceGender({ id: voiceId });
    }
    const next = ['f', 'm', 'n', 'u'].includes(g) ? g : 'u';
    ttsState.voiceGenders = { ...(ttsState.voiceGenders || {}), [voiceId]: next };
    sendBridgeAction('saveTtsConfig', {
      saveName: state.data?.activeSave || '',
      voiceGenders: { [voiceId]: next },
    }, 10000)
      .then((res) => {
        if (res?.tts) {
          applyDesktopTtsSnapshot(res.tts);
          if (state.data) state.data = { ...state.data, tts: res.tts };
        }
      })
      .catch((err) => showToast(err?.message || '保存性别失败'));
    return next;
  }

  function getVoiceNoteEntry(voiceId) {
    const raw = ttsState.voiceNotes?.[voiceId];
    if (!raw || typeof raw !== 'object') return { tags: [], note: '' };
    const tags = Array.isArray(raw.tags) ? raw.tags.map((x) => String(x || '').trim()).filter(Boolean) : [];
    const note = String(raw.note || '').trim();
    return { tags, note };
  }

  function collectUsedVoiceTags() {
    const set = new Set();
    for (const v of (ttsState.voices || [])) {
      const entry = getVoiceNoteEntry(v.id);
      for (const t of entry.tags) set.add(t);
    }
    return Array.from(set);
  }

  function matchesVoiceQuery(v, qText) {
    if (!qText) return true;
    const entry = getVoiceNoteEntry(v.id);
    const hay = `${v.id} ${v.title} ${v.description} ${(v.tags || []).join(' ')} ${entry.tags.join(' ')} ${entry.note}`.toLowerCase();
    return hay.includes(qText);
  }

  function setVoiceNote(voiceId, entry) {
    if (!voiceId) return false;
    if (!state.bridgeWin) {
      showToast('请先打开一次故事月台侧栏');
      return false;
    }
    const cleanTags = Array.isArray(entry?.tags)
      ? Array.from(new Set(entry.tags.map((x) => String(x || '').trim().slice(0, 20)).filter(Boolean))).slice(0, 16)
      : [];
    const cleanNote = String(entry?.note || '').trim().slice(0, 120);
    const payloadVal = (cleanTags.length || cleanNote) ? { tags: cleanTags, note: cleanNote } : null;
    const nextNotes = { ...(ttsState.voiceNotes || {}) };
    if (payloadVal) nextNotes[voiceId] = payloadVal;
    else delete nextNotes[voiceId];
    ttsState.voiceNotes = nextNotes;
    writeTtsReadonlySnapshot({ voiceNotes: nextNotes });
    sendBridgeAction('saveTtsConfig', {
      saveName: state.data?.activeSave || '',
      voiceNotes: { [voiceId]: payloadVal },
    }, 10000)
      .then((res) => {
        if (res?.tts) {
          applyDesktopTtsSnapshot(res.tts);
          if (state.data) state.data = { ...state.data, tts: res.tts };
        }
      })
      .catch((err) => showToast(err?.message || '保存标签失败'));
    return true;
  }

  function normalizeVoiceList(raw) {
    let arr = [];
    if (Array.isArray(raw)) {
      arr = raw;
    } else if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.private) || Array.isArray(raw.public)) {
        const priv = (raw.private || []).map((x) => ({ ...(x || {}), visibility: 'private' }));
        const pub = (raw.public || []).map((x) => ({ ...(x || {}), visibility: x?.visibility || 'public' }));
        arr = [...priv, ...pub];
      } else {
        arr = Array.isArray(raw.voices) ? raw.voices : (Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.data) ? raw.data : []));
      }
    }
    const seen = new Set();
    const privOut = [];
    const pubOut = [];
    for (const v of arr) {
      const id = String(v?.id || v?._id || v?.voice_id || v?.reference_id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const title = String(v?.title || v?.name || v?.display_name || id).trim();
      const description = String(v?.description || '').trim();
      const languages = Array.isArray(v?.languages)
        ? v.languages.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const tags = Array.isArray(v?.tags)
        ? v.tags.map((x) => String(x || '').trim()).filter(Boolean)
        : [];
      const isPrivate = detectVoiceIsPrivate(v, tags);
      const gender = detectVoiceGender(v, tags);
      const item = { id, title, description, languages, tags, isPrivate, gender };
      if (isPrivate) privOut.push(item);
      else pubOut.push(item);
    }
    return [...privOut, ...pubOut];
  }

  async function fetchTtsVoices({ silent = false } = {}) {
    const cfg = ttsState.config;
    const base = String(cfg.baseUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
      ttsState.voicesLoading = false;
      ttsState.voicesError = silent ? '' : '请先在「连接」页填写语音服务地址';
      if (!silent && state.open && state.module === 'tts') renderDrawer();
      if (!silent) throw new Error('请先在「连接」页填写语音服务地址');
      return [];
    }
    ttsState.voicesLoading = true;
    ttsState.voicesError = '';
    if (!silent && state.open && state.module === 'tts') renderDrawer();
    try {
      if (state.bridgeWin) {
        const res = await sendBridgeAction('fetchTtsVoices', {
          saveName: state.data?.activeSave || '',
          baseUrl: base,
          apiKey: cfg.apiKey,
        }, 20000);
        if (!res?.ok) throw new Error(res?.error || '拉取声音库失败');
        if (res.tts) {
          applyDesktopTtsSnapshot(res.tts);
          if (state.data) state.data = { ...state.data, tts: res.tts };
        }
        const list = Array.isArray(res.voices) ? res.voices : ttsState.voices;
        ttsState.voicesLoading = false;
        ttsState.voicesError = '';
        if (!ttsState.config.narratorVoice && list.length) {
          const preferred = list.find((x) => (x.languages || []).includes('zh')) || list[0];
          if (preferred) saveTtsConfig({ narratorVoice: preferred.id });
        }
        if (state.open && state.module === 'tts') renderDrawer();
        return list;
      }
      const headers = {};
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
      let res;
      try {
        res = await fetch(`${base}/v1/voices`, { method: 'GET', headers, signal: ctrl?.signal });
        if (!res.ok && res.status === 404) {
          res = await fetch(`${base}/v1/models`, { method: 'GET', headers, signal: ctrl?.signal });
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${errBody ? `：${errBody.slice(0, 80)}` : ''}`);
      }
      const data = await res.json();
      const list = normalizeVoiceList(data);
      ttsState.voices = list;
      writeStorageJson(TTS_VOICES_KEY, list);
      ttsState.voicesLoading = false;
      ttsState.voicesError = '';
      if (!cfg.narratorVoice && list.length) {
        const preferred = list.find((x) => x.languages.includes('zh')) || list[0];
        if (preferred) saveTtsConfig({ narratorVoice: preferred.id });
      }
      if (state.open && state.module === 'tts') renderDrawer();
      return list;
    } catch (err) {
      ttsState.voicesLoading = false;
      ttsState.voicesError = err?.name === 'AbortError' ? '拉取音色超时' : (err?.message || String(err));
      if (state.open && state.module === 'tts') renderDrawer();
      throw err;
    }
  }

  function getVoiceDisplayName(voiceId) {
    if (!voiceId) return '未指定';
    const hit = ttsState.voices.find((v) => v.id === voiceId);
    return hit ? hit.title : voiceId;
  }

  async function requestTtsAudioOnce(cleanText, voiceId) {
    const cfg = ttsState.config;
    const base = String(cfg.baseUrl || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('请先在「语音 → 连接」填写语音服务地址');
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    let url = `${base}/v1/tts`;
    let payload = { text: cleanText, reference_id: voiceId, format: cfg.responseFormat };
    if (cfg.apiFormat === 'openai') {
      url = `${base}/v1/audio/speech`;
      payload = { model: 'tts-1', input: cleanText, voice: voiceId, response_format: cfg.responseFormat, speed: 1.0 };
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 25000) : null;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: ctrl?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err = new Error(
        res.status === 401 || res.status === 403
          ? 'API Key 未填写或无效，请在「语音 → 连接」中检查'
          : `合成失败（HTTP ${res.status}）${txt ? `：${txt.slice(0, 90)}` : ''}`,
      );
      err.status = res.status;
      throw err;
    }
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j?.detail || j?.error?.message || j?.message || '接口返回了非音频数据');
    }
    const blob = await res.blob();
    if (!blob || blob.size < 100) throw new Error('接口返回的音频为空');
    return blob;
  }

  function enqueueTtsSynthesis(text, voiceId, sessionId) {
    const spokenText = applyTtsLexicon(text).trim();
    if (!spokenText) return Promise.resolve(null);
    const chosenVoice = String(voiceId || ttsState.config.narratorVoice || ttsState.voices[0]?.id || '').trim();
    if (!chosenVoice) return Promise.reject(new Error('请先在「语音 → 声音库」拉取并选择一个音色'));
    const cacheKey = buildTtsCacheKey(spokenText, chosenVoice);
    if (ttsPrefetchTasks.has(cacheKey)) return ttsPrefetchTasks.get(cacheKey);

    const task = (async () => {
      const cached = await readTtsCacheBlob(cacheKey);
      if (cached) return cached;
      return new Promise((resolve, reject) => {
        ttsSynthChain = ttsSynthChain.then(async () => {
          if (sessionId && sessionId !== ttsState.sessionId) {
            resolve(null);
            return;
          }
          const cachedAgain = await readTtsCacheBlob(cacheKey);
          if (cachedAgain) { resolve(cachedAgain); return; }
          let lastErr = null;
          for (let attempt = 0; attempt < 2; attempt += 1) {
            if (sessionId && sessionId !== ttsState.sessionId) { resolve(null); return; }
            try {
              const blob = await requestTtsAudioOnce(spokenText, chosenVoice);
              await writeTtsCacheBlob(cacheKey, blob);
              resolve(blob);
              return;
            } catch (err) {
              lastErr = err;
              if (err?.status === 401 || err?.status === 403 || err?.status === 400) break;
              if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
            }
          }
          reject(lastErr || new Error('语音服务暂时未响应'));
        });
      });
    })();

    ttsPrefetchTasks.set(cacheKey, task);
    task.finally(() => { ttsPrefetchTasks.delete(cacheKey); });
    return task;
  }

  // =========================================================================
  // 中文正文提取、旁白/台词分句与说话人识别引擎
  // =========================================================================
  function collectKnownCharacters() {
    const map = new Map();
    const addEntry = (name, aliases = [], voiceId = '', isUser = false) => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const cur = map.get(clean) || { name: clean, aliases: new Set(), voiceId: '', isUser: false };
      if (voiceId) cur.voiceId = voiceId;
      if (isUser) cur.isUser = true;
      for (const a of aliases || []) {
        const ca = String(a || '').trim();
        if (ca && ca !== clean) cur.aliases.add(ca);
      }
      map.set(clean, cur);
    };

    // 1. 故事月台已有角色 DNA（若在线）
    const dna = state.data?.assets?.characterDna || {};
    const dnaAliases = state.data?.assets?.characterAliases || {};
    const dnaUser = String(state.data?.assets?.userCharacter || '').trim();
    for (const key of Object.keys(dna)) {
      addEntry(key, dnaAliases[key] || [], '', dnaUser === key);
    }

    // 2. 语音设置里的两级角色绑定
    const cfg = ttsState.config;
    if (cfg.userCharacterName) {
      addEntry(cfg.userCharacterName, [], cfg.userVoice || '', true);
    }
    for (const [name, item] of Object.entries(ttsState.globalCharacterVoices || {})) {
      addEntry(name, item.aliases || [], item.voiceId || '', cfg.userCharacterName === name || dnaUser === name);
    }
    for (const [name, item] of Object.entries(ttsState.cardCharacterVoices || {})) {
      addEntry(name, item.aliases || [], item.voiceId || '', cfg.userCharacterName === name || dnaUser === name);
    }
    for (const [name, item] of Object.entries(cfg.characterVoices || {})) {
      addEntry(name, item.aliases || [], item.voiceId || '', cfg.userCharacterName === name || dnaUser === name);
    }

    // 构建按长度降序的别名检索表
    const matchers = [];
    for (const entry of map.values()) {
      const terms = [entry.name, ...Array.from(entry.aliases)].filter((s) => s.length >= 1);
      for (const term of terms) {
        matchers.push({ term, entry });
      }
    }
    matchers.sort((a, b) => b.term.length - a.term.length);
    return { map, matchers };
  }

  // 唯一解析顺序：单句覆写 -> 旁白 -> 本卡专属音色 -> 全局专属音色 -> 主角默认音色 -> 默认台词音色 -> 旁白音色
  function resolveVoiceForSegment(seg) {
    if (seg.voiceOverride) return seg.voiceOverride;
    const cfg = ttsState.config;
    if (seg.kind === 'narration') {
      return cfg.narratorVoice || ttsState.voices[0]?.id || '';
    }
    const spk = String(seg.speaker || '').trim();
    if (spk && ttsState.cardCharacterVoices?.[spk]?.voiceId) {
      return ttsState.cardCharacterVoices[spk].voiceId;
    }
    if (spk && ttsState.globalCharacterVoices?.[spk]?.voiceId) {
      return ttsState.globalCharacterVoices[spk].voiceId;
    }
    if (seg.isUser && cfg.userVoice) {
      return cfg.userVoice;
    }
    if (spk && cfg.characterVoices?.[spk]?.voiceId) {
      return cfg.characterVoices[spk].voiceId;
    }
    return cfg.defaultDialogueVoice || cfg.narratorVoice || ttsState.voices[0]?.id || '';
  }

  function findSpeakerInContext(textSnippet, known, preferEnd = true) {
    if (!textSnippet) return null;
    const snippet = String(textSnippet);
    let best = null;
    for (const m of known.matchers) {
      const idx = preferEnd ? snippet.lastIndexOf(m.term) : snippet.indexOf(m.term);
      if (idx < 0) continue;
      if (!best) {
        best = { idx, len: m.term.length, entry: m.entry };
      } else if (preferEnd ? (idx > best.idx || (idx === best.idx && m.term.length > best.len)) : (idx < best.idx || (idx === best.idx && m.term.length > best.len))) {
        best = { idx, len: m.term.length, entry: m.entry };
      }
    }
    if (best) return { speaker: best.entry.name, isUser: best.entry.isUser };
    // 检测第二人称“你”说话引导（仅贴近引号前后 18 字内出现说话动词）
    const speechLeadRe = /你[^，。！？!?“”「」『』\n]{0,14}(?:说|道|问|答|笑|低声|轻声|冷声|开口|回|喊|嘟囔|叹|呢喃|反问|追问|打断|补了一句|应了声)/;
    const tailWindow = preferEnd ? snippet.slice(-26) : snippet.slice(0, 26);
    if (speechLeadRe.test(tailWindow)) {
      const uName = ttsState.config.userCharacterName || String(state.data?.assets?.userCharacter || '').trim() || '主角';
      return { speaker: uName, isUser: true };
    }
    return null;
  }

  function splitLongSpokenText(text, maxChars) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= maxChars) return [clean];
    const parts = clean.split(/([。！？!?；;…]+(?=[”」』"']|$|\s|[^。！？!?；;…]))/);
    const sentences = [];
    for (let i = 0; i < parts.length; i += 2) {
      const piece = (parts[i] || '') + (parts[i + 1] || '');
      if (piece.trim()) sentences.push(piece.trim());
    }
    const out = [];
    let buf = '';
    for (const s of sentences) {
      if (!buf) {
        buf = s;
      } else if (buf.length + s.length <= maxChars) {
        buf += s;
      } else {
        out.push(buf);
        buf = s;
      }
    }
    if (buf) out.push(buf);
    // 兜底：若单句本身仍极长，按逗号再切
    const finalOut = [];
    for (const chunk of out) {
      if (chunk.length <= maxChars * 1.45) {
        finalOut.push(chunk);
        continue;
      }
      const subParts = chunk.split(/([，,、]+)/);
      let subBuf = '';
      for (let i = 0; i < subParts.length; i += 2) {
        const piece = (subParts[i] || '') + (subParts[i + 1] || '');
        if (!subBuf) subBuf = piece;
        else if (subBuf.length + piece.length <= maxChars) subBuf += piece;
        else { finalOut.push(subBuf.trim()); subBuf = piece; }
      }
      if (subBuf.trim()) finalOut.push(subBuf.trim());
    }
    return finalOut.filter((s) => /[\p{L}\p{N}]/u.test(s));
  }

  function cleanSpokenText(raw) {
    return String(raw || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~#>]+/g, '')
      .replace(/[✦★☆◆◇■□●○•·—]{3,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function resolveExplicitSpeaker(rawName, known) {
    const clean = String(rawName || '').trim();
    const cfg = ttsState.config;
    const uName = cfg.userCharacterName || String(state.data?.assets?.userCharacter || '').trim() || '主角';
    if (!clean) return { speaker: '未指定', isUser: false };
    if (clean === '你' || clean === '主角' || clean === '我' || (cfg.userCharacterName && clean === cfg.userCharacterName)) {
      return { speaker: uName, isUser: true };
    }
    if (known.map.has(clean)) {
      const entry = known.map.get(clean);
      return { speaker: entry.name, isUser: Boolean(entry.isUser) };
    }
    for (const m of known.matchers) {
      if (m.term === clean) {
        return { speaker: m.entry.name, isUser: Boolean(m.entry.isUser) };
      }
    }
    return { speaker: clean, isUser: false };
  }

  function parseExplicitHeader(rawHeader) {
    let header = String(rawHeader || '').trim();
    let isThought = false;
    if (/(?:[·•|｜]\s*(?:心声|内心|独白|心理))$/.test(header)) {
      isThought = true;
      header = header.replace(/(?:[·•|｜]\s*(?:心声|内心|独白|心理))$/, '').trim();
    }
    if (header.includes('|') || header.includes('｜')) {
      header = header.split(/[|｜]/)[0].trim();
    }
    return { name: header, isThought };
  }

  function stripStandardSpeakerPrefixes(text) {
    const re = /\[igs-(?:char|thought):([^\[\]\r\n]+)\]|\[([^\[\]\r\n]{1,28})\][ \t]*(?=[“「『])/gi;
    return String(text || '').replace(re, (full, igsBody, bracketName) => {
      if (igsBody) {
        const parts = String(igsBody).split('|');
        return (parts.length >= 2 ? parts[parts.length - 1] : igsBody).trim();
      }
      if (bracketName && isLikelySpeakerBracket(bracketName)) return '';
      return full;
    });
  }

  const SP_SOUND_CUE_PARSE_RE = /[\[［【]\s*(音效|配乐|环境|声场)\s*[:：]\s*([^\]］】\r\n]{1,36}?)\s*[\]］】]/g;

  function normalizeVoiceFilterCue(rawVal) {
    const v = String(rawVal || '').trim().toLowerCase();
    if (!v || v === '结束' || v === '关' || v === '关闭' || v === '无' || v === 'end' || v === 'none' || v === '正常') return '';
    if (v.includes('电话') || v.includes('通话') || v.includes('听筒') || v === 'phone' || v === 'call') return 'phone';
    if (v.includes('耳语') || v.includes('贴耳') || v.includes('悄悄') || v === 'ear' || v === 'whisper') return 'ear';
    if (v.includes('隔墙') || v.includes('隔门') || v.includes('闷') || v === 'muffled') return 'muffled';
    return '';
  }

  function parseProseToTtsSegments(paragraphs) {
    const cfg = ttsState.config;
    const isFullMode = cfg.readMode === 'full';
    const rawSegs = [];
    const known = isFullMode ? null : collectKnownCharacters();
    const explicitRe = /\[igs-(char|thought):([^\[\]\r\n]+)\]|\[([^\[\]\r\n]{1,28})\][ \t]*(?:“([^”\r\n]{1,800})”|「([^」\r\n]{1,800})」|『([^』\r\n]{1,800})』)/gi;
    let activeVoiceFilter = '';

    const pushSpokenSlice = (rawSlice) => {
      if (!rawSlice) return;
      if (isFullMode) {
        const cleaned = cleanSpokenText(stripStandardSpeakerPrefixes(rawSlice));
        if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) return;
        rawSegs.push({
          kind: 'narration',
          isThought: false,
          speaker: '旁白',
          isUser: false,
          text: cleaned,
          voiceFilter: activeVoiceFilter,
        });
        return;
      }
      const para = cleanSpokenText(rawSlice);
      if (!para || !/[\p{L}\p{N}]/u.test(para)) return;
      const pushPlainNarration = (plainText) => {
        if (cfg.scope !== 'all') return;
        const slice = String(plainText || '').trim();
        if (!slice || !/[\p{L}\p{N}]/u.test(slice)) return;
        rawSegs.push({
          kind: 'narration',
          isThought: false,
          speaker: '旁白',
          isUser: false,
          text: slice,
          voiceFilter: activeVoiceFilter,
        });
      };

      explicitRe.lastIndex = 0;
      let cursor = 0;
      let em;
      while ((em = explicitRe.exec(para)) !== null) {
        if (em.index > cursor) {
          pushPlainNarration(para.slice(cursor, em.index));
        }
        if (em[1] && em[2]) {
          const parts = String(em[2]).split('|');
          const rawSpk = parts.length >= 2 ? parts[0].trim() : '';
          const spoken = (parts.length >= 2 ? parts[parts.length - 1] : em[2])
            .trim()
            .replace(/^[“「『"]|[”」』"]$/g, '')
            .trim();
          const isThought = String(em[1]).toLowerCase() === 'thought';
          if (spoken && /[\p{L}\p{N}]/u.test(spoken)) {
            const resolved = resolveExplicitSpeaker(rawSpk, known);
            if (!(resolved.isUser && !cfg.readUserDialogue)) {
              rawSegs.push({
                kind: isThought ? 'thought' : 'dialogue',
                isThought,
                speaker: resolved.speaker,
                isUser: resolved.isUser,
                text: spoken,
                voiceFilter: activeVoiceFilter,
              });
            }
          }
        } else if (em[3] && isLikelySpeakerBracket(em[3])) {
          const headerInfo = parseExplicitHeader(em[3]);
          const spoken = String(em[4] || em[5] || em[6] || '').trim();
          const isThought = Boolean(em[6]) || headerInfo.isThought;
          if (spoken && /[\p{L}\p{N}]/u.test(spoken)) {
            const resolved = resolveExplicitSpeaker(headerInfo.name, known);
            if (!(resolved.isUser && !cfg.readUserDialogue)) {
              rawSegs.push({
                kind: isThought ? 'thought' : 'dialogue',
                isThought,
                speaker: resolved.speaker,
                isUser: resolved.isUser,
                text: spoken,
                voiceFilter: activeVoiceFilter,
              });
            }
          }
        } else {
          pushPlainNarration(em[0]);
        }
        cursor = em.index + em[0].length;
      }
      if (cursor < para.length) {
        pushPlainNarration(para.slice(cursor));
      }
    };

    for (const rawPara of paragraphs) {
      const text = String(rawPara || '');
      if (!text.trim()) continue;
      SP_SOUND_CUE_PARSE_RE.lastIndex = 0;
      let cursor = 0;
      let cm;
      while ((cm = SP_SOUND_CUE_PARSE_RE.exec(text)) !== null) {
        if (cm.index > cursor) {
          pushSpokenSlice(text.slice(cursor, cm.index));
        }
        const cueKind = String(cm[1] || '').trim();
        const cueVal = String(cm[2] || '').trim();
        if (cueKind === '声场') {
          activeVoiceFilter = normalizeVoiceFilterCue(cueVal);
        } else if (cueKind === '音效' && cueVal) {
          rawSegs.push({ kind: 'sfx', sfxName: cueVal, speaker: '音效', text: cueVal });
        } else if (cueKind === '配乐' && cueVal) {
          rawSegs.push({ kind: 'cue', cueType: 'bgm', cueValue: cueVal, speaker: '配乐', text: cueVal });
        } else if (cueKind === '环境' && cueVal) {
          rawSegs.push({ kind: 'cue', cueType: 'ambient', cueValue: cueVal, speaker: '环境', text: cueVal });
        }
        cursor = cm.index + cm[0].length;
      }
      if (cursor < text.length) {
        pushSpokenSlice(text.slice(cursor));
      }
    }

    const finalSegs = [];
    for (const seg of rawSegs) {
      if (seg.kind === 'sfx' || seg.kind === 'cue') {
        finalSegs.push({
          id: finalSegs.length,
          kind: seg.kind,
          ...(seg.sfxName ? { sfxName: seg.sfxName } : {}),
          ...(seg.cueType ? { cueType: seg.cueType, cueValue: seg.cueValue } : {}),
          isThought: false,
          speaker: seg.speaker,
          isUser: false,
          text: seg.text,
          voiceId: '',
          voiceOverride: '',
        });
        continue;
      }
      const chunks = splitLongSpokenText(seg.text, cfg.maxSegmentChars || 75);
      for (const ch of chunks) {
        const item = {
          id: finalSegs.length,
          kind: seg.kind,
          isThought: Boolean(seg.isThought),
          speaker: seg.speaker,
          isUser: seg.isUser,
          text: ch,
          voiceFilter: seg.voiceFilter || '',
          voiceOverride: '',
        };
        item.voiceId = resolveVoiceForSegment(item);
        finalSegs.push(item);
      }
    }
    return finalSegs;
  }

  function extractFloorParagraphs(floorEl) {
    return extractRawParagraphsFromFloor(floorEl, ttsRawTextMap);
  }

  // =========================================================================
  // 广播剧四轨混音引擎（人声质感 + 混合音效 + 持续环境底噪 + 背景音乐）
  // =========================================================================
  const SP_AUDIO_CATALOG_KEY = 'story_platform_audio_catalog_v1';
  const SP_AUDIO_CACHE_NAME = 'sp-radio-audio-v1';
  const SP_BGM_MOOD_ALIASES = Object.freeze({
    日常: 'daily', 平常: 'daily', daily: 'daily',
    欢快: 'cheerful', 欢乐: 'cheerful', 轻快: 'cheerful', 开心: 'cheerful', 快乐: 'cheerful', cheerful: 'cheerful',
    甜: 'sweet', 甜蜜: 'sweet', 浪漫: 'sweet', 暧昧: 'sweet', 恋爱: 'sweet', sweet: 'sweet',
    静: 'calm', 安静: 'calm', 宁静: 'calm', 平静: 'calm', 温馨: 'calm', calm: 'calm',
    悲: 'sad', 悲伤: 'sad', 伤感: 'sad', 哀伤: 'sad', 离别: 'sad', sad: 'sad',
    紧: 'tense', 紧张: 'tense', 悬疑: 'tense', 对峙: 'tense', 严肃: 'tense', tense: 'tense',
    战: 'battle', 战斗: 'battle', 打斗: 'battle', battle: 'battle',
    诡: 'eerie', 诡异: 'eerie', 恐怖: 'eerie', 阴森: 'eerie', 神秘: 'eerie', eerie: 'eerie',
  });
  const SP_BGM_MOOD_LABELS = Object.freeze({
    daily: '日常', cheerful: '欢快', sweet: '甜', calm: '静', sad: '悲', tense: '紧', battle: '战', eerie: '诡',
  });
  const SP_BGM_SILENCE_WORDS = new Set(['无声', '静音', '留白', '停', '无', 'silence', 'stop', 'none']);
  const SP_BGM_MOOD_FALLBACK = Object.freeze({
    daily: ['calm', 'cheerful'], cheerful: ['daily'], sweet: ['calm', 'daily'], calm: ['daily', 'sweet'],
    sad: ['calm'], tense: ['eerie', 'battle'], battle: ['tense'], eerie: ['tense'],
  });
  const SP_BGM_TRANSITIONS = Object.freeze({
    normal: { out: 1.4, in: 1.4 },
    toBattle: { out: 0.35, in: 0.25 },
    fromBattle: { out: 2.0, in: 1.8 },
    toSad: { out: 2.4, in: 2.6 },
    toTense: { out: 0.85, in: 1.2 },
    silence: { out: 1.6, in: 0 },
  });

  const audioState = {
    catalog: readStorageJson(SP_AUDIO_CATALOG_KEY, {
      counts: { sfxGroups: 0, sfxFiles: 0, ambientFiles: 0, defaultBgmTotal: 0, defaultBgmAvailable: 0, customBgmFiles: 0 },
      sfx: [],
      ambient: [],
      bgmTracks: [],
      sfxAliases: {},
    }),
    catalogLoaded: false,
    catalogLoading: false,
    currentBgmMood: '',
    currentBgmTrack: null,
    currentBgmSilent: false,
    currentAmbientLabel: '',
    currentVoiceFilter: '',
    playedBgmIds: [],
    sfxVariantCursor: new Map(),
    memDataCache: new Map(), // audioId -> ArrayBuffer
    decodedCache: new Map(), // audioId -> AudioBuffer
  };

  let audioBus = null;
  let voiceSourceNode = null;
  let voiceChainNodes = [];
  let voiceDuckActive = false;
  let voiceDuckTimer = null;
  let sfxDuckActive = false;
  let sfxDuckTimer = null;
  let activeSfxTimer = null;
  let activeAmbientStop = null;
  let activeBgmSession = null; // { id, track, src, gain, stop }
  let activeBgmSeq = 0;
  let busWhiteNoiseBuf = null;
  let busPinkNoiseBuf = null;
  let busThoughtImpulse = null;

  function ensureAudioBus() {
    if (audioBus && audioBus.ctx.state !== 'closed') return audioBus;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      let ctx;
      try { ctx = new Ctx({ latencyHint: 'playback' }); } catch { ctx = new Ctx(); }
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 6;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;
      const master = ctx.createGain();
      master.gain.value = 1;
      compressor.connect(master);
      master.connect(ctx.destination);

      const bgm = ctx.createGain();
      const ambient = ctx.createGain();
      const sfx = ctx.createGain();
      const voice = ctx.createGain();
      const dry = ctx.createGain();
      bgm.connect(compressor);
      ambient.connect(compressor);
      sfx.connect(compressor);
      voice.connect(compressor);
      dry.connect(compressor);

      audioBus = { ctx, compressor, master, bgm, ambient, sfx, voice, dry };
      busWhiteNoiseBuf = null;
      busPinkNoiseBuf = null;
      busThoughtImpulse = null;
      syncAudioEngineWithConfig();
      return audioBus;
    } catch {
      return null;
    }
  }

  function resumeRadioAudioBus() {
    const bus = ensureAudioBus();
    if (!bus) return Promise.resolve(null);
    if (bus.ctx.state === 'running') return Promise.resolve(bus);
    try {
      return Promise.resolve(bus.ctx.resume()).then(() => bus).catch(() => bus);
    } catch {
      return Promise.resolve(bus);
    }
  }

  function getWhiteNoiseBuffer(ctx) {
    if (busWhiteNoiseBuf && busWhiteNoiseBuf._ctx === ctx) return busWhiteNoiseBuf;
    const len = Math.floor((ctx.sampleRate || 44100) * 3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
    buf._ctx = ctx;
    busWhiteNoiseBuf = buf;
    return buf;
  }

  function getPinkNoiseBuffer(ctx) {
    if (busPinkNoiseBuf && busPinkNoiseBuf._ctx === ctx) return busPinkNoiseBuf;
    const len = Math.floor((ctx.sampleRate || 44100) * 6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
    const d = buf.getChannelData(0);
    let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    buf._ctx = ctx;
    busPinkNoiseBuf = buf;
    return buf;
  }

  function getThoughtImpulseBuffer(ctx) {
    if (busThoughtImpulse && busThoughtImpulse._ctx === ctx) return busThoughtImpulse;
    const sr = ctx.sampleRate || 44100;
    const len = Math.floor(sr * 0.55);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i += 1) {
        const decay = Math.pow(1 - i / len, 2.8);
        d[i] = (Math.random() * 2 - 1) * decay * 0.65;
      }
    }
    buf._ctx = ctx;
    busThoughtImpulse = buf;
    return buf;
  }

  function effectiveBgmGain() {
    const cfg = ttsState.config;
    if (!cfg.bgmEnabled) return 0;
    let g = Number(cfg.bgmVolume ?? 0.45);
    if (voiceDuckActive) g *= 0.48;
    if (sfxDuckActive) g *= 0.62;
    return Math.max(0, Math.min(1, g));
  }

  function effectiveAmbientGain() {
    const cfg = ttsState.config;
    if (!cfg.ambientEnabled) return 0;
    let g = Number(cfg.ambientVolume ?? 0.4);
    if (voiceDuckActive) g *= 0.84;
    if (sfxDuckActive) g *= 0.68;
    return Math.max(0, Math.min(1, g));
  }

  function retargetMixGains(rampSec = 0.25) {
    const bus = audioBus;
    if (!bus || bus.ctx.state === 'closed') return;
    const now = bus.ctx.currentTime;
    const tc = Math.max(0.03, rampSec / 3);
    try {
      bus.bgm.gain.setTargetAtTime(effectiveBgmGain(), now, tc);
      bus.ambient.gain.setTargetAtTime(effectiveAmbientGain(), now, tc);
      bus.sfx.gain.setTargetAtTime(ttsState.config.sfxEnabled ? Number(ttsState.config.sfxVolume ?? 0.8) : 0, now, 0.04);
    } catch { /* ignore */ }
  }

  function setVoiceDucking(active, { immediate = false } = {}) {
    clearTimeout(voiceDuckTimer);
    voiceDuckTimer = null;
    if (active) {
      if (!voiceDuckActive) {
        voiceDuckActive = true;
        retargetMixGains(0.24);
      }
      return;
    }
    if (!voiceDuckActive) return;
    if (immediate) {
      voiceDuckActive = false;
      retargetMixGains(0.5);
      return;
    }
    voiceDuckTimer = setTimeout(() => {
      voiceDuckTimer = null;
      voiceDuckActive = false;
      retargetMixGains(0.9);
    }, 2200);
  }

  function pulseSfxDucking(durationMs = 500) {
    clearTimeout(sfxDuckTimer);
    sfxDuckActive = true;
    retargetMixGains(0.14);
    sfxDuckTimer = setTimeout(() => {
      sfxDuckTimer = null;
      sfxDuckActive = false;
      retargetMixGains(0.35);
    }, Math.max(220, Math.min(2400, durationMs)));
  }

  function applyVoiceChainForMode(mode) {
    audioState.currentVoiceFilter = mode || '';
    const bus = audioBus;
    if (!bus || !voiceSourceNode) return;
    const effective = ttsState.config.voiceFilterEnabled !== false ? (mode || '') : '';
    try {
      voiceSourceNode.disconnect();
      for (const n of voiceChainNodes) { try { n.disconnect(); } catch { /* ignore */ } }
      voiceChainNodes = [];
      const ctx = bus.ctx;
      if (effective === 'thought') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 4800;
        const dryG = ctx.createGain();
        dryG.gain.value = 0.82;
        const conv = ctx.createConvolver();
        conv.buffer = getThoughtImpulseBuffer(ctx);
        const wetG = ctx.createGain();
        wetG.gain.value = 0.28;
        voiceSourceNode.connect(lp);
        lp.connect(dryG);
        dryG.connect(bus.voice);
        lp.connect(conv);
        conv.connect(wetG);
        wetG.connect(bus.voice);
        voiceChainNodes = [lp, dryG, conv, wetG];
      } else if (effective === 'phone') {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 340;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2850;
        const g = ctx.createGain();
        g.gain.value = 0.94;
        voiceSourceNode.connect(hp);
        hp.connect(lp);
        lp.connect(g);
        g.connect(bus.dry);
        voiceChainNodes = [hp, lp, g];
      } else if (effective === 'ear') {
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'lowshelf';
        shelf.frequency.value = 220;
        shelf.gain.value = 4;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 6800;
        const g = ctx.createGain();
        g.gain.value = 0.82;
        voiceSourceNode.connect(shelf);
        shelf.connect(lp);
        lp.connect(g);
        g.connect(bus.dry);
        voiceChainNodes = [shelf, lp, g];
      } else if (effective === 'muffled') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 650;
        const g = ctx.createGain();
        g.gain.value = 0.68;
        voiceSourceNode.connect(lp);
        lp.connect(g);
        g.connect(bus.voice);
        voiceChainNodes = [lp, g];
      } else {
        voiceSourceNode.connect(bus.voice);
      }
    } catch {
      try { voiceSourceNode.connect(bus.voice); } catch { /* ignore */ }
    }
  }

  function attachVoiceElementToBus(audioEl) {
    if (!audioEl || voiceSourceNode) return;
    const bus = ensureAudioBus();
    if (!bus) return;
    try {
      voiceSourceNode = bus.ctx.createMediaElementSource(audioEl);
      voiceSourceNode.connect(bus.voice);
    } catch {
      voiceSourceNode = null;
    }
  }

  function syncAudioEngineWithConfig() {
    retargetMixGains(0.22);
    if (!ttsState.config.ambientEnabled && activeAmbientStop) {
      stopAmbientNow(0.4);
    } else if (ttsState.config.ambientEnabled && audioState.currentAmbientLabel && !activeAmbientStop && ttsState.status === 'playing') {
      setAmbientByName(audioState.currentAmbientLabel);
    }
    if (!ttsState.config.bgmEnabled && activeBgmSession) {
      stopBgmNow(0.45);
    } else if (ttsState.config.bgmEnabled && audioState.currentBgmMood && !audioState.currentBgmSilent && !activeBgmSession && ttsState.status === 'playing') {
      applyBgmCue(audioState.currentBgmMood);
    }
    if (voiceSourceNode) {
      applyVoiceChainForMode(audioState.currentVoiceFilter);
    }
  }

  async function refreshAudioCatalog({ silent = true } = {}) {
    if (!state.bridgeWin || audioState.catalogLoading) return audioState.catalog;
    audioState.catalogLoading = true;
    try {
      const res = await sendBridgeAction('getAudioCatalog', { saveName: state.data?.activeSave || '' }, 10000);
      if (res?.ok) {
        audioState.catalog = {
          counts: res.counts || audioState.catalog.counts,
          sfx: Array.isArray(res.sfx) ? res.sfx : [],
          ambient: Array.isArray(res.ambient) ? res.ambient : [],
          bgmTracks: Array.isArray(res.bgmTracks) ? res.bgmTracks : [],
          sfxAliases: res.sfxAliases && typeof res.sfxAliases === 'object' ? res.sfxAliases : {},
        };
        audioState.catalogLoaded = true;
        writeStorageJson(SP_AUDIO_CATALOG_KEY, audioState.catalog);
        if (res.tts) applyDesktopTtsSnapshot(res.tts);
        if (state.open && state.module === 'tts' && state.ttsTab === 'play') renderDrawer();
        if (!silent) {
          const c = audioState.catalog.counts;
          showToast(`已刷新目录：音效 ${c.sfxGroups || 0} 组 · 环境 ${c.ambientFiles || 0} 个 · 配乐 ${(c.defaultBgmAvailable || 0) + (c.customBgmFiles || 0)} 首`);
        }
      }
    } catch {
      if (!silent) showToast('读取本机音频目录失败');
    } finally {
      audioState.catalogLoading = false;
    }
    return audioState.catalog;
  }

  function dataUrlToArrayBuffer(dataUrl) {
    const str = String(dataUrl || '');
    const comma = str.indexOf(',');
    if (comma < 0) return null;
    const bin = atob(str.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function loadAudioBufferById(audioId) {
    const id = String(audioId || '').trim();
    if (!id) return null;
    const bus = ensureAudioBus();
    if (!bus) return null;
    if (audioState.decodedCache.has(id)) return audioState.decodedCache.get(id);

    let arrayBuf = audioState.memDataCache.get(id) || null;
    const cacheKey = `https://sp-audio.local/${encodeURIComponent(id)}`;
    if (!arrayBuf && typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(SP_AUDIO_CACHE_NAME);
        const hit = await cache.match(cacheKey);
        if (hit) arrayBuf = await hit.arrayBuffer();
      } catch { /* ignore */ }
    }
    if (!arrayBuf && state.bridgeWin) {
      try {
        const res = await sendBridgeAction('readAudioFile', { id }, 18000);
        if (res?.ok && res.dataUrl) {
          arrayBuf = dataUrlToArrayBuffer(res.dataUrl);
          if (arrayBuf && typeof caches !== 'undefined') {
            try {
              const cache = await caches.open(SP_AUDIO_CACHE_NAME);
              await cache.put(cacheKey, new Response(arrayBuf.slice(0), {
                headers: { 'Content-Type': res.mime || 'audio/mpeg' },
              }));
            } catch { /* ignore */ }
          }
        }
      } catch { /* ignore */ }
    }
    if (!arrayBuf) return null;
    audioState.memDataCache.set(id, arrayBuf);
    if (audioState.memDataCache.size > 40) {
      audioState.memDataCache.delete(audioState.memDataCache.keys().next().value);
    }
    try {
      const decoded = await bus.ctx.decodeAudioData(arrayBuf.slice(0));
      audioState.decodedCache.set(id, decoded);
      if (audioState.decodedCache.size > 24) {
        audioState.decodedCache.delete(audioState.decodedCache.keys().next().value);
      }
      return decoded;
    } catch {
      return null;
    }
  }

  // —— 混合瞬时音效：本地真实文件优先 + 上游移植具象配方 + 拟声字 5 族兜底 ——
  const spP = (wave, from, to, start, duration, gain, extra = {}) => ({ wave, from, to, start, duration, gain, ...extra });
  const spN = (from, to, start, duration, gain, extra = {}) => ({ wave: 'noise', from, to, start, duration, gain, filter: 'bandpass', q: 1, attack: 0.002, sweep: 1, ...extra });

  const SYNTH_SFX_PRESETS = Object.freeze({
    knock: [
      spP('sine', 122, 68, 0, 0.15, 0.72, { attack: 0.002, sweep: 1 }),
      spN(900, 620, 0, 0.06, 0.55, { filter: 'lowpass', q: 0.9 }),
      spP('sine', 120, 66, 0.36, 0.15, 0.7, { attack: 0.002, sweep: 1 }),
      spN(880, 600, 0.36, 0.06, 0.52, { filter: 'lowpass', q: 0.9 }),
      spP('sine', 118, 65, 0.72, 0.16, 0.68, { attack: 0.002, sweep: 1 }),
      spN(860, 580, 0.72, 0.06, 0.5, { filter: 'lowpass', q: 0.9 }),
    ],
    doorbell: [
      spP('sine', 659, 659, 0, 0.85, 0.65, { attack: 0.004 }),
      spP('sine', 1318, 1318, 0, 0.38, 0.18, { attack: 0.004 }),
      spP('sine', 523, 523, 0.52, 1.1, 0.65, { attack: 0.004 }),
      spP('sine', 1046, 1046, 0.52, 0.45, 0.18, { attack: 0.004 }),
    ],
    ring: [0, 0.24, 1.05, 1.29].flatMap((s) => [
      spP('sine', 1318, 1318, s, 0.05, 0.5, { attack: 0.002 }),
      spP('sine', 1568, 1568, s + 0.05, 0.05, 0.5, { attack: 0.002 }),
      spP('sine', 1318, 1318, s + 0.1, 0.05, 0.5, { attack: 0.002 }),
      spP('sine', 1568, 1568, s + 0.15, 0.05, 0.5, { attack: 0.002 }),
    ]),
    hangup: [
      spN(3200, 1800, 0, 0.035, 0.65, { q: 1.6 }),
      spP('sine', 180, 90, 0, 0.07, 0.48, { attack: 0.001, sweep: 1 }),
      spP('sine', 480, 480, 0.16, 0.18, 0.48, { attack: 0.004 }),
      spP('sine', 480, 480, 0.44, 0.18, 0.48, { attack: 0.004 }),
      spP('sine', 480, 480, 0.72, 0.34, 0.48, { attack: 0.004 }),
    ],
    door: [
      spN(2400, 1600, 0, 0.05, 0.28, { filter: 'highpass', q: 0.7 }),
      spP('sine', 112, 56, 0.03, 0.22, 0.62, { attack: 0.003, sweep: 1 }),
      spN(650, 260, 0.03, 0.18, 0.5, { filter: 'lowpass', q: 0.7 }),
    ],
    dooropen: [
      spN(2600, 1800, 0, 0.04, 0.35, { q: 1.8 }),
      spP('sawtooth', 168, 134, 0.08, 0.38, 0.08, { attack: 0.06, sweep: 1 }),
      spN(920, 520, 0.06, 0.34, 0.24, { filter: 'bandpass', q: 2.2, attack: 0.04 }),
    ],
    footsteps: [0, 0.34, 0.68].flatMap((s, idx) => [
      spP('sine', 105 - idx * 4, 58, s, 0.09, 0.42, { attack: 0.003, sweep: 1 }),
      spN(900, 320, s, 0.07, 0.35, { filter: 'lowpass', q: 0.8 }),
    ]),
    cup: [
      spP('sine', 1680, 1680, 0, 0.24, 0.36, { attack: 0.002 }),
      spP('sine', 3320, 3320, 0, 0.12, 0.16, { attack: 0.002 }),
      spN(2600, 1200, 0, 0.04, 0.32, { filter: 'bandpass', q: 1.4 }),
    ],
    pour: [
      spN(1400, 2600, 0, 0.85, 0.32, { filter: 'bandpass', q: 1.3, attack: 0.08 }),
      spP('sine', 420, 920, 0.15, 0.08, 0.16, { attack: 0.004, sweep: 1 }),
      spP('sine', 520, 1180, 0.42, 0.08, 0.14, { attack: 0.004, sweep: 1 }),
      spP('sine', 610, 1340, 0.68, 0.08, 0.14, { attack: 0.004, sweep: 1 }),
    ],
    paper: [
      spN(2600, 4200, 0, 0.16, 0.52, { attack: 0.01, q: 0.9 }),
      spN(3400, 2200, 0.14, 0.2, 0.44, { attack: 0.015, q: 0.8 }),
    ],
    rustle: [
      spN(3200, 2200, 0, 0.34, 0.28, { attack: 0.04, q: 0.8 }),
      spN(2600, 1700, 0.24, 0.38, 0.22, { attack: 0.05, q: 0.8 }),
    ],
    heartbeat: [
      spP('sine', 70, 46, 0, 0.16, 0.85, { attack: 0.004, sweep: 1 }),
      spP('sine', 62, 42, 0.22, 0.2, 0.68, { attack: 0.004, sweep: 1 }),
      spP('sine', 70, 46, 0.96, 0.16, 0.85, { attack: 0.004, sweep: 1 }),
      spP('sine', 62, 42, 1.18, 0.2, 0.68, { attack: 0.004, sweep: 1 }),
    ],
    tinnitus: [
      spP('sine', 5200, 5200, 0, 1.15, 0.14, { attack: 0.02 }),
      spP('sine', 5240, 5240, 0, 1.15, 0.07, { attack: 0.02 }),
    ],
    slap: [
      spN(2600, 2600, 0, 0.05, 0.85, { filter: 'highpass' }),
      spN(1900, 1300, 0.004, 0.09, 0.65, { q: 1.3 }),
      spP('sine', 210, 95, 0, 0.07, 0.45, { attack: 0.001, sweep: 1 }),
    ],
    punch: [
      spN(1100, 160, 0, 0.18, 0.88, { filter: 'lowpass', q: 0.8 }),
      spP('sine', 120, 46, 0, 0.2, 0.85, { attack: 0.002, sweep: 1 }),
    ],
    notify: [
      spP('sine', 1046, 1318, 0, 0.09, 0.55, { attack: 0.003 }),
      spP('sine', 1568, 1760, 0.08, 0.16, 0.5, { attack: 0.003 }),
    ],
    chime: [
      spP('triangle', 1047, 1047, 0, 0.34, 0.42, { attack: 0.002 }),
      spP('triangle', 1568, 1568, 0.12, 0.42, 0.4, { attack: 0.002 }),
      spP('sine', 3136, 3136, 0.12, 0.22, 0.14, { attack: 0.002 }),
    ],
    candle: [
      spN(2600, 5200, 0, 0.18, 0.38, { attack: 0.02, q: 0.8 }),
      spN(1000, 320, 0.22, 0.32, 0.32, { filter: 'lowpass', attack: 0.04, q: 0.7 }),
    ],
    sword: [
      spN(5200, 900, 0, 0.2, 0.52, { q: 1.2 }),
      spP('sine', 1840, 1920, 0.03, 0.48, 0.22, { attack: 0.003, sweep: 1 }),
      spP('sine', 3920, 3860, 0.03, 0.28, 0.1, { attack: 0.002 }),
    ],
    brake: [
      spN(2700, 1900, 0, 0.65, 0.34, { q: 6, attack: 0.03 }),
      spP('sine', 90, 50, 0.62, 0.24, 0.48, { attack: 0.004, sweep: 1 }),
    ],
    thunder: [
      spN(460, 95, 0, 1.4, 0.78, { filter: 'lowpass', q: 0.7, attack: 0.02 }),
      spP('sine', 78, 36, 0, 0.85, 0.65, { attack: 0.01, sweep: 1 }),
    ],
    alarm: [0, 0.52, 1.04].flatMap((b) => [0, 1, 2].map((i) => spP('triangle', i % 2 ? 2093 : 1760, i % 2 ? 2093 : 1760, b + i * 0.1, 0.075, 0.28, { attack: 0.003 }))),
    impact: [
      spN(900, 120, 0, 0.42, 0.85, { filter: 'lowpass', q: 0.7, attack: 0.003 }),
      spP('sine', 120, 42, 0, 0.36, 0.82, { attack: 0.003, sweep: 1 }),
    ],
    crack: [
      spN(2600, 2600, 0, 0.06, 0.85, { filter: 'highpass', attack: 0.001 }),
      spN(4200, 3000, 0.025, 0.05, 0.55, { q: 2, attack: 0.001 }),
    ],
    metal: [
      spP('sine', 1760, 1760, 0, 0.65, 0.42, { attack: 0.002 }),
      spP('sine', 3520, 3520, 0, 0.28, 0.14, { attack: 0.002 }),
      spP('sine', 4858, 4858, 0, 0.12, 0.09, { attack: 0.001 }),
    ],
    whoosh: [
      spN(400, 2600, 0, 0.36, 0.72, { q: 1.4, attack: 0.1 }),
    ],
    thud: [
      spN(600, 200, 0, 0.22, 0.7, { filter: 'lowpass', attack: 0.003 }),
      spP('sine', 110, 62, 0, 0.16, 0.45, { attack: 0.003, sweep: 1 }),
    ],
  });

  const SYNTH_SFX_KEYWORDS = Object.freeze([
    [/敲门|扣门|敲窗|敲击|叩门/, 'knock'],
    [/门铃|按铃/, 'doorbell'],
    [/来电|电话铃|响铃|手机响/, 'ring'],
    [/挂断|挂电话|忙音|嘟嘟/, 'hangup'],
    [/推门|开门|拉门|门轴|吱呀/, 'dooropen'],
    [/关门|甩门|锁门|落锁|车门/, 'door'],
    [/脚步|走近|走远|皮鞋|高跟鞋|跑/, 'footsteps'],
    [/碰杯|举杯|茶杯|杯子|放杯|放下杯|碗筷|瓷/, 'cup'],
    [/倒茶|倒水|斟茶|水花|泼水|淋浴|溅水/, 'pour'],
    [/翻书|翻页|纸张|信纸|展信|拆信|撕纸|写字/, 'paper'],
    [/衣料|衣袖|披衣|布料|起身|拉窗帘|摩擦/, 'rustle'],
    [/心跳|扑通/, 'heartbeat'],
    [/耳鸣/, 'tinnitus'],
    [/巴掌|耳光|扇/, 'slap'],
    [/重击|挥拳|打斗|击中|捶/, 'punch'],
    [/短信|微信|提示音|消息|通知|震动/, 'notify'],
    [/风铃|铃铛|铜铃|下课铃|上课铃|铃声/, 'chime'],
    [/火柴|打火机|点烛|点火|蜡烛/, 'candle'],
    [/拔剑|出鞘|剑鸣|刀锋|劈砍/, 'sword'],
    [/急刹|刹车|轮胎/, 'brake'],
    [/惊雷|打雷|雷声|雷鸣/, 'thunder'],
    [/闹钟|警报/, 'alarm'],
  ]);

  function resolveSynthSfxPreset(name) {
    const clean = String(name || '').trim();
    for (const [re, key] of SYNTH_SFX_KEYWORDS) {
      if (re.test(clean)) return SYNTH_SFX_PRESETS[key];
    }
    for (const ch of Array.from(clean)) {
      if ('砰轰咚嘭哐隆镗'.includes(ch)) return SYNTH_SFX_PRESETS.impact;
      if ('啪咔嚓喀噼劈啦'.includes(ch)) return SYNTH_SFX_PRESETS.crack;
      if ('叮铛当锵玎'.includes(ch)) return SYNTH_SFX_PRESETS.metal;
      if ('唰嗖呼哗飕刷'.includes(ch)) return SYNTH_SFX_PRESETS.whoosh;
    }
    return clean.includes('!') || clean.includes('！') || clean.length >= 4
      ? SYNTH_SFX_PRESETS.impact
      : SYNTH_SFX_PRESETS.thud;
  }

  function playSynthPartialsOnBus(partials) {
    const bus = ensureAudioBus();
    if (!bus || !Array.isArray(partials) || !partials.length) return 0;
    const ctx = bus.ctx;
    const base = ctx.currentTime + 0.015;
    let maxEnd = 0;
    for (const q of partials) {
      const at = base + q.start;
      const dur = q.duration;
      const peak = q.gain * 0.42;
      const attack = q.attack ?? 0.004;
      maxEnd = Math.max(maxEnd, q.start + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), at + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      gain.connect(bus.sfx);
      if (q.wave === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = getWhiteNoiseBuffer(ctx);
        src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = q.filter || 'bandpass';
        flt.Q.setValueAtTime(q.q ?? 1, at);
        flt.frequency.setValueAtTime(q.from, at);
        if (q.from !== q.to) flt.frequency.exponentialRampToValueAtTime(Math.max(40, q.to), at + dur * (q.sweep ?? 1));
        src.connect(flt);
        flt.connect(gain);
        src.onended = () => { try { src.disconnect(); flt.disconnect(); gain.disconnect(); } catch { /* ignore */ } };
        src.start(at, Math.random() * 1.5);
        src.stop(at + dur + 0.03);
      } else {
        const osc = ctx.createOscillator();
        osc.type = q.wave || 'sine';
        osc.frequency.setValueAtTime(q.from, at);
        if (q.from !== q.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, q.to), at + dur * (q.sweep ?? 0.6));
        osc.connect(gain);
        osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch { /* ignore */ } };
        osc.start(at);
        osc.stop(at + dur + 0.03);
      }
    }
    const ms = Math.round(maxEnd * 1000);
    if (ms > 0) pulseSfxDucking(ms + 120);
    return ms;
  }

  function findLocalSfxGroup(rawName) {
    const clean = String(rawName || '').trim();
    if (!clean) return null;
    const aliases = audioState.catalog?.sfxAliases || {};
    const mapped = aliases[clean] || clean;
    const norm = mapped.toLowerCase().replace(/\s+/g, '');
    const list = audioState.catalog?.sfx || [];
    let hit = list.find((g) => g.key === norm || g.label === mapped);
    if (!hit) hit = list.find((g) => norm.includes(g.key) || g.key.includes(norm));
    return hit || null;
  }

  async function playSfxByName(rawName) {
    if (!ttsState.config.sfxEnabled || !(Number(ttsState.config.sfxVolume ?? 0.8) > 0)) {
      return { played: false, durationMs: 0, source: 'muted' };
    }
    const bus = await resumeRadioAudioBus();
    if (!bus) return { played: false, durationMs: 0, source: 'none' };

    const group = findLocalSfxGroup(rawName);
    if (group && Array.isArray(group.variants) && group.variants.length) {
      const idx = (audioState.sfxVariantCursor.get(group.key) || 0) % group.variants.length;
      audioState.sfxVariantCursor.set(group.key, idx + 1);
      const chosen = group.variants[idx];
      const buf = await loadAudioBufferById(chosen.id);
      if (buf) {
        const src = bus.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(bus.sfx);
        src.onended = () => { try { src.disconnect(); } catch { /* ignore */ } };
        src.start();
        const ms = Math.round((buf.duration || 0.6) * 1000);
        pulseSfxDucking(Math.min(2000, ms + 120));
        return { played: true, durationMs: ms, source: 'local' };
      }
    }

    const ms = playSynthPartialsOnBus(resolveSynthSfxPreset(rawName));
    return { played: ms > 0, durationMs: ms, source: 'synth' };
  }

  // —— 混合持续环境底噪：本地循环音频优先 + 实时环境合成器 ——
  function stopAmbientNow(fadeSec = 0.8) {
    const fn = activeAmbientStop;
    activeAmbientStop = null;
    if (typeof fn === 'function') {
      try { fn(fadeSec); } catch { /* ignore */ }
    }
  }

  function startSynthAmbient(label) {
    const bus = ensureAudioBus();
    if (!bus) return null;
    const ctx = bus.ctx;
    const clean = String(label || '');
    const wrap = ctx.createGain();
    wrap.gain.setValueAtTime(0.0001, ctx.currentTime);
    wrap.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.1);
    wrap.connect(bus.ambient);

    const nodes = [wrap];
    const timers = [];
    const addNoiseLayer = (pink, type, freq, q, gainVal, lfoHz = 0, lfoDepth = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = pink ? getPinkNoiseBuffer(ctx) : getWhiteNoiseBuffer(ctx);
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.value = freq;
      flt.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      src.connect(flt);
      flt.connect(g);
      g.connect(wrap);
      src.start(0, Math.random() * 2);
      nodes.push(src, flt, g);
      if (lfoHz > 0 && lfoDepth > 0) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = lfoHz;
        depth.gain.value = lfoDepth;
        lfo.connect(depth);
        depth.connect(flt.frequency);
        lfo.start();
        nodes.push(lfo, depth);
      }
    };

    if (/雨|暴雨|细雨|雨夜/.test(clean)) {
      addNoiseLayer(true, 'bandpass', 1100, 0.55, 0.55, 0.14, 220);
      addNoiseLayer(false, 'highpass', 3200, 0.7, 0.16);
    } else if (/篝火|壁炉|炉火|柴火|火/.test(clean)) {
      addNoiseLayer(true, 'lowpass', 360, 0.8, 0.45, 0.35, 90);
      const t = setInterval(() => {
        if (!activeAmbientStop) return;
        try {
          const s = ctx.createBufferSource();
          s.buffer = getWhiteNoiseBuffer(ctx);
          const f = ctx.createBiquadFilter();
          f.type = 'highpass';
          f.frequency.value = 3200 + Math.random() * 2200;
          const g = ctx.createGain();
          const now = ctx.currentTime;
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.08 + Math.random() * 0.1, now + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
          s.connect(f); f.connect(g); g.connect(wrap);
          s.start(now, Math.random()); s.stop(now + 0.03);
        } catch { /* ignore */ }
      }, 420);
      timers.push(t);
    } else if (/海|浪|沙滩|港|码头/.test(clean)) {
      addNoiseLayer(true, 'lowpass', 580, 0.65, 0.55, 0.11, 260);
    } else if (/溪|泉|河|水/.test(clean)) {
      addNoiseLayer(true, 'bandpass', 1400, 0.9, 0.42, 0.22, 320);
    } else if (/钟表|钟|滴答|卧室|书房/.test(clean)) {
      addNoiseLayer(true, 'lowpass', 240, 0.7, 0.12);
      const t = setInterval(() => {
        if (!activeAmbientStop) return;
        try {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          const now = ctx.currentTime;
          o.type = 'triangle';
          o.frequency.setValueAtTime(1400, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.12, now + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
          o.connect(g); g.connect(wrap);
          o.start(now); o.stop(now + 0.04);
        } catch { /* ignore */ }
      }, 1000);
      timers.push(t);
    } else if (/咖啡|街|市|人声|酒馆|茶馆|食堂|餐厅/.test(clean)) {
      addNoiseLayer(true, 'bandpass', 620, 0.75, 0.46, 0.18, 120);
      addNoiseLayer(true, 'bandpass', 1500, 1.2, 0.18, 0.28, 160);
    } else if (/列车|火车|地铁|电车|车内/.test(clean)) {
      addNoiseLayer(true, 'lowpass', 280, 0.75, 0.52, 0.6, 55);
    } else {
      // 默认柔和风声/室内气场
      addNoiseLayer(true, 'bandpass', 480, 0.85, 0.36, 0.12, 160);
    }

    return (fadeSec = 0.8) => {
      for (const t of timers) clearInterval(t);
      const now = ctx.currentTime;
      try {
        wrap.gain.cancelScheduledValues(now);
        wrap.gain.setValueAtTime(Math.max(0.0001, wrap.gain.value), now);
        wrap.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.08, fadeSec));
      } catch { /* ignore */ }
      setTimeout(() => {
        for (const n of nodes) {
          try { n.stop?.(); } catch { /* ignore */ }
          try { n.disconnect?.(); } catch { /* ignore */ }
        }
      }, Math.round(fadeSec * 1000) + 120);
    };
  }

  async function setAmbientByName(rawName) {
    const clean = String(rawName || '').trim();
    if (!clean || /^(?:无|停|关|关闭|安静|静|none|off|stop)$/i.test(clean)) {
      audioState.currentAmbientLabel = '';
      stopAmbientNow(0.9);
      renderTtsMiniPlayer();
      return;
    }
    audioState.currentAmbientLabel = clean;
    renderTtsMiniPlayer();
    if (!ttsState.config.ambientEnabled || !(Number(ttsState.config.ambientVolume ?? 0.4) > 0)) {
      stopAmbientNow(0.4);
      return;
    }
    const bus = await resumeRadioAudioBus();
    if (!bus) return;
    stopAmbientNow(0.7);

    const norm = clean.toLowerCase().replace(/\s+/g, '');
    const list = audioState.catalog?.ambient || [];
    const hit = list.find((a) => a.key === norm || a.label === clean) || list.find((a) => norm.includes(a.key) || a.key.includes(norm));
    if (hit) {
      const buf = await loadAudioBufferById(hit.id);
      if (buf && audioState.currentAmbientLabel === clean && ttsState.config.ambientEnabled) {
        const ctx = bus.ctx;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.1);
        src.connect(g);
        g.connect(bus.ambient);
        src.start();
        activeAmbientStop = (fadeSec = 0.8) => {
          const now = ctx.currentTime;
          try {
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
            g.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.08, fadeSec));
          } catch { /* ignore */ }
          setTimeout(() => {
            try { src.stop(); } catch { /* ignore */ }
            try { src.disconnect(); g.disconnect(); } catch { /* ignore */ }
          }, Math.round(fadeSec * 1000) + 100);
        };
        return;
      }
    }
    if (audioState.currentAmbientLabel === clean && ttsState.config.ambientEnabled) {
      activeAmbientStop = startSynthAmbient(clean);
    }
  }

  // —— 背景音乐（BGM）：情绪池轮播 + 交叉淡入淡出 ——
  function resolveBgmTransitionSec(fromMood, toMood, isSilence) {
    if (isSilence) return SP_BGM_TRANSITIONS.silence;
    if (toMood === 'battle' && fromMood !== 'battle') return SP_BGM_TRANSITIONS.toBattle;
    if (fromMood === 'battle' && toMood !== 'battle') return SP_BGM_TRANSITIONS.fromBattle;
    if (toMood === 'sad' && fromMood !== 'sad') return SP_BGM_TRANSITIONS.toSad;
    if ((toMood === 'tense' || toMood === 'eerie') && toMood !== fromMood) return SP_BGM_TRANSITIONS.toTense;
    return SP_BGM_TRANSITIONS.normal;
  }

  function pickBgmTrackForMood(mood, { skip = false } = {}) {
    const all = (audioState.catalog?.bgmTracks || []).filter((t) => t && t.available);
    if (!all.length) return null;
    const pack = ttsState.config.bgmPack || 'modern';
    const sup = Array.isArray(ttsState.config.bgmSupplementPacks) ? ttsState.config.bgmSupplementPacks : [];
    const allowed = pack === 'all'
      ? all
      : all.filter((t) => !(t.packs && t.packs.length) || t.packs.some((p) => p === pack || sup.includes(p)));
    const basePool = allowed.length ? allowed : all;
    const near = SP_BGM_MOOD_FALLBACK[mood] || [];

    const scored = basePool.map((t) => {
      let s = 0;
      const moods = Array.isArray(t.moods) ? t.moods : [];
      if (moods.includes(mood)) s += 6;
      else if (moods.some((m) => near.includes(m))) s += 2;
      else if (!moods.length) s += 1;
      if (t.source === 'custom') s += 1;
      return { track: t, score: s };
    });
    const best = Math.max(...scored.map((x) => x.score));
    let pool = scored.filter((x) => x.score >= Math.max(1, best - 1)).map((x) => x.track);
    if (!pool.length) pool = basePool;

    const curId = audioState.currentBgmTrack?.id || '';
    if (!skip && curId && pool.some((t) => t.id === curId) && activeBgmSession) {
      return audioState.currentBgmTrack;
    }
    const candidates = skip && pool.length > 1 ? pool.filter((t) => t.id !== curId) : pool;
    let pick = candidates.find((t) => !audioState.playedBgmIds.includes(t.id));
    if (!pick) {
      audioState.playedBgmIds = audioState.playedBgmIds.filter((id) => !pool.some((t) => t.id === id));
      pick = candidates[0] || pool[0];
    }
    if (pick) {
      audioState.playedBgmIds = [...audioState.playedBgmIds.filter((id) => id !== pick.id), pick.id].slice(-24);
    }
    return pick || null;
  }

  function stopBgmNow(fadeSec = 1.0) {
    activeBgmSeq += 1;
    const cur = activeBgmSession;
    activeBgmSession = null;
    if (cur && typeof cur.stop === 'function') {
      try { cur.stop(fadeSec); } catch { /* ignore */ }
    }
  }

  async function applyBgmCue(rawCue, { skip = false } = {}) {
    const clean = String(rawCue || '').trim();
    if (!clean) return;
    if (SP_BGM_SILENCE_WORDS.has(clean.toLowerCase())) {
      audioState.currentBgmSilent = true;
      audioState.currentBgmTrack = null;
      stopBgmNow(SP_BGM_TRANSITIONS.silence.out);
      renderTtsMiniPlayer();
      return;
    }
    const mood = SP_BGM_MOOD_ALIASES[clean] || SP_BGM_MOOD_ALIASES[clean.toLowerCase()] || 'daily';
    const prevMood = audioState.currentBgmMood;
    audioState.currentBgmMood = mood;
    audioState.currentBgmSilent = false;

    if (!ttsState.config.bgmEnabled || !(Number(ttsState.config.bgmVolume ?? 0.45) > 0)) {
      stopBgmNow(0.4);
      renderTtsMiniPlayer();
      return;
    }
    if (!audioState.catalogLoaded && state.bridgeWin) {
      await refreshAudioCatalog({ silent: true });
    }
    const track = pickBgmTrackForMood(mood, { skip });
    if (!track) {
      renderTtsMiniPlayer();
      return;
    }
    if (!skip && activeBgmSession && activeBgmSession.id === track.id) {
      audioState.currentBgmTrack = track;
      renderTtsMiniPlayer();
      return;
    }

    const seq = ++activeBgmSeq;
    const bus = await resumeRadioAudioBus();
    if (!bus || seq !== activeBgmSeq) return;
    const buf = await loadAudioBufferById(track.id);
    if (!buf || seq !== activeBgmSeq || !ttsState.config.bgmEnabled || audioState.currentBgmSilent) return;

    const tr = resolveBgmTransitionSec(prevMood, mood, false);
    const oldSession = activeBgmSession;
    if (oldSession && typeof oldSession.stop === 'function') {
      try { oldSession.stop(tr.out); } catch { /* ignore */ }
    }

    const ctx = bus.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + Math.max(0.15, tr.in));
    src.connect(gain);
    gain.connect(bus.bgm);
    src.start();

    activeBgmSession = {
      id: track.id,
      track,
      stop(fadeSec = 1.0) {
        const tNow = ctx.currentTime;
        try {
          gain.gain.cancelScheduledValues(tNow);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), tNow);
          gain.gain.linearRampToValueAtTime(0.0001, tNow + Math.max(0.08, fadeSec));
        } catch { /* ignore */ }
        setTimeout(() => {
          try { src.stop(); } catch { /* ignore */ }
          try { src.disconnect(); gain.disconnect(); } catch { /* ignore */ }
        }, Math.round(fadeSec * 1000) + 120);
      },
    };
    audioState.currentBgmTrack = track;
    renderTtsMiniPlayer();
  }

  function skipBgmTrackNow() {
    const mood = audioState.currentBgmMood || 'daily';
    if (!ttsState.config.bgmEnabled) {
      saveTtsConfig({ bgmEnabled: true });
    }
    applyBgmCue(mood, { skip: true }).then(() => {
      if (audioState.currentBgmTrack) {
        showToast(`已切换：${audioState.currentBgmTrack.name}`);
      } else {
        showToast('暂无可切换的本地配乐');
      }
    });
  }

  function resetRadioSoundscapeOnStop({ keepAmbientAndBgm = false } = {}) {
    clearTimeout(activeSfxTimer);
    activeSfxTimer = null;
    setVoiceDucking(false, { immediate: true });
    if (!keepAmbientAndBgm) {
      stopAmbientNow(0.9);
      stopBgmNow(1.1);
      audioState.currentAmbientLabel = '';
      audioState.currentBgmTrack = null;
    }
  }

  // =========================================================================
  // 单实例音频播放器 + Media Session + 预加载调度
  // =========================================================================
  function ensureTtsAudioElement() {
    if (!ttsAudioEl) {
      ttsAudioEl = document.createElement('audio');
      ttsAudioEl.preload = 'auto';
      ttsAudioEl.setAttribute('playsinline', '');
      try { ttsAudioEl.preservesPitch = true; } catch { /* ignore */ }
      ttsAudioEl.addEventListener('ended', () => {
        if (ttsState.status !== 'playing') return;
        setVoiceDucking(false);
        if (ttsState.currentIndex + 1 < ttsState.segments.length) {
          playTtsSegmentAt(ttsState.currentIndex + 1, ttsState.sessionId);
        } else {
          const nextQueued = queuedAutoFloor;
          queuedAutoFloor = null;
          const keepMood = !nextQueued && ttsState.config.bgmAfterTurn === 'keep';
          stopTtsPlayback({ keepVisible: false, preserveQueue: true, keepSoundscape: Boolean(nextQueued || keepMood) });
          if (nextQueued && ttsState.config.autoPlay) {
            startParagraphsTtsPlayback(nextQueued.fKey, nextQueued.paragraphs, nextQueued.floorEl || null, {
              isAuto: true,
              digest: nextQueued.digest,
            });
          } else {
            showToast('本段朗读完成');
          }
        }
      });
      ttsAudioEl.addEventListener('pause', () => {
        if (ttsState.status === 'playing' && !ttsAudioEl.ended) {
          setVoiceDucking(false, { immediate: true });
          ttsState.status = 'paused';
          renderTtsMiniPlayer();
          syncTtsFloorButtons();
        }
      });
      ttsAudioEl.addEventListener('play', () => {
        setVoiceDucking(true);
        if (ttsState.status === 'paused' || ttsState.status === 'loading') {
          ttsState.status = 'playing';
          renderTtsMiniPlayer();
          syncTtsFloorButtons();
        }
      });
    }
    return ttsAudioEl;
  }

  const TTS_SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  let ttsAudioUnlocked = false;
  let ttsUnlockGen = 0;

  function unlockMobileAudio() {
    resumeRadioAudioBus();
    const audio = ensureTtsAudioElement();
    try {
      audio.playbackRate = ttsState.config.speed || 1.0;
      if (ttsAudioUnlocked) return;
      const myGen = ++ttsUnlockGen;
      audio.muted = true;
      audio.src = TTS_SILENT_WAV;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          ttsAudioUnlocked = true;
          if (myGen === ttsUnlockGen) {
            try { audio.pause(); } catch { /* ignore */ }
          }
          audio.muted = false;
        }).catch(() => {
          if (myGen === ttsUnlockGen) audio.muted = false;
        });
      } else {
        ttsAudioUnlocked = true;
        audio.muted = false;
      }
    } catch { /* ignore */ }
  }

  function updateTtsMediaSession(seg) {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const title = seg ? `${seg.speaker || '旁白'} · ${seg.text.slice(0, 24)}` : '故事月台语音朗读';
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist: seg ? getVoiceDisplayName(seg.voiceId) : '故事月台',
          album: state.data?.activeSave || '故事月台朗读',
        });
      }
      navigator.mediaSession.setActionHandler('play', () => toggleTtsPlayPause());
      navigator.mediaSession.setActionHandler('pause', () => toggleTtsPlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => stepTtsSegment(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => stepTtsSegment(1));
      navigator.mediaSession.setActionHandler('stop', () => stopTtsPlayback());
    } catch { /* ignore */ }
  }

  function revokeActiveBlobUrl() {
    if (ttsActiveBlobUrl) {
      try { URL.revokeObjectURL(ttsActiveBlobUrl); } catch { /* ignore */ }
      ttsActiveBlobUrl = '';
    }
  }

  function stopTtsPlayback({ keepVisible = false, preserveQueue = false, keepSoundscape = false } = {}) {
    if (!preserveQueue) queuedAutoFloor = null;
    if (ttsState.floorKey) {
      markFloorAutoHandled(ttsState.floorKey);
    }
    ttsState.sessionId += 1;
    ttsPrefetchTasks.clear();
    resetRadioSoundscapeOnStop({ keepAmbientAndBgm: Boolean(keepSoundscape) });
    if (ttsAudioEl) {
      try { ttsAudioEl.pause(); } catch { /* ignore */ }
      try { ttsAudioEl.removeAttribute('src'); ttsAudioEl.load(); } catch { /* ignore */ }
    }
    revokeActiveBlobUrl();
    ttsState.status = 'idle';
    ttsState.isAutoSession = false;
    ttsState.errorText = '';
    ttsState.readyCount = 0;
    ttsState.readyTarget = 1;
    if (!keepVisible) {
      ttsState.floorEl = null;
      ttsState.floorKey = '';
      ttsState.segments = [];
      ttsState.currentIndex = -1;
      ttsState.playlistOpen = false;
      ttsState.editingSegIdx = -1;
      ttsState.panelOpen = false;
    }
    syncTtsFloorButtons();
    renderTtsMiniPlayer();
    registerWithQrDock();
  }

  // 单路串行持续蓄水：启动后顺序把整楼所有剩余句段持续合成并缓存，直到整楼就绪或停止切楼
  function startContinuousTtsSynthesis(startIndex, sessionId, targetBuffer) {
    const total = ttsState.segments.length;
    const spokenTotal = ttsState.segments.slice(startIndex).filter((s) => s && s.kind !== 'sfx' && s.kind !== 'cue').length;
    ttsState.readyCount = 0;
    ttsState.readyTarget = Math.max(1, Math.min(Math.max(1, spokenTotal), targetBuffer));
    let startedPlayback = false;

    if (spokenTotal === 0) {
      startedPlayback = true;
      playTtsSegmentAt(startIndex, sessionId);
      return;
    }

    (async () => {
      for (let i = startIndex; i < total; i += 1) {
        if (sessionId !== ttsState.sessionId) return;
        const seg = ttsState.segments[i];
        if (!seg) break;
        if (seg.kind === 'sfx' || seg.kind === 'cue') continue;
        const slotKey = `${sessionId}:${i}`;
        try {
          let blob = ttsPrefetchTasks.get(slotKey);
          if (!blob) {
            blob = await enqueueTtsSynthesis(seg.text, seg.voiceId, sessionId);
            if (sessionId !== ttsState.sessionId) return;
            if (blob) ttsPrefetchTasks.set(slotKey, blob);
          }
          ttsState.readyCount += 1;
          if (!startedPlayback && ttsState.status === 'preparing') {
            if (ttsState.readyCount >= ttsState.readyTarget) {
              startedPlayback = true;
              playTtsSegmentAt(startIndex, sessionId);
            } else {
              renderTtsMiniPlayer();
              syncTtsFloorButtons();
            }
          }
        } catch (err) {
          if (sessionId !== ttsState.sessionId) return;
          if (!startedPlayback && ttsState.readyCount === 0) {
            const msg = err?.message || '语音合成失败';
            ttsState.status = 'error';
            ttsState.errorText = msg;
            ttsState.panelOpen = true;
            renderTtsMiniPlayer();
            syncTtsFloorButtons();
            showToast(msg);
            return;
          }
        }
      }
      if (sessionId === ttsState.sessionId && !startedPlayback && ttsState.status === 'preparing') {
        startedPlayback = true;
        playTtsSegmentAt(startIndex, sessionId);
      }
    })();
  }

  function replayPrecedingCues(targetIndex) {
    let lastBgm = '';
    let lastAmb = '';
    for (let i = 0; i < targetIndex; i += 1) {
      const s = ttsState.segments[i];
      if (!s || s.kind !== 'cue') continue;
      if (s.cueType === 'bgm') lastBgm = s.cueValue;
      else if (s.cueType === 'ambient') lastAmb = s.cueValue;
    }
    if (lastBgm) applyBgmCue(lastBgm);
    if (lastAmb) setAmbientByName(lastAmb);
  }

  async function playTtsSegmentAt(index, sessionId) {
    if (sessionId !== ttsState.sessionId) return;
    clearTimeout(activeSfxTimer);
    activeSfxTimer = null;
    const seg = ttsState.segments[index];
    if (!seg) {
      const keepMood = ttsState.config.bgmAfterTurn === 'keep';
      stopTtsPlayback({ keepVisible: false, keepSoundscape: keepMood });
      showToast('本段朗读完成');
      return;
    }
    ttsState.currentIndex = index;

    // 1. 状态切换节点（背景音乐 / 环境底噪）：后台触发，不阻塞朗读
    if (seg.kind === 'cue') {
      if (seg.cueType === 'bgm') applyBgmCue(seg.cueValue);
      else if (seg.cueType === 'ambient') setAmbientByName(seg.cueValue);
      if (index + 1 < ttsState.segments.length) {
        playTtsSegmentAt(index + 1, sessionId);
      } else {
        const keepMood = ttsState.config.bgmAfterTurn === 'keep';
        stopTtsPlayback({ keepVisible: false, keepSoundscape: keepMood });
        showToast('本段朗读完成');
      }
      return;
    }

    // 2. 瞬时音效节点：按本地优先 + 实时合成兜底播放，自然衔接下一句
    if (seg.kind === 'sfx') {
      ttsState.status = 'playing';
      ttsState.errorText = '';
      renderTtsMiniPlayer();
      syncTtsFloorButtons();
      const sfxRes = await playSfxByName(seg.sfxName || seg.text);
      if (sessionId !== ttsState.sessionId) return;
      const waitMs = sfxRes.played ? Math.min(720, Math.max(240, Math.round((sfxRes.durationMs || 450) * 0.72))) : 0;
      const advance = () => {
        if (sessionId !== ttsState.sessionId) return;
        if (index + 1 < ttsState.segments.length) {
          playTtsSegmentAt(index + 1, sessionId);
        } else {
          const keepMood = ttsState.config.bgmAfterTurn === 'keep';
          stopTtsPlayback({ keepVisible: false, keepSoundscape: keepMood });
          showToast('本段朗读完成');
        }
      };
      if (waitMs > 0) {
        activeSfxTimer = setTimeout(advance, waitMs);
      } else {
        advance();
      }
      return;
    }

    const slotKey = `${sessionId}:${index}`;
    const readyBlob = ttsPrefetchTasks.get(slotKey);
    if (!readyBlob) {
      ttsState.status = 'loading';
      ttsState.errorText = '';
      renderTtsMiniPlayer();
      syncTtsFloorButtons();
    }

    try {
      const blob = readyBlob || await enqueueTtsSynthesis(seg.text, seg.voiceId, sessionId);
      if (sessionId !== ttsState.sessionId) return;
      if (!blob) {
        if (index + 1 < ttsState.segments.length) return playTtsSegmentAt(index + 1, sessionId);
        stopTtsPlayback();
        return;
      }
      ttsPrefetchTasks.set(slotKey, blob);
      const audio = ensureTtsAudioElement();
      attachVoiceElementToBus(audio);
      await resumeRadioAudioBus();
      const filterMode = seg.voiceFilter || (seg.isThought ? 'thought' : '');
      applyVoiceChainForMode(filterMode);
      ttsUnlockGen += 1;
      revokeActiveBlobUrl();
      ttsActiveBlobUrl = URL.createObjectURL(blob);
      audio.muted = false;
      audio.volume = voiceSourceNode ? 1.0 : (seg.isThought ? 0.7 : 1.0);
      audio.src = ttsActiveBlobUrl;
      audio.playbackRate = ttsState.config.speed || 1.0;
      try { audio.preservesPitch = true; } catch { /* ignore */ }
      try {
        await audio.play();
      } catch (playErr) {
        if (sessionId !== ttsState.sessionId) return;
        if (playErr?.name === 'AbortError') {
          await new Promise((r) => setTimeout(r, 80));
          if (sessionId !== ttsState.sessionId) return;
          await audio.play();
        } else {
          throw playErr;
        }
      }
      ttsAudioUnlocked = true;
      if (sessionId !== ttsState.sessionId) return;
      setVoiceDucking(true);
      ttsState.status = 'playing';
      updateTtsMediaSession(seg);
      renderTtsMiniPlayer();
      syncTtsFloorButtons();
    } catch (err) {
      if (sessionId !== ttsState.sessionId) return;
      if (err?.name === 'AbortError') return;
      if (err?.name === 'NotAllowedError') {
        ttsState.status = 'ready';
        ttsState.errorText = '音频已准备好，轻点胶囊即可开播';
        renderTtsMiniPlayer();
        syncTtsFloorButtons();
        showToast('音频已就绪，轻点底部「点此开播」即可收听');
        return;
      }
      const msg = err?.message || '语音合成失败';
      ttsState.status = 'error';
      ttsState.errorText = msg;
      ttsState.panelOpen = true;
      renderTtsMiniPlayer();
      syncTtsFloorButtons();
      showToast(msg);
    }
  }

  function toggleTtsPlayPause() {
    if (ttsState.status === 'playing' && ttsAudioEl) {
      clearTimeout(activeSfxTimer);
      activeSfxTimer = null;
      ttsAudioEl.pause();
      setVoiceDucking(false, { immediate: true });
      ttsState.status = 'paused';
      renderTtsMiniPlayer();
      syncTtsFloorButtons();
      return;
    }
    if (ttsState.status === 'paused' && ttsAudioEl && ttsAudioEl.src) {
      resumeRadioAudioBus();
      ttsAudioEl.playbackRate = ttsState.config.speed || 1.0;
      ttsAudioEl.play().then(() => {
        setVoiceDucking(true);
        ttsState.status = 'playing';
        renderTtsMiniPlayer();
        syncTtsFloorButtons();
      }).catch(() => {
        playTtsSegmentAt(Math.max(0, ttsState.currentIndex), ttsState.sessionId);
      });
      return;
    }
    if ((ttsState.status === 'ready' || ttsState.status === 'error') && ttsState.segments.length) {
      unlockMobileAudio();
      playTtsSegmentAt(Math.max(0, ttsState.currentIndex), ttsState.sessionId);
    }
  }

  function stepTtsSegment(delta) {
    if (!ttsState.segments.length) return;
    let nextIdx = ttsState.currentIndex + delta;
    while (nextIdx >= 0 && nextIdx < ttsState.segments.length && ttsState.segments[nextIdx]?.kind === 'cue') {
      nextIdx += delta > 0 ? 1 : -1;
    }
    nextIdx = Math.max(0, Math.min(ttsState.segments.length - 1, nextIdx));
    replayPrecedingCues(nextIdx);
    playTtsSegmentAt(nextIdx, ttsState.sessionId);
  }

  function notifySubframeMarkHandled(floorKey = '', seedBaseline = false) {
    const msg = { type: 'sp-tts-sub-mark-handled', floorKey: String(floorKey || ''), seedBaseline: Boolean(seedBaseline) };
    if (ttsSubframeWin) {
      try { ttsSubframeWin.postMessage(msg, '*'); } catch { ttsSubframeWin = null; }
    }
    postToChildFrames(msg);
  }

  function markFloorAutoHandled(floorKey = '', digest = '') {
    const k = String(floorKey || '').trim();
    const d = String(digest || '').trim();
    if (k) {
      autoHandledFloorKeys.add(k);
      if (autoHandledFloorKeys.size > 160) {
        const first = autoHandledFloorKeys.values().next().value;
        autoHandledFloorKeys.delete(first);
      }
      notifySubframeMarkHandled(k, false);
    }
    if (d) {
      autoHandledDigests.add(d);
      if (autoHandledDigests.size > 160) {
        const first = autoHandledDigests.values().next().value;
        autoHandledDigests.delete(first);
      }
    }
  }

  function seedTopAutoBaseline(floorsInput) {
    const floors = Array.isArray(floorsInput) ? floorsInput : findAiFloorElements();
    for (const el of floors) {
      topBaselineFloors.add(el);
      autoHandledFloorKeys.add(getFloorKey(el));
    }
    topPrevFloorsRef = floors.slice();
    topBaselineReady = true;
    topAutoPending = null;
    clearTimeout(topAutoTimer);
  }

  function scheduleTopAutoCheck(delayMs = SP_AUTO_PLAY_IDLE_MS) {
    clearTimeout(topAutoTimer);
    topAutoTimer = setTimeout(() => {
      try { evaluateTopAutoPlay(); } catch { /* ignore */ }
    }, Math.max(250, delayMs));
  }

  function evaluateTopAutoPlay() {
    if (!ttsState.config.autoPlay || !topAutoPending) return;
    const { el, fKey, lastDigest, lastParagraphs, lastChangedAt } = topAutoPending;
    if (autoHandledFloorKeys.has(fKey)) {
      topAutoPending = null;
      return;
    }
    const stillConnected = Boolean(el && el.isConnected);
    let paragraphs = Array.isArray(lastParagraphs) ? lastParagraphs : [];
    let curDigest = lastDigest || '';
    if (stillConnected) {
      const freshParas = extractFloorParagraphs(el);
      const freshDigest = computeAutoFloorDigest(freshParas);
      if (freshDigest) {
        paragraphs = freshParas;
        topAutoPending.lastParagraphs = freshParas.slice();
        if (freshDigest !== lastDigest) {
          topAutoPending.lastDigest = freshDigest;
          topAutoPending.lastChangedAt = Date.now();
          scheduleTopAutoCheck(SP_AUTO_PLAY_IDLE_MS);
          return;
        }
        curDigest = freshDigest;
      }
    } else if (!paragraphs.length || !isEligibleAutoFloorParagraphs(paragraphs)) {
      topAutoPending = null;
      return;
    }
    const generating = isDocumentCurrentlyGenerating(document, readLiveAgentBundleFromDoc(document)?.state);
    const elapsed = Date.now() - lastChangedAt;
    if (stillConnected) {
      const requiredIdle = generating ? SP_AUTO_PLAY_WHILE_BUSY_MS : SP_AUTO_PLAY_IDLE_MS;
      if (elapsed < requiredIdle) {
        scheduleTopAutoCheck(requiredIdle - elapsed + 60);
        return;
      }
    }
    topAutoPending = null;
    if (!isEligibleAutoFloorParagraphs(paragraphs)) return;
    if (el) topBaselineFloors.add(el);
    startParagraphsTtsPlayback(fKey, paragraphs, stillConnected ? el : null, { isAuto: true, digest: curDigest || computeAutoFloorDigest(paragraphs) });
  }

  function trackTopFloorsForAutoPlay(floors) {
    if (!topBaselineReady) {
      seedTopAutoBaseline(floors);
      return;
    }
    const prevConnected = topPrevFloorsRef.filter((n) => n && n.isConnected).length;
    const switchedConversation = (topPrevFloorsRef.length > 0 && prevConnected === 0 && floors.length > 0)
      || (floors.length < topPrevFloorsRef.length && prevConnected === 0);
    if (switchedConversation) {
      seedTopAutoBaseline(floors);
      return;
    }
    topPrevFloorsRef = floors.slice();
    if (!floors.length) return;
    if (!ttsState.config.autoPlay) {
      for (const el of floors) topBaselineFloors.add(el);
      topAutoPending = null;
      clearTimeout(topAutoTimer);
      return;
    }
    let targetEl = null;
    let targetKey = '';
    let targetDigest = '';
    let targetParas = null;
    for (let i = floors.length - 1; i >= 0; i -= 1) {
      const el = floors[i];
      const fKey = getFloorKey(el);
      if (autoHandledFloorKeys.has(fKey) || topBaselineFloors.has(el)) continue;
      const paragraphs = extractFloorParagraphs(el);
      const digest = computeAutoFloorDigest(paragraphs);
      if (!digest || !isEligibleAutoFloorParagraphs(paragraphs)) continue;
      targetEl = el;
      targetKey = fKey;
      targetDigest = digest;
      targetParas = paragraphs;
      break;
    }
    if (!targetEl) {
      if (topAutoPending && topAutoPending.el && !topAutoPending.el.isConnected) {
        scheduleTopAutoCheck(300);
      }
      return;
    }
    if (!topAutoPending || topAutoPending.fKey !== targetKey) {
      topAutoPending = { el: targetEl, fKey: targetKey, lastDigest: targetDigest, lastParagraphs: targetParas.slice(), lastChangedAt: Date.now() };
      scheduleTopAutoCheck(SP_AUTO_PLAY_IDLE_MS);
    } else if (topAutoPending.lastDigest !== targetDigest) {
      topAutoPending.el = targetEl;
      topAutoPending.lastDigest = targetDigest;
      topAutoPending.lastParagraphs = targetParas.slice();
      topAutoPending.lastChangedAt = Date.now();
      scheduleTopAutoCheck(SP_AUTO_PLAY_IDLE_MS);
    }
  }

  function extractPageConversationId() {
    if (ttsSubframeCid) return ttsSubframeCid;
    const re = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const sources = [String(location.href || ''), String(ttsSubframeHref || '')];
    for (const src of sources) {
      const m = src.match(re);
      if (m && m[0]) return m[0];
    }
    return '';
  }

  function resetBridgeAutoBaseline() {
    bridgeAutoScope = '';
    bridgeAutoBaselineReady = false;
    bridgeAutoLastDigest = '';
  }

  async function pollBridgeLatestTurnForAutoPlay() {
    if (!ttsState.config.autoPlay || !state.bridgeWin || document.hidden) return;
    if (bridgeAutoPollInFlight) return;
    const saveName = String(state.data?.activeSave || '').trim();
    const cid = extractPageConversationId();
    if (!saveName && !cid) return;
    const scope = `${saveName}|${cid}`;
    if (scope !== bridgeAutoScope) {
      bridgeAutoScope = scope;
      bridgeAutoBaselineReady = false;
      bridgeAutoLastDigest = '';
    }
    bridgeAutoPollInFlight = true;
    try {
      const res = await sendBridgeAction('getLatestTtsTurn', {
        saveName,
        ...(cid ? { cid } : {}),
        ...(bridgeAutoBaselineReady && bridgeAutoLastDigest ? { knownDigest: bridgeAutoLastDigest } : {}),
      }, 8000);
      if (!res?.ok) return;
      if (res.empty) {
        bridgeAutoBaselineReady = true;
        bridgeAutoLastDigest = '';
        return;
      }
      const paragraphs = Array.isArray(res.paragraphs) ? res.paragraphs : [];
      const digest = String(res.digest || computeAutoFloorDigest(paragraphs) || '').trim();
      const ageMs = Number(res.ageMs || 0);
      const isFreshAfterSend = Boolean(
        digest
        && ageMs > 0
        && ageMs <= 20000
        && lastUserSendTs > 0
        && (Date.now() - lastUserSendTs) <= 300000
      );
      if (!bridgeAutoBaselineReady) {
        bridgeAutoBaselineReady = true;
        bridgeAutoLastDigest = digest;
        if (!isFreshAfterSend) {
          if (digest) markFloorAutoHandled('', digest);
          return;
        }
      } else if (res.unchanged || !digest || digest === bridgeAutoLastDigest) {
        return;
      } else {
        bridgeAutoLastDigest = digest;
      }
      if (!ttsState.config.autoPlay) return;
      if (!paragraphs.length || !isEligibleAutoFloorParagraphs(paragraphs)) return;
      if (autoHandledDigests.has(digest)) return;
      if (ttsState.status !== 'idle') {
        markFloorAutoHandled('', digest);
        return;
      }
      const fKey = `bridge_${digest.slice(0, 16)}`;
      startParagraphsTtsPlayback(fKey, paragraphs, null, { isAuto: true, digest });
    } catch {
      /* 桥接未就绪或短暂超时静默忽略，等下次轮询 */
    } finally {
      bridgeAutoPollInFlight = false;
    }
  }

  function toggleAutoPlaySetting(nextOn) {
    const on = Boolean(nextOn);
    if (on) {
      unlockMobileAudio();
      seedTopAutoBaseline();
      notifySubframeMarkHandled('', true);
      resetBridgeAutoBaseline();
    }
    saveTtsConfig({ autoPlay: on });
    if (on) {
      setTimeout(() => { pollBridgeLatestTurnForAutoPlay(); }, 120);
    }
    renderTtsMiniPlayer();
    if (state.open && state.module === 'tts' && state.ttsTab === 'play') renderDrawer();
    const missingConn = on && (!ttsState.config.baseUrl || !ttsState.config.apiKey);
    showToast(missingConn
      ? '已开启自动朗读，请先在「连接」页填写服务地址与 API Key'
      : (on ? '已开启正文生成后自动朗读' : '已关闭自动朗读'));
  }

  function startParagraphsTtsPlayback(fKey, paragraphs, floorEl = null, opts = {}) {
    const isAuto = Boolean(opts?.isAuto);
    const digest = String(opts?.digest || computeAutoFloorDigest(paragraphs) || '').trim();
    if (!ttsState.config.baseUrl || !ttsState.config.apiKey) {
      if (isAuto) return;
      showToast('请先在月台语音朗读连接页填写服务地址与 API Key');
      state.module = 'tts';
      state.ttsTab = 'connect';
      toggleOpen(true);
      return;
    }
    if (isAuto) {
      if (!ttsState.config.autoPlay) return;
      if ((fKey && autoHandledFloorKeys.has(fKey)) || (digest && autoHandledDigests.has(digest))) return;
      if (ttsState.status !== 'idle') {
        queuedAutoFloor = { fKey, paragraphs: Array.isArray(paragraphs) ? paragraphs.slice() : [], floorEl, digest };
        return;
      }
    } else if (fKey && ttsState.floorKey === fKey && (ttsState.status === 'playing' || ttsState.status === 'paused' || ttsState.status === 'ready')) {
      toggleTtsPlayPause();
      return;
    }
    if (!isAuto) unlockMobileAudio();
    const segments = parseProseToTtsSegments(Array.isArray(paragraphs) ? paragraphs : []);
    if (!segments.length) {
      if (isAuto) {
        markFloorAutoHandled(fKey, digest);
        return;
      }
      showToast(ttsState.config.readMode !== 'full' && ttsState.config.scope === 'dialogue'
        ? '未检测到带标记的台词，可切到完整朗读'
        : '这一楼没有可朗读的正文');
      return;
    }
    markFloorAutoHandled(fKey, digest);
    if (floorEl) topBaselineFloors.add(floorEl);
    const sid = ++ttsState.sessionId;
    ttsPrefetchTasks.clear();
    ttsState.isAutoSession = isAuto;
    ttsState.floorEl = floorEl;
    ttsState.floorKey = fKey || `floor_${Date.now()}`;
    ttsState.segments = segments;
    ttsState.currentIndex = 0;
    ttsState.playlistOpen = false;
    ttsState.editingSegIdx = -1;
    ttsState.errorText = '';
    const cfg = ttsState.config;
    const target = cfg.bufferMode === 'full'
      ? segments.length
      : (cfg.bufferMode === 'stream' ? 1 : Math.min(segments.length, Math.max(2, Math.min(5, Number(cfg.bufferCount || 3)))));
    ttsState.readyCount = 0;
    ttsState.readyTarget = target;
    ttsState.status = target > 1 ? 'preparing' : 'loading';
    if (!isAuto && cfg.bufferMode === 'full' && target > 1) ttsState.panelOpen = true;
    renderTtsMiniPlayer();
    syncTtsFloorButtons();
    startContinuousTtsSynthesis(0, sid, target);
  }

  function startFloorTtsPlayback(floorEl) {
    if (!floorEl) {
      showToast('未找到可朗读的回复内容');
      return;
    }
    const fKey = getFloorKey(floorEl);
    const paragraphs = extractFloorParagraphs(floorEl);
    startParagraphsTtsPlayback(fKey, paragraphs, floorEl);
  }

  function broadcastTtsStateToSubframes() {
    const tk = state.tokens || CREAM_THEMES.sage;
    const showBtn = ttsState.config.showFloorButton !== false;
    const msg = {
      type: 'sp-tts-sub-sync',
      showFloorButton: showBtn,
      enabled: showBtn,
      hideSpeakerTags: ttsState.config.hideSpeakerTags !== false,
      hideSoundTags: ttsState.config.hideSoundTags !== false,
      autoPlay: Boolean(ttsState.config.autoPlay),
      themeVars: {
        '--sp-tts-field': tk.field,
        '--sp-tts-highlight': tk.highlight,
        '--sp-tts-ink-2': tk.ink2,
        '--sp-tts-ink-3': tk.ink3,
        '--sp-tts-accent': tk.accent,
        '--sp-tts-on-accent': tk.onAccent,
      },
      activeFloorKey: ttsState.floorKey || '',
      status: ttsState.status || 'idle',
      currentIndex: Math.max(0, ttsState.currentIndex),
      total: ttsState.segments.length,
      readyCount: ttsState.readyCount || 0,
      readyTarget: ttsState.readyTarget || 0,
      capsuleShimmer: isTtsCapsuleShimmerActive(),
      capsuleDark: state.tokens?.mode === 'dark',
      shimmerTone: tk.tone || tk.accent || '',
      shimmerBase: tk.popover || tk.raised || '',
      shimmerFg: tk.ink || tk.ink2 || '',
      dockLabel: buildTtsDockLabel(),
    };
    if (ttsSubframeWin) {
      try { ttsSubframeWin.postMessage(msg, '*'); } catch { ttsSubframeWin = null; }
    }
    postToChildFrames(msg);
  }

  function requestLatestFloorPlayback() {
    if (!ttsState.config.baseUrl || !ttsState.config.apiKey) {
      showToast('请先在「月台 → 语音朗读 → 连接」填写服务地址与 API Key');
      state.module = 'tts';
      state.ttsTab = 'connect';
      toggleOpen(true);
      return;
    }
    unlockMobileAudio();
    const fallbackDomLatest = () => {
      const localFloors = findAiFloorElements();
      if (localFloors.length) {
        startFloorTtsPlayback(localFloors[localFloors.length - 1]);
        return;
      }
      const req = { type: 'sp-tts-sub-request-latest' };
      if (ttsSubframeWin) {
        try { ttsSubframeWin.postMessage(req, '*'); return; } catch { ttsSubframeWin = null; }
      }
      postToChildFrames(req);
      if (!ttsState.subframeFloorCount) {
        showToast('当前页未找到可朗读的 AI 回复');
      }
    };
    const saveName = String(state.data?.activeSave || '').trim();
    const cid = extractPageConversationId();
    if (state.bridgeWin && (saveName || cid)) {
      sendBridgeAction('getLatestTtsTurn', { saveName, ...(cid ? { cid } : {}) }, 6000)
        .then((res) => {
          if (res?.ok && Array.isArray(res.paragraphs) && res.paragraphs.length) {
            const digest = String(res.digest || computeAutoFloorDigest(res.paragraphs) || '');
            bridgeAutoLastDigest = digest || bridgeAutoLastDigest;
            startParagraphsTtsPlayback(`bridge_${digest.slice(0, 16) || Date.now()}`, res.paragraphs, null, { digest });
            return;
          }
          fallbackDomLatest();
        })
        .catch(() => fallbackDomLatest());
      return;
    }
    fallbackDomLatest();
  }

  function syncTtsPreviewButtons() {
    if (!shadowRoot) return;
    const activeId = ttsState.previewingVoiceId || '';
    shadowRoot.querySelectorAll('[data-tts-preview]').forEach((btn) => {
      const on = Boolean(activeId && btn.dataset.ttsPreview === activeId);
      btn.classList.toggle('is-active', on);
      btn.textContent = on ? '合成中…' : '试听';
    });
  }

  async function previewSingleVoice(voiceId) {
    if (!ttsState.config.baseUrl || !ttsState.config.apiKey) {
      showToast('请先在「连接」页填写服务地址与 API Key 再试听');
      state.ttsTab = 'connect';
      renderDrawer();
      return;
    }
    const sample = String(ttsState.previewText || '晚上好，外面的雨刚停，先把茶喝了吧。').trim();
    if (!sample) return;
    unlockMobileAudio();
    const sid = ++ttsState.sessionId;
    ttsState.previewingVoiceId = voiceId;
    ttsState.floorEl = null;
    ttsState.floorKey = '';
    ttsState.segments = [{
      id: 0,
      kind: 'dialogue',
      speaker: getVoiceDisplayName(voiceId),
      isUser: false,
      text: sample,
      voiceId,
      voiceOverride: voiceId,
    }];
    ttsState.currentIndex = 0;
    syncTtsPreviewButtons();
    await playTtsSegmentAt(0, sid);
    if (ttsState.sessionId === sid) {
      ttsState.previewingVoiceId = '';
      syncTtsPreviewButtons();
    }
  }

  function getFloorKey(el) {
    let key = ttsFloorIdMap.get(el);
    if (!key) {
      key = `floor_${++ttsFloorSeq}`;
      ttsFloorIdMap.set(el, key);
    }
    return key;
  }

  // =========================================================================
  // 页面回复楼层扫描与朗读按钮挂载（不改动正文节点）
  // =========================================================================
  const TTS_PAGE_STYLE_ID = 'sp-tts-page-style';

  function ensureTtsPageStyle() {
    let st = document.getElementById(TTS_PAGE_STYLE_ID);
    if (!st) {
      st = document.createElement('style');
      st.id = TTS_PAGE_STYLE_ID;
      st.textContent = `
        .sp-tts-floor-bar { display:flex; align-items:center; gap:6px; margin-top:8px; padding:2px 0; flex-wrap:wrap; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; user-select:none; -webkit-user-select:none; }
        .sp-tts-floor-btn { display:inline-flex; align-items:center; gap:5px; height:26px; padding:0 10px; border:0; border-radius:999px; background:var(--sp-tts-field, #E9E3D3); color:var(--sp-tts-ink-2, #353835); font:inherit; font-size:11.5px; font-weight:500; line-height:1; cursor:pointer; -webkit-tap-highlight-color:transparent; transition:opacity .15s ease, background .15s ease; }
        .sp-tts-floor-btn:hover { background:var(--sp-tts-highlight, #E1DAC7); }
        .sp-tts-floor-btn.is-active { background:var(--sp-tts-accent, #768D71); color:var(--sp-tts-on-accent, #FFFFFF); }
        .sp-tts-floor-stop { display:inline-flex; align-items:center; justify-content:center; height:26px; padding:0 9px; border:0; border-radius:999px; background:var(--sp-tts-field, #E9E3D3); color:var(--sp-tts-ink-3, #788078); font:inherit; font-size:11.5px; cursor:pointer; }
      `;
      (document.head || document.documentElement).appendChild(st);
    }
  }

  function findAiFloorElements() {
    const candidates = Array.from(document.querySelectorAll('[data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], .prose'));
    const valid = [];
    for (const el of candidates) {
      if (!el || !el.isConnected) continue;
      if (el.closest(`#${HOST_ID}, [data-testid="user-message-content"], [data-testid="sidebar"], aside, nav, details, [data-ag-rewrite-ignore]`)) continue;
      if (el.closest('[contenteditable="true"]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 18) continue;
      const text = String(el.innerText || '').trim();
      if (text.length < 12) continue;
      valid.push(el);
    }
    // 外层去重：若某容器被另一个有效回复容器包含，跳过内层
    return valid.filter((el) => !valid.some((other) => other !== el && other.contains(el)));
  }

  function syncTtsFloorButtons() {
    broadcastTtsStateToSubframes();
    const floors = findAiFloorElements();
    for (const el of floors) {
      processFloorSpeakerTags(el, ttsState.config.hideSpeakerTags !== false, ttsRawTextMap, ttsState.config.hideSoundTags !== false);
    }
    trackTopFloorsForAutoPlay(floors);
    if (ttsState.config.showFloorButton === false) {
      document.querySelectorAll('[data-sp-tts-bar="1"]').forEach((n) => n.remove());
      return;
    }
    ensureTtsPageStyle();
    for (const el of floors) {
      const fKey = getFloorKey(el);
      let bar = ttsFloorBarMap.get(el);
      if (!bar || !bar.isConnected) {
        // 检查是否已有旧条
        const sibling = el.nextElementSibling;
        if (sibling && sibling.getAttribute('data-sp-tts-bar') === '1' && sibling.dataset.floorKey === fKey) {
          bar = sibling;
        } else {
          bar = document.createElement('div');
          bar.className = 'sp-tts-floor-bar';
          bar.setAttribute('data-sp-tts-bar', '1');
          bar.setAttribute('data-ag-rewrite-ignore', '1');
          bar.dataset.floorKey = fKey;
          const playBtn = document.createElement('button');
          playBtn.type = 'button';
          playBtn.className = 'sp-tts-floor-btn';
          playBtn.appendChild(makeSpeakerSvg(12));
          const lbl = document.createElement('span');
          lbl.className = 'sp-tts-floor-lbl';
          lbl.textContent = '朗读';
          playBtn.appendChild(lbl);
          playBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            startFloorTtsPlayback(el);
          });
          const stopBtn = document.createElement('button');
          stopBtn.type = 'button';
          stopBtn.className = 'sp-tts-floor-stop';
          stopBtn.textContent = '停止';
          stopBtn.hidden = true;
          stopBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            stopTtsPlayback();
          });
          bar.appendChild(playBtn);
          bar.appendChild(stopBtn);
          // 优先挂在回复块紧后方，若父容器是横向布局则挂入内部末尾
          const parentStyle = el.parentElement ? getComputedStyle(el.parentElement) : null;
          if (el.parentElement && parentStyle && !(parentStyle.display.includes('flex') && parentStyle.flexDirection.startsWith('row'))) {
            el.insertAdjacentElement('afterend', bar);
          } else {
            el.appendChild(bar);
          }
        }
        ttsFloorBarMap.set(el, bar);
      }
      const isThisFloor = ttsState.floorKey === fKey && ttsState.status !== 'idle';
      const playBtn = bar.querySelector('.sp-tts-floor-btn');
      const lbl = bar.querySelector('.sp-tts-floor-lbl');
      const stopBtn = bar.querySelector('.sp-tts-floor-stop');
      if (playBtn && lbl && stopBtn) {
        playBtn.classList.toggle('is-active', isThisFloor);
        stopBtn.hidden = !isThisFloor;
        if (!isThisFloor) {
          lbl.textContent = '朗读';
        } else if (ttsState.status === 'preparing') {
          lbl.textContent = `准备中 ${ttsState.readyCount || 0}/${ttsState.readyTarget || ttsState.segments.length}`;
        } else if (ttsState.status === 'loading') {
          lbl.textContent = `合成中 ${ttsState.currentIndex + 1}/${ttsState.segments.length}`;
        } else if (ttsState.status === 'playing') {
          lbl.textContent = `暂停 ${ttsState.currentIndex + 1}/${ttsState.segments.length}`;
        } else if (ttsState.status === 'paused') {
          lbl.textContent = `继续 ${ttsState.currentIndex + 1}/${ttsState.segments.length}`;
        } else if (ttsState.status === 'ready') {
          lbl.textContent = '点此开播';
        } else if (ttsState.status === 'error') {
          lbl.textContent = '重试朗读';
        }
      }
    }
  }

  let ttsScanTimer = null;
  function scheduleTtsFloorScan(delay = 320) {
    clearTimeout(ttsScanTimer);
    ttsScanTimer = setTimeout(() => {
      try { syncTtsFloorButtons(); } catch { /* ignore */ }
    }, delay);
  }

  const state = {
    bridgeWin: null,
    bridgeId: '',
    bridgeStartedAt: 0,
    bridgeLastSeenAt: 0,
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
    ttsTab: 'play',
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
    originalCache: new Map(),
    lightboxCgId: '',
    tokens: { ...CREAM_THEMES.sage },
  };

  let reqSeq = 0;
  const pendingActions = new Map();
  const bridgeHostReadySentAt = new WeakMap();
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

  function postQrDockRegister(payload) {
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

  function isTtsCapsuleShimmerActive() {
    if (!ttsState.segments.length) return false;
    if (ttsState.status === 'ready') return true;
    return Boolean(ttsState.isAutoSession)
      && (ttsState.status === 'preparing' || ttsState.status === 'loading' || ttsState.status === 'playing');
  }

  function buildTtsDockLabel() {
    if (ttsState.status === 'idle' || !ttsState.segments.length) {
      return ttsState.config.autoPlay ? '自动朗读' : '朗读';
    }
    const cur = Math.min(ttsState.segments.length, Math.max(1, ttsState.currentIndex + 1));
    const total = ttsState.segments.length;
    const isAuto = Boolean(ttsState.isAutoSession);
    if (ttsState.status === 'ready') return '点此开播';
    if (ttsState.status === 'preparing') return `${isAuto ? '自动准备' : '准备'} ${ttsState.readyCount || 0}/${ttsState.readyTarget || total}`;
    if (ttsState.status === 'loading') return `${isAuto ? '自动合成' : '合成'} ${cur}/${total}`;
    if (ttsState.status === 'paused') return `暂停 ${cur}/${total}`;
    if (ttsState.status === 'error') return '朗读异常';
    return `${isAuto ? '自动朗读' : '朗读'} ${cur}/${total}`;
  }

  function registerWithQrDock() {
    const pendingOutfits = Array.isArray(state.data?.candidates)
      ? state.data.candidates.filter((c) => c.status === 'pending').length
      : 0;
    postQrDockRegister({
      type: 'agy-qr-dock-register',
      id: 'story-platform',
      label: '月台',
      title: '故事月台',
      order: 35,
      online: Boolean(state.bridgeWin),
      badge: pendingOutfits,
      icon: '',
    });
    const ttsActive = ttsState.status !== 'idle' && ttsState.segments.length > 0;
    if (ttsState.config.showFloorButton !== false || ttsState.config.autoPlay || ttsActive) {
      const ttsReady = Boolean(ttsState.config.baseUrl && ttsState.config.apiKey);
      postQrDockRegister({
        type: 'agy-qr-dock-register',
        id: 'story-platform-tts',
        label: buildTtsDockLabel(),
        title: '语音朗读控制',
        order: 36,
        online: ttsActive || ttsReady,
        badge: 0,
        icon: '',
      });
    }
    const syncTopDockShimmer = () => {
      const tk = state.tokens || CREAM_THEMES.sage;
      syncQrDockTtsPillInDoc(document, {
        shouldShow: ttsState.config.showFloorButton !== false || Boolean(ttsState.config.autoPlay) || ttsActive,
        shimmer: isTtsCapsuleShimmerActive(),
        isDark: tk.mode === 'dark',
        dockLabel: buildTtsDockLabel(),
        tone: tk.tone || tk.accent || '',
        base: tk.popover || tk.raised || '',
        fg: tk.ink || tk.ink2 || '',
      });
    };
    syncTopDockShimmer();
    if (isTtsCapsuleShimmerActive()) {
      setTimeout(syncTopDockShimmer, 80);
      setTimeout(syncTopDockShimmer, 260);
    }
  }

  function queryQrDockStatus() {
    const msg = { type: 'agy-qr-dock-query' };
    try { PAGE_WIN.postMessage(msg, '*'); } catch { /* ignore */ }
    if (HAS_UNSAFE_WIN) {
      try { window.postMessage(msg, '*'); } catch { /* ignore */ }
    }
    postToChildFrames(msg);
  }

  function isBridgeWinAlive(win) {
    if (!win || win === window || win === PAGE_WIN) return false;
    try {
      return !win.closed;
    } catch {
      return true;
    }
  }

  function clearBridgeBinding() {
    state.bridgeWin = null;
    state.bridgeId = '';
    state.bridgeStartedAt = 0;
    state.bridgeLastSeenAt = 0;
  }

  function serializeStateSig(data) {
    try {
      return JSON.stringify(data);
    } catch {
      return String(Date.now());
    }
  }

  function isDrawerEditingNow() {
    const activeEl = shadowRoot?.activeElement;
    return Boolean(state.editingOutfit || state.creatingOutfit || state.wardrobeSearchOpen)
      || Boolean(activeEl && /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName));
  }

  function shouldAcceptBridgeSource(src, msg = {}) {
    if (!isBridgeWinAlive(src)) return false;
    const curAlive = isBridgeWinAlive(state.bridgeWin);
    if (!curAlive) return true;
    if (src === state.bridgeWin) return true;

    const inStartedAt = Number(msg?.startedAt || 0);
    const inBridgeId = String(msg?.bridgeId || '').trim();
    const curStartedAt = Number(state.bridgeStartedAt || 0);

    if (inStartedAt > 0 && curStartedAt > 0) {
      if (inStartedAt < curStartedAt) return false;
      if (inStartedAt === curStartedAt && inBridgeId && state.bridgeId && inBridgeId !== state.bridgeId) {
        return inBridgeId > state.bridgeId;
      }
      return true;
    }
    if (inStartedAt > 0 && curStartedAt === 0) return true;
    if (inStartedAt === 0 && curStartedAt > 0) return false;

    if (!state.data) return true;
    if (Date.now() - (state.bridgeLastSeenAt || 0) > 15000) return true;
    return false;
  }

  function bindBridgeSource(src, msg = {}) {
    if (!isBridgeWinAlive(src)) return false;
    const prevWin = state.bridgeWin;
    const prevId = state.bridgeId;
    state.bridgeWin = src;
    const inStartedAt = Number(msg?.startedAt || 0);
    const inBridgeId = String(msg?.bridgeId || '').trim();
    if (inStartedAt > 0) state.bridgeStartedAt = inStartedAt;
    else if (prevWin !== src) state.bridgeStartedAt = 0;
    if (inBridgeId) state.bridgeId = inBridgeId;
    else if (prevWin !== src) state.bridgeId = '';
    state.bridgeLastSeenAt = Date.now();
    return prevWin !== src || (Boolean(inBridgeId) && inBridgeId !== prevId);
  }

  function sendHostReadyOnce(targetWin, { force = false } = {}) {
    if (!isBridgeWinAlive(targetWin)) return;
    const now = Date.now();
    const prevTs = bridgeHostReadySentAt.get(targetWin) || 0;
    if (!force && now - prevTs < 3000) return;
    bridgeHostReadySentAt.set(targetWin, now);
    try {
      targetWin.postMessage({ type: 'story-platform-host-ready', version: '1.2.0' }, '*');
    } catch {
      if (state.bridgeWin === targetWin) clearBridgeBinding();
    }
  }

  function pingBridge({ broadcast = false } = {}) {
    const msg = { type: 'story-platform-host-ready', version: '1.2.0' };
    if (isBridgeWinAlive(state.bridgeWin)) {
      sendHostReadyOnce(state.bridgeWin, { force: broadcast });
      if (!broadcast) return;
    } else if (state.bridgeWin) {
      clearBridgeBinding();
    }
    postToChildFrames(msg);
  }

  function sendBridgeAction(action, payload = {}, timeoutMs = ACTION_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!isBridgeWinAlive(state.bridgeWin)) {
        clearBridgeBinding();
        pingBridge({ broadcast: true });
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
        clearBridgeBinding();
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
    const shimmerPal = buildSpShimmerPalette({
      tone: tk.tone || tk.accent || '',
      base: tk.popover || tk.raised || '',
      fg: tk.ink || tk.ink2 || '',
      isDark: tk.mode === 'dark',
    });
    map['--sp-fab-shimmer-bg'] = shimmerPal.bgColor;
    map['--sp-fab-shimmer-grad'] = shimmerPal.bgImg;
    map['--sp-fab-shimmer-fg'] = shimmerPal.fgColor;
    map['--sp-fab-glow-a'] = shimmerPal.glowA;
    map['--sp-fab-glow-b'] = shimmerPal.glowB;
    for (const [k, v] of Object.entries(map)) if (v) host.style.setProperty(k, v);
    const rootStyle = document.documentElement?.style;
    if (rootStyle) {
      if (tk.field) rootStyle.setProperty('--sp-tts-field', tk.field);
      if (tk.highlight) rootStyle.setProperty('--sp-tts-highlight', tk.highlight);
      if (tk.ink2) rootStyle.setProperty('--sp-tts-ink-2', tk.ink2);
      if (tk.ink3) rootStyle.setProperty('--sp-tts-ink-3', tk.ink3);
      if (tk.accent) rootStyle.setProperty('--sp-tts-accent', tk.accent);
      if (tk.onAccent) rootStyle.setProperty('--sp-tts-on-accent', tk.onAccent);
    }
    broadcastTtsStateToSubframes();
    if (isTtsCapsuleShimmerActive()) {
      syncQrDockTtsPillInDoc(document, {
        shouldShow: true,
        shimmer: true,
        isDark: tk.mode === 'dark',
        dockLabel: buildTtsDockLabel(),
        tone: tk.tone || tk.accent || '',
        base: tk.popover || tk.raised || '',
        fg: tk.ink || tk.ink2 || '',
      });
    }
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
      : (SKIN_ITEMS.find((x) => x.id === liveId)?.short || '实时');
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
    if (fabBtn) {
      fabBtn.style.display = state.qrDockActive ? 'none' : 'inline-flex';
      const dot = shadowRoot?.getElementById('spFabDot');
      if (dot) dot.classList.toggle('is-online', Boolean(state.bridgeWin));
    }
    if (ttsFabBtn) {
      const ttsActive = ttsState.status !== 'idle' && ttsState.segments.length > 0;
      const shouldShowFab = !state.qrDockActive && (ttsState.config.showFloorButton !== false || ttsState.config.autoPlay || ttsActive);
      ttsFabBtn.style.display = shouldShowFab ? 'inline-flex' : 'none';
      const tLbl = shadowRoot?.getElementById('spTtsFabLbl');
      if (tLbl) tLbl.textContent = buildTtsDockLabel();
      ttsFabBtn.classList.toggle('is-sage-shimmer', isTtsCapsuleShimmerActive());
      ttsFabBtn.classList.toggle('is-dark', state.tokens?.mode === 'dark');
    }
  }

  function toggleTtsPanel(force) {
    ensureHostMounted();
    const nextOpen = typeof force === 'boolean' ? force : !ttsState.panelOpen;
    ttsState.panelOpen = nextOpen;
    if (!nextOpen) {
      ttsState.playlistOpen = false;
      ttsState.editingSegIdx = -1;
    } else if (state.open) {
      toggleOpen(false);
    }
    renderTtsMiniPlayer();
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
      if (isBridgeWinAlive(state.bridgeWin)) {
        renderDrawer();
        sendBridgeAction('getState', { saveName: state.data?.activeSave || '' }).then((d) => {
          const hadData = Boolean(state.data);
          const nextSig = serializeStateSig(d);
          const changed = nextSig !== state.lastSyncSig;
          state.data = d;
          state.lastSyncSig = nextSig;
          if (d?.tts) applyDesktopTtsSnapshot(d.tts);
          if (state.open && (!hadData || (changed && !isDrawerEditingNow()))) renderDrawer();
        }).catch(() => {
          if (!isBridgeWinAlive(state.bridgeWin)) {
            clearBridgeBinding();
            pingBridge({ broadcast: true });
          }
        });
      } else {
        clearBridgeBinding();
        pingBridge({ broadcast: true });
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

  function ttsVoiceOptionNodes(selectedId, emptyLabel = '跟随默认音色') {
    const out = [h('option', { value: '', selected: !selectedId }, emptyLabel)];
    const voices = ttsState.voices || [];
    const privList = voices.filter((v) => v.isPrivate);
    const pubList = voices.filter((v) => !v.isPrivate);
    let found = false;

    const langTextOf = (v) => {
      const first = v.languages?.[0] || '';
      if (first === 'zh') return '中文';
      if (first === 'ja') return '日文';
      if (first === 'en') return '英文';
      return first ? first.toUpperCase() : '';
    };

    const buildOpt = (v, includeGender = false) => {
      const sel = selectedId && v.id === selectedId;
      if (sel) found = true;
      const parts = [];
      if (includeGender) {
        const g = getEffectiveVoiceGender(v);
        if (g !== 'u') parts.push(formatVoiceGenderLabel(g));
      }
      const lt = langTextOf(v);
      if (lt) parts.push(lt);
      return h('option', { value: v.id, selected: Boolean(sel) }, parts.length ? `${v.title} · ${parts.join(' · ')}` : v.title);
    };

    if (privList.length) {
      out.push(
        h('optgroup', { label: '我的私有声音库' }, privList.map((v) => buildOpt(v, true))),
      );
    }

    if (pubList.length) {
      const pubF = pubList.filter((v) => getEffectiveVoiceGender(v) === 'f');
      const pubM = pubList.filter((v) => getEffectiveVoiceGender(v) === 'm');
      const pubN = pubList.filter((v) => getEffectiveVoiceGender(v) === 'n');
      const pubU = pubList.filter((v) => getEffectiveVoiceGender(v) === 'u');
      if (pubF.length) out.push(h('optgroup', { label: '公共 · 女声' }, pubF.map((v) => buildOpt(v, false))));
      if (pubM.length) out.push(h('optgroup', { label: '公共 · 男声' }, pubM.map((v) => buildOpt(v, false))));
      if (pubN.length) out.push(h('optgroup', { label: '公共 · 中性' }, pubN.map((v) => buildOpt(v, false))));
      if (pubU.length) out.push(h('optgroup', { label: '公共 · 未分类' }, pubU.map((v) => buildOpt(v, false))));
    }

    if (selectedId && !found) {
      out.push(h('option', { value: selectedId, selected: true }, selectedId));
    }
    return out;
  }

  function renderVoicePickerList() {
    const listEl = shadowRoot?.getElementById('spVoicePickerList');
    const target = ttsState.pickerTarget;
    if (!listEl || !target) return;

    const q = String(ttsState.pickerSearch || '').trim().toLowerCase();
    const voices = (ttsState.voices || []).filter((v) => matchesVoiceQuery(v, q));
    const priv = voices.filter((v) => v.isPrivate);
    const privF = priv.filter((v) => getEffectiveVoiceGender(v) === 'f');
    const privM = priv.filter((v) => getEffectiveVoiceGender(v) === 'm');
    const privN = priv.filter((v) => getEffectiveVoiceGender(v) === 'n');
    const privU = priv.filter((v) => getEffectiveVoiceGender(v) === 'u');
    const pub = voices.filter((v) => !v.isPrivate);
    const pubF = pub.filter((v) => getEffectiveVoiceGender(v) === 'f');
    const pubM = pub.filter((v) => getEffectiveVoiceGender(v) === 'm');
    const pubN = pub.filter((v) => getEffectiveVoiceGender(v) === 'n');
    const pubU = pub.filter((v) => getEffectiveVoiceGender(v) === 'u');

    const langTextOf = (v) => {
      const first = v.languages?.[0] || '';
      if (first === 'zh') return '中文';
      if (first === 'ja') return '日文';
      if (first === 'en') return '英文';
      return first ? first.toUpperCase() : '';
    };

    const makeOptBtn = (v) => {
      const selected = Boolean(target.currentVal && target.currentVal === v.id);
      const lt = langTextOf(v);
      const noteEntry = getVoiceNoteEntry(v.id);
      const subLine = [...noteEntry.tags, noteEntry.note].filter(Boolean).join(' · ');
      return h('button', {
        type: 'button',
        className: `sp-picker-opt${selected ? ' is-selected' : ''}`,
        'data-vp-val': v.id,
      },
        h('div', { className: 'sp-picker-opt-top' },
          h('span', { className: 'sp-picker-opt-name' }, v.title),
          h('span', { className: 'sp-picker-opt-meta' },
            lt,
            selected ? h('span', { className: 'sp-picker-check' }, '✓') : null,
          ),
        ),
        subLine ? h('div', { className: 'sp-picker-opt-tags' }, subLine) : null,
      );
    };

    const nodes = [];
    if (!q) {
      nodes.push(
        h('button', {
          type: 'button',
          className: `sp-picker-opt${!target.currentVal ? ' is-selected' : ''}`,
          'data-vp-val': '',
        },
          h('div', { className: 'sp-picker-opt-top' },
            h('span', { className: 'sp-picker-opt-name' }, target.emptyLabel || '跟随默认音色'),
            h('span', { className: 'sp-picker-opt-meta' }, !target.currentVal ? h('span', { className: 'sp-picker-check' }, '✓') : null),
          ),
        ),
      );
    }

    const addGroup = (title, arr) => {
      if (!arr.length) return;
      nodes.push(h('div', { className: 'sp-picker-group' }, title));
      for (const v of arr) nodes.push(makeOptBtn(v));
    };
    addGroup('私有 · 女声', privF);
    addGroup('私有 · 男声', privM);
    addGroup('私有 · 中性', privN);
    addGroup('私有 · 未分类', privU);
    addGroup('公共 · 女声', pubF);
    addGroup('公共 · 男声', pubM);
    addGroup('公共 · 中性', pubN);
    addGroup('公共 · 未分类', pubU);
    if (!(ttsState.voices || []).length) {
      nodes.push(h('div', { className: 'igs-source-filter-note', style: { textAlign: 'center', padding: '14px 4px' } }, '暂未拉取声音库，请先到「声音库」点刷新'));
    } else if (!voices.length) {
      nodes.push(h('div', { className: 'igs-source-filter-note', style: { textAlign: 'center', padding: '14px 4px' } }, '没有匹配的音色'));
    }
    setNodeChildren(listEl, nodes);
  }

  function renderVoicePickerSheet() {
    const mask = shadowRoot?.getElementById('spVoicePickerMask');
    const titleEl = shadowRoot?.getElementById('spVoicePickerTitle');
    const listEl = shadowRoot?.getElementById('spVoicePickerList');
    const searchEl = shadowRoot?.getElementById('spVoicePickerSearch');
    if (!mask || !titleEl || !listEl) return;
    const target = ttsState.pickerTarget;
    if (!target) {
      mask.hidden = true;
      ttsState.pickerSearch = '';
      if (searchEl) searchEl.value = '';
      clearNode(listEl);
      return;
    }
    mask.hidden = false;
    titleEl.textContent = target.title || '选择音色';
    if (searchEl) searchEl.value = ttsState.pickerSearch || '';
    renderVoicePickerList();
  }

  function renderTagDialogPresets() {
    const gridEl = shadowRoot?.getElementById('spTagPresetGrid');
    if (!gridEl) return;
    const chosen = ttsState.tagDraft?.presetTags || [];
    setNodeChildren(
      gridEl,
      TTS_PRESET_TAGS.map((t) => h('button', {
        type: 'button',
        className: `sp-preset-chip${chosen.includes(t) ? ' is-active' : ''}`,
        'data-toggle-preset-tag': t,
      }, t)),
    );
  }

  function renderTagDialog() {
    const mask = shadowRoot?.getElementById('spTagMask');
    const titleEl = shadowRoot?.getElementById('spTagTitle');
    const customEl = shadowRoot?.getElementById('spTagCustomInput');
    const noteEl = shadowRoot?.getElementById('spTagNoteInput');
    if (!mask || !titleEl) return;
    const vid = ttsState.tagDialogVoiceId || '';
    const v = vid ? (ttsState.voices || []).find((x) => x.id === vid) : null;
    if (!v) {
      mask.hidden = true;
      return;
    }
    mask.hidden = false;
    titleEl.textContent = `标签与备注 · ${v.title || v.id}`;
    if (customEl) customEl.value = ttsState.tagDraft?.customText || '';
    if (noteEl) noteEl.value = ttsState.tagDraft?.note || '';
    renderTagDialogPresets();
  }

  function openTagDialogForVoice(voiceId) {
    const v = (ttsState.voices || []).find((x) => x.id === voiceId);
    if (!v) return;
    const entry = getVoiceNoteEntry(voiceId);
    const presetSet = new Set(TTS_PRESET_TAGS);
    ttsState.tagDialogVoiceId = voiceId;
    ttsState.tagDraft = {
      presetTags: entry.tags.filter((t) => presetSet.has(t)),
      customText: entry.tags.filter((t) => !presetSet.has(t)).join(' '),
      note: entry.note,
    };
    renderTagDialog();
  }

  function renderGenderDialog() {
    const mask = shadowRoot?.getElementById('spGenderMask');
    const titleEl = shadowRoot?.getElementById('spGenderTitle');
    const gridEl = shadowRoot?.getElementById('spGenderGrid');
    if (!mask || !titleEl || !gridEl) return;
    const vid = ttsState.genderDialogVoiceId || '';
    const v = vid ? (ttsState.voices || []).find((x) => x.id === vid) : null;
    if (!v) {
      mask.hidden = true;
      clearNode(gridEl);
      return;
    }
    mask.hidden = false;
    titleEl.textContent = v.title || v.id;
    const cur = getEffectiveVoiceGender(v);
    setNodeChildren(gridEl, [
      ['f', '女声'],
      ['m', '男声'],
      ['n', '中性'],
      ['u', '未标'],
    ].map(([val, lbl]) => h('button', {
      type: 'button',
      className: `sp-gender-opt${cur === val ? ' is-selected' : ''}`,
      'data-set-gender': val,
    }, lbl)));
  }

  function voicePickerTriggerNode(kind, selectedId, emptyLabel, extra = {}) {
    const labelText = selectedId ? getVoiceDisplayName(selectedId) : emptyLabel;
    const props = {
      type: 'button',
      className: 'sp-picker-trigger',
      'data-open-vp': kind,
    };
    if (extra.charName) props['data-vp-char'] = extra.charName;
    if (extra.charScope) props['data-vp-scope'] = extra.charScope;
    return h('button', props,
      h('span', { className: 'sp-picker-trigger-val' }, labelText),
      h('span', { className: 'sp-picker-caret' }, '▾'),
    );
  }

  function renderTtsMiniPlayer() {
    registerWithQrDock();
    syncFabVisibility();
    const host = shadowRoot?.getElementById('spTtsMiniHost');
    if (!host) return;
    const clearance = Math.max(138, Number(ttsState.dockClearance || 146)) + 8;
    host.style.bottom = `calc(${clearance}px + env(safe-area-inset-bottom, 0px))`;
    if (!ttsState.panelOpen) {
      host.hidden = true;
      clearNode(host);
      return;
    }
    host.hidden = false;

    const hasSession = ttsState.status !== 'idle' && ttsState.segments.length > 0;
    const autoOn = Boolean(ttsState.config.autoPlay);
    if (!hasSession) {
      const modeLabel = ttsState.config.readMode === 'full'
        ? '完整朗读'
        : (ttsState.config.scope === 'dialogue' ? '仅读台词' : '旁白 + 台词');
      setNodeChildren(host,
        h('div', { className: 'sp-tts-mini' },
          h('div', { className: 'sp-tts-mini-top' },
            h('span', { className: `sp-tts-mini-dot${(ttsState.config.baseUrl && ttsState.config.apiKey) ? ' is-playing' : ''}` }),
            h('span', { className: 'sp-tts-mini-role' }, '语音朗读'),
            h('span', { className: 'sp-tts-mini-meta' }, `${modeLabel} · ${ttsState.config.speed}x`),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'hide' }, '收起'),
          ),
          h('div', { className: 'sp-tts-mini-ops', style: { justifyContent: 'space-between' } },
            h('button', { type: 'button', className: 'sp-tts-mbtn is-primary is-text', style: { flex: '1' }, 'data-mini-act': 'playLatest' }, '朗读当前回复'),
            h('button', { type: 'button', className: `sp-tts-mbtn is-text${autoOn ? ' is-active' : ''}`, 'data-mini-act': 'toggleAutoPlay', title: '正文生成后自动朗读' }, '自动'),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'openSettings' }, '语音设置'),
          ),
        ),
      );
      return;
    }

    if (ttsState.status === 'preparing') {
      const seg = ttsState.segments[ttsState.currentIndex] || ttsState.segments[0];
      const prepTitle = ttsState.config.bufferMode === 'full' ? '整楼准备中' : '缓冲准备中';
      setNodeChildren(host,
        h('div', { className: 'sp-tts-mini' },
          h('div', { className: 'sp-tts-mini-top' },
            h('span', { className: 'sp-tts-mini-dot is-loading' }),
            h('span', { className: 'sp-tts-mini-role' }, prepTitle),
            h('span', { className: 'sp-tts-mini-meta' }, `已就绪 ${ttsState.readyCount || 0}/${ttsState.readyTarget || ttsState.segments.length}`),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'hide' }, '收起'),
          ),
          seg?.text ? h('div', { className: 'sp-tts-mini-line' }, seg.text) : null,
          h('div', { className: 'sp-tts-mini-ops' },
            h('button', { type: 'button', className: `sp-tts-mbtn is-text${autoOn ? ' is-active' : ''}`, 'data-mini-act': 'toggleAutoPlay', title: '正文生成后自动朗读' }, '自动'),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-primary is-text', 'data-mini-act': 'startNow' }, '直接开播'),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'close' }, '停止'),
          ),
        ),
      );
      return;
    }

    if (ttsState.status === 'ready') {
      const seg = ttsState.segments[ttsState.currentIndex] || ttsState.segments[0];
      const total = ttsState.segments.length;
      const idxShown = Math.min(total, Math.max(1, ttsState.currentIndex + 1));
      const speakerTag = seg?.kind === 'narration'
        ? '旁白'
        : `${seg?.speaker || '角色'}${seg?.isThought ? ' · 心声' : ''}`;
      setNodeChildren(host,
        h('div', { className: 'sp-tts-mini' },
          h('div', { className: 'sp-tts-mini-top' },
            h('span', { className: 'sp-tts-mini-dot is-ready' }),
            h('span', { className: 'sp-tts-mini-role' }, speakerTag),
            h('span', { className: 'sp-tts-mini-meta' }, `已就绪 ${idxShown}/${total}`),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'hide' }, '收起'),
          ),
          h('div', { className: 'sp-tts-mini-line' }, ttsState.errorText || '音频已准备好，轻点下方开播即可收听'),
          h('div', { className: 'sp-tts-mini-ops', style: { justifyContent: 'space-between' } },
            h('button', { type: 'button', className: 'sp-tts-mbtn is-primary is-text', style: { flex: '1' }, 'data-mini-act': 'toggle' }, '点此开播'),
            h('button', { type: 'button', className: `sp-tts-mbtn is-text${autoOn ? ' is-active' : ''}`, 'data-mini-act': 'toggleAutoPlay', title: '正文生成后自动朗读' }, '自动'),
            h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'close' }, '停止'),
          ),
        ),
      );
      return;
    }

    const seg = ttsState.segments[ttsState.currentIndex] || ttsState.segments[0];
    const total = ttsState.segments.length;
    const idxShown = Math.min(total, Math.max(1, ttsState.currentIndex + 1));
    const statusLabel = ttsState.status === 'loading'
      ? '合成中'
      : (ttsState.status === 'playing' ? '朗读中' : (ttsState.status === 'paused' ? '已暂停' : '异常'));
    const speakerTag = seg?.kind === 'sfx'
      ? `音效 · ${seg.sfxName || seg.text || ''}`
      : (seg?.kind === 'cue'
        ? `${seg.speaker || '配乐'} · ${seg.cueValue || ''}`
        : (seg?.kind === 'narration'
          ? '旁白'
          : `${seg?.speaker || '角色'}${seg?.isThought ? ' · 心声' : ''}`));
    const previewLine = ttsState.status === 'error'
      ? (ttsState.errorText || '朗读失败，点击重试')
      : (seg?.text || '');
    const cfgNow = ttsState.config;
    const sfxOn = cfgNow.sfxEnabled !== false;
    const bgmOn = cfgNow.bgmEnabled !== false;
    const ambOn = cfgNow.ambientEnabled !== false;
    const moodLbl = audioState.currentBgmMood ? (SP_BGM_MOOD_LABELS[audioState.currentBgmMood] || audioState.currentBgmMood) : '';
    const bgmTitle = !bgmOn
      ? '配乐已关'
      : (audioState.currentBgmSilent
        ? '留白无声'
        : (audioState.currentBgmTrack?.name || (moodLbl ? `配乐 · ${moodLbl}` : '配乐待命')));
    const bgmTailParts = [];
    if (bgmOn && !audioState.currentBgmSilent && audioState.currentBgmTrack && moodLbl) bgmTailParts.push(moodLbl);
    if (ambOn && audioState.currentAmbientLabel) bgmTailParts.push(audioState.currentAmbientLabel);
    const bgmTail = bgmTailParts.length ? `· ${bgmTailParts.join(' · ')}` : '';

    const knownChars = Array.from(collectKnownCharacters().map.keys());

    const playlistNode = ttsState.playlistOpen
      ? h('div', { className: 'sp-tts-playlist' },
          h('div', { className: 'sp-tts-playlist-head' },
            h('span', null, `本楼分句 ${idxShown}/${total}`),
            h('span', { className: 'igs-source-filter-note' }, '点文字跳转，点角色可改音色'),
          ),
          h('div', { className: 'sp-tts-playlist-list' }, ttsState.segments.map((item, idx) => {
            const isCur = idx === ttsState.currentIndex;
            const isNonSpoken = item.kind === 'sfx' || item.kind === 'cue';
            const isEdit = !isNonSpoken && idx === ttsState.editingSegIdx;
            const roleLabel = item.kind === 'sfx'
              ? '音效'
              : (item.kind === 'cue'
                ? (item.cueType === 'bgm' ? '配乐' : '环境')
                : (item.kind === 'narration'
                  ? '旁白'
                  : `${item.speaker || '未指定'}${item.isThought ? ' · 心声' : ''}`));
            return h('div', { className: `sp-tts-pl-row${isCur ? ' is-active' : ''}` },
              h('div', { className: 'sp-tts-pl-main' },
                isNonSpoken
                  ? h('span', { className: 'sp-tts-pl-role' }, roleLabel)
                  : h('button', {
                      type: 'button',
                      className: 'sp-tts-pl-role',
                      'data-mini-edit-seg': String(idx),
                      title: '点击切换这一句的说话人或音色',
                    }, roleLabel),
                h('button', {
                  type: 'button',
                  className: 'sp-tts-pl-text',
                  'data-mini-jump': String(idx),
                }, item.text),
              ),
              isEdit ? h('div', { className: 'sp-tts-pl-editor' },
                h('select', { className: 'sp-tts-pl-sel', 'data-mini-seg-char': String(idx) },
                  h('option', { value: '' }, '快速指派角色…'),
                  h('option', { value: '__narrator__' }, '旁白'),
                  knownChars.map((cn) => h('option', { value: cn, selected: item.speaker === cn }, cn)),
                ),
                h('select', { className: 'sp-tts-pl-sel', 'data-mini-seg-voice': String(idx) },
                  ttsVoiceOptionNodes(item.voiceId, '选定音色…'),
                ),
              ) : null,
            );
          })),
        )
      : null;

    setNodeChildren(host,
      playlistNode,
      h('div', { className: 'sp-tts-mini' },
        h('div', { className: 'sp-tts-mini-top' },
          h('span', { className: `sp-tts-mini-dot is-${ttsState.status}` }),
          h('span', { className: 'sp-tts-mini-role' }, speakerTag),
          h('span', { className: 'sp-tts-mini-meta' }, `${statusLabel} ${idxShown}/${total}`),
          h('button', { type: 'button', className: 'igs-review-link is-primary', 'data-mini-act': 'openSettings' }, '设置'),
          h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'hide' }, '收起'),
        ),
        ttsState.status === 'error'
          ? h('div', { className: 'sp-tts-mini-line is-error' }, previewLine)
          : null,
        h('div', { className: 'sp-tts-audio-row' },
          h('div', { className: 'sp-tts-audio-now', title: `${bgmTitle} ${bgmTail}`.trim() },
            bgmTitle,
            bgmTail ? h('span', null, bgmTail) : null,
          ),
          h('button', {
            type: 'button',
            className: `sp-tts-mbtn is-sm${sfxOn ? ' is-active' : ' is-muted'}`,
            'data-mini-act': 'toggleSfx',
          }, '音效'),
          h('button', {
            type: 'button',
            className: `sp-tts-mbtn is-sm${bgmOn ? ' is-active' : ' is-muted'}`,
            'data-mini-act': 'toggleBgm',
          }, '配乐'),
          h('button', {
            type: 'button',
            className: 'sp-tts-mbtn is-sm',
            'data-mini-act': 'skipBgm',
          }, '换一首'),
        ),
        h('div', { className: 'sp-tts-mini-ops' },
          h('button', { type: 'button', className: 'sp-tts-mbtn', 'data-mini-act': 'prev', disabled: ttsState.currentIndex <= 0, title: '上一句' }, '‹'),
          h('button', { type: 'button', className: 'sp-tts-mbtn is-primary is-text', 'data-mini-act': 'toggle', title: ttsState.status === 'playing' ? '暂停' : '播放' },
            ttsState.status === 'playing' ? '暂停' : (ttsState.status === 'error' ? '重试' : '继续'),
          ),
          h('button', { type: 'button', className: 'sp-tts-mbtn', 'data-mini-act': 'next', disabled: ttsState.currentIndex >= total - 1, title: '下一句' }, '›'),
          h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'speed', title: '切换语速' }, `${ttsState.config.speed}x`),
          h('button', { type: 'button', className: `sp-tts-mbtn is-text${ttsState.playlistOpen ? ' is-active' : ''}`, 'data-mini-act': 'list', title: '分句与角色纠错' }, '分句'),
          h('button', { type: 'button', className: `sp-tts-mbtn is-text${autoOn ? ' is-active' : ''}`, 'data-mini-act': 'toggleAutoPlay', title: '正文生成后自动朗读' }, '自动'),
          h('button', { type: 'button', className: 'sp-tts-mbtn is-text', 'data-mini-act': 'close', title: '停止朗读' }, '停止'),
        ),
      ),
    );
  }

  function renderTtsVoiceTagBar() {
    const usedTags = collectUsedVoiceTags();
    if (!usedTags.length) {
      if (ttsState.voiceTagFilter) ttsState.voiceTagFilter = '';
      return null;
    }
    if (ttsState.voiceTagFilter && !usedTags.includes(ttsState.voiceTagFilter)) {
      ttsState.voiceTagFilter = '';
    }
    const cur = ttsState.voiceTagFilter || '';
    return h('div', { className: 'sp-tts-tag-bar' },
      h('button', {
        type: 'button',
        className: `sp-tts-tag-filter-chip${cur === '' ? ' is-active' : ''}`,
        'data-tts-tag-filter': '',
      }, '全部风格'),
      ...usedTags.map((t) => h('button', {
        type: 'button',
        className: `sp-tts-tag-filter-chip${cur === t ? ' is-active' : ''}`,
        'data-tts-tag-filter': t,
      }, t)),
    );
  }

  function refreshTtsVoiceListInPlace() {
    const barWrap = shadowRoot?.getElementById('ttsVoiceTagBarWrap');
    if (barWrap) {
      const bar = renderTtsVoiceTagBar();
      setNodeChildren(barWrap, bar ? [bar] : []);
    }
    const wrap = shadowRoot?.getElementById('ttsVoiceListWrap');
    if (wrap) {
      const prevList = wrap.querySelector('.sp-tts-voice-list');
      const prevScroll = prevList ? prevList.scrollTop : 0;
      setNodeChildren(wrap, renderTtsVoiceCardsList());
      const nextList = wrap.querySelector('.sp-tts-voice-list');
      if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
    }
  }

  function renderTtsVoiceCardsList() {
    const voices = ttsState.voices || [];
    const tier = ttsState.voiceTierFilter || 'all';
    const gFilter = ttsState.voiceGenderFilter || 'all';
    const lang = ttsState.voiceLangFilter || 'all';
    const tagFilter = ttsState.voiceTagFilter || '';
    const qText = String(ttsState.voiceSearch || '').trim().toLowerCase();
    const filtered = voices.filter((v) => {
      if (tier === 'private' && !v.isPrivate) return false;
      if (tier === 'public' && v.isPrivate) return false;
      if (gFilter !== 'all' && getEffectiveVoiceGender(v) !== gFilter) return false;
      if (lang !== 'all' && !(v.languages || []).includes(lang)) return false;
      if (tagFilter && !getVoiceNoteEntry(v.id).tags.includes(tagFilter)) return false;
      return matchesVoiceQuery(v, qText);
    });
    if (!filtered.length) {
      const emptyMsg = !voices.length
        ? (ttsState.voicesLoading ? '正在拉取在线声音库…' : '暂未拉取声音库，点右上角刷新即可加载')
        : (tier === 'private' && !voices.some((v) => v.isPrivate)
          ? '当前账号下暂无私有音色，确认已填写 API Key 并刷新'
          : '没有找到匹配的音色');
      return h('div', { className: 'igs-source-filter-note', style: { padding: '12px 4px', textAlign: 'center' } }, emptyMsg);
    }
    const cfg = ttsState.config;
    const renderCard = (v) => {
      const isPreviewing = ttsState.previewingVoiceId === v.id;
      const isNarrator = cfg.narratorVoice === v.id;
      const isDefDlg = cfg.defaultDialogueVoice === v.id;
      const g = getEffectiveVoiceGender(v);
      const langText = (v.languages || []).map((x) => (x === 'zh' ? '中文' : (x === 'ja' ? '日文' : (x === 'en' ? '英文' : x)))).join('/');
      const noteEntry = getVoiceNoteEntry(v.id);
      const hasNoteMeta = noteEntry.tags.length > 0 || Boolean(noteEntry.note);
      const metaParts = [];
      if (g !== 'u') metaParts.push(formatVoiceGenderLabel(g));
      if (langText) metaParts.push(langText);
      if (v.description) metaParts.push(v.description);
      return h('div', { className: 'sp-tts-voice-card' },
        h('div', { className: 'sp-tts-voice-head' },
          h('div', { className: 'sp-tts-voice-title' },
            h('span', { className: 'sp-tts-voice-name' }, v.title),
            v.isPrivate ? h('span', { className: 'igs-scope-tag is-private' }, '私有') : null,
            isNarrator ? h('span', { className: 'igs-scope-tag' }, '旁白') : null,
            isDefDlg ? h('span', { className: 'igs-scope-tag' }, '默认台词') : null,
          ),
          h('button', {
            type: 'button',
            className: `igs-settings-action${isPreviewing ? ' is-active' : ''}`,
            'data-tts-preview': v.id,
          }, isPreviewing ? '合成中…' : '试听'),
        ),
        metaParts.length ? h('div', { className: 'igs-source-filter-note' }, metaParts.join(' · ')) : null,
        noteEntry.tags.length
          ? h('div', { className: 'sp-tts-tags-row' }, noteEntry.tags.map((tg) => h('span', { className: 'sp-tts-style-tag' }, tg)))
          : null,
        noteEntry.note ? h('div', { className: 'sp-tts-note-text' }, noteEntry.note) : null,
        h('div', { className: 'sp-tts-card-foot' },
          h('div', { className: 'igs-inline-actions' },
            h('button', { type: 'button', className: 'igs-review-link is-primary', 'data-tts-set-narrator': v.id }, '设为旁白'),
            h('span', { style: 'opacity:.35' }, '·'),
            h('button', { type: 'button', className: 'igs-review-link', 'data-tts-set-def-dlg': v.id }, '设为默认台词'),
          ),
          h('div', { className: 'sp-tts-foot-right' },
            h('button', {
              type: 'button',
              className: 'sp-tts-gender-link',
              'data-tts-edit-tags': v.id,
            }, hasNoteMeta ? '改标签' : '打标签'),
            h('span', { style: 'opacity:.35' }, '·'),
            h('button', {
              type: 'button',
              className: 'sp-tts-gender-link',
              'data-tts-cycle-gender': v.id,
              title: '点击切换女声 / 男声 / 未标',
            }, g === 'u' ? '标性别' : '改性别'),
          ),
        ),
      );
    };

    const privCards = filtered.filter((v) => v.isPrivate);
    const pubCards = filtered.filter((v) => !v.isPrivate);
    const children = [];
    if (tier === 'all' && privCards.length && pubCards.length) {
      children.push(h('div', { className: 'sp-tts-voice-group-head' }, '我的私有声音库'));
      for (const v of privCards) children.push(renderCard(v));
      children.push(h('div', { className: 'sp-tts-voice-group-head' }, '公共声音库'));
      for (const v of pubCards) children.push(renderCard(v));
    } else {
      for (const v of [...privCards, ...pubCards]) children.push(renderCard(v));
    }
    return h('div', { className: 'sp-tts-voice-list' }, children);
  }

  function buildScopedTtsCharacterRows() {
    const rows = [];
    const cardMap = ttsState.cardCharacterVoices || {};
    const globalMap = ttsState.globalCharacterVoices || {};
    for (const [name, info] of Object.entries(cardMap)) {
      rows.push({ name, scope: 'card', voiceId: info.voiceId || '', aliases: info.aliases || [] });
    }
    for (const [name, info] of Object.entries(globalMap)) {
      rows.push({ name, scope: 'global', voiceId: info.voiceId || '', aliases: info.aliases || [] });
    }
    if (!rows.length && ttsState.config.characterVoices) {
      for (const [name, info] of Object.entries(ttsState.config.characterVoices)) {
        rows.push({ name, scope: 'global', voiceId: info.voiceId || '', aliases: info.aliases || [] });
      }
    }
    return rows;
  }

  function renderTtsDrawerBody() {
    const cfg = ttsState.config;
    const tab = state.ttsTab || 'play';

    if (tab === 'play') {
      const activeSave = state.data?.activeSave || '';
      const saveTitle = activeSave ? `当前存档 · ${activeSave}` : '当前存档';
      const readyText = cfg.apiKey
        ? `已就绪 · ${ttsState.voices.length ? `${ttsState.voices.length} 个音色` : '点声音库拉取'}`
        : '尚未填写 API Key';
      const isDialogue = cfg.readMode !== 'full';
      const isBuffer = cfg.bufferMode === 'buffer';
      const markupOn = typeof cfg.markupEnabled === 'boolean' ? cfg.markupEnabled : Boolean(cfg.enabled);
      const defMarkupOn = typeof cfg.defaultNewSaveMarkupEnabled === 'boolean'
        ? cfg.defaultNewSaveMarkupEnabled
        : Boolean(cfg.defaultNewSaveEnabled);

      const soundCueOn = Boolean(cfg.soundCueEnabled);
      const sfxOn = cfg.sfxEnabled !== false;
      const ambOn = cfg.ambientEnabled !== false;
      const bgmOn = cfg.bgmEnabled !== false;
      const sfxPct = Math.round(Number(cfg.sfxVolume ?? 0.8) * 100);
      const ambPct = Math.round(Number(cfg.ambientVolume ?? 0.4) * 100);
      const bgmPct = Math.round(Number(cfg.bgmVolume ?? 0.45) * 100);
      const counts = audioState.catalog?.counts || {};
      const bgmReadyCount = Number(counts.defaultBgmAvailable || 0) + Number(counts.customBgmFiles || 0);
      const catalogNote = state.bridgeWin
        ? `音效 ${counts.sfxGroups || 0} · 环境 ${counts.ambientFiles || 0} · 配乐 ${bgmReadyCount}`
        : '离线合成';
      const trackSwitchRow = (swId, rangeId, label, checked, pct) =>
        h('div', { className: `sp-track-item${checked ? ' is-on' : ''}` },
          igsSwitchNode(swId, checked, label, checked ? `${pct}%` : '关'),
          h('div', { className: 'sp-track-slider' },
            h('input', { id: rangeId, type: 'range', className: 'sp-vol-range', min: 0, max: 100, value: pct }),
          ),
        );

      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title', title: saveTitle }, saveTitle),
            h('span', { className: 'igs-source-filter-note' }, readyText),
          ),
          igsSwitchNode('ttsMarkupEnabled', markupOn, '本存档开启台词标记'),
          igsSwitchNode('ttsSoundCueEnabled', soundCueOn, '本存档开启声音与配乐标记'),
          h('div', { className: 'igs-stats-hero-actions' },
            h('button', { id: 'ttsPlayLatest', className: 'igs-settings-action is-active', type: 'button' }, '朗读当前回复'),
            ttsState.status !== 'idle'
              ? h('button', { id: 'ttsStopNow', className: 'igs-settings-action is-danger', type: 'button' }, '停止朗读')
              : h('button', { className: 'igs-settings-action', 'data-tts-jump': 'connect', type: 'button' }, cfg.apiKey ? '接口与密钥' : '去填 API Key'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '声音与配乐'),
            h('span', { className: 'igs-source-filter-note' }, catalogNote),
          ),
          trackSwitchRow('ttsSfxEnabled', 'ttsSfxVol', '瞬时音效', sfxOn, sfxPct),
          trackSwitchRow('ttsAmbientEnabled', 'ttsAmbientVol', '环境底噪', ambOn, ambPct),
          trackSwitchRow('ttsBgmEnabled', 'ttsBgmVol', '背景音乐', bgmOn, bgmPct),
          igsSwitchNode('ttsVoiceFilterEnabled', cfg.voiceFilterEnabled !== false, '心声与电话人声质感'),
          igsSwitchNode('ttsHideSoundTags', cfg.hideSoundTags !== false, '隐藏正文声音标记'),
          h('div', { className: 'igs-settings-field' },
            h('span', null, '配乐风格'),
            h('div', { className: 'igs-segmented is-full' },
              [['modern', '现代'], ['ancient', '古风'], ['magic', '奇幻'], ['japanese', '和风'], ['all', '全部']].map(([val, lbl]) =>
                h('button', {
                  type: 'button',
                  className: `igs-segmented-btn${(cfg.bgmPack || 'modern') === val ? ' is-active' : ''}`,
                  'data-audio-pack': val,
                }, lbl),
              ),
            ),
          ),
          h('div', { className: 'igs-settings-field' },
            h('span', null, '播完后背景音乐'),
            h('div', { className: 'igs-segmented is-full' },
              [['fade', '随朗读淡出'], ['keep', '轻声保留']].map(([val, lbl]) =>
                h('button', {
                  type: 'button',
                  className: `igs-segmented-btn${(cfg.bgmAfterTurn || 'fade') === val ? ' is-active' : ''}`,
                  'data-audio-after': val,
                }, lbl),
              ),
            ),
          ),
          h('div', { className: 'igs-stats-hero-actions' },
            h('button', { id: 'ttsTestSfxBtn', className: 'igs-settings-action', type: 'button' }, '试听音效'),
            h('button', { id: 'ttsRefreshAudioBtn', className: 'igs-settings-action', type: 'button' }, '刷新本地目录'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-title' }, '朗读偏好'),
          igsSwitchNode('ttsShowFloorButton', cfg.showFloorButton !== false, '显示朗读按钮'),
          igsSwitchNode('ttsAutoPlay', Boolean(cfg.autoPlay), '正文生成后自动朗读'),
          igsSwitchNode('ttsDefaultNewMarkup', defMarkupOn, '新开存档默认开启台词标记'),
          h('div', { className: `igs-source-filter-grid${isDialogue ? '' : ' is-single'}` },
            h('label', { className: 'igs-settings-field' },
              h('span', null, '朗读模式'),
              h('select', { id: 'ttsReadMode' },
                h('option', { value: 'dialogue', selected: isDialogue }, '台词朗读'),
                h('option', { value: 'full', selected: !isDialogue }, '完整朗读'),
              ),
            ),
            isDialogue ? h('label', { className: 'igs-settings-field' },
              h('span', null, '朗读范围'),
              h('select', { id: 'ttsScope' },
                h('option', { value: 'all', selected: cfg.scope === 'all' }, '旁白 + 台词'),
                h('option', { value: 'dialogue', selected: cfg.scope === 'dialogue' }, '仅读台词'),
              ),
            ) : null,
          ),
          h('div', { className: `igs-source-filter-grid${isBuffer ? '' : ' is-single'}` },
            h('label', { className: 'igs-settings-field' },
              h('span', null, '播放方式'),
              h('select', { id: 'ttsBufferMode' },
                h('option', { value: 'stream', selected: cfg.bufferMode === 'stream' }, '出一句播一句'),
                h('option', { value: 'buffer', selected: cfg.bufferMode === 'buffer' }, '缓冲后开播'),
                h('option', { value: 'full', selected: cfg.bufferMode === 'full' }, '整楼就绪再播'),
              ),
            ),
            isBuffer ? h('label', { className: 'igs-settings-field' },
              h('span', null, '缓冲句数'),
              h('select', { id: 'ttsBufferCount' }, [2, 3, 4, 5].map((n) =>
                h('option', { value: String(n), selected: Number(cfg.bufferCount || 3) === n }, `${n} 句`),
              )),
            ) : null,
          ),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' },
              h('span', null, '朗读语速'),
              h('select', { id: 'ttsSpeed' }, TTS_SPEED_STEPS.map((sp) =>
                h('option', { value: String(sp), selected: Math.abs(cfg.speed - sp) < 0.01 }, `${sp}x`),
              )),
            ),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '长段断句字数'),
              h('input', { id: 'ttsMaxChars', type: 'number', min: 30, max: 200, value: cfg.maxSegmentChars }),
            ),
          ),
          igsSwitchNode('ttsHideTags', cfg.hideSpeakerTags !== false, '隐藏正文台词角色标记'),
          isDialogue ? igsSwitchNode('ttsReadUser', cfg.readUserDialogue, '朗读主角的台词') : null,
        ),
      );
    }

    if (tab === 'roles') {
      const allRows = buildScopedTtsCharacterRows();
      const filter = ttsState.roleScopeFilter || 'all';
      const visibleRows = allRows.filter((r) => filter === 'all' || r.scope === filter);
      const dnaChars = Object.keys(state.data?.assets?.characterDna || {});
      const dnaScopes = state.data?.assets?.characterScopes || {};
      const importableCount = dnaChars.filter((n) => {
        const sc = dnaScopes[n] === 'global' ? 'global' : 'card';
        return sc === 'global' ? !ttsState.globalCharacterVoices?.[n] : !ttsState.cardCharacterVoices?.[n];
      }).length;
      const draft = ttsState.newCharDraft || { name: '', aliases: '', scope: 'card', voiceId: '' };
      const activeSave = state.data?.activeSave || '';

      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '默认声线'),
            h('button', { className: 'igs-review-link is-primary', 'data-tts-jump': 'voices', type: 'button' }, '去声音库试听'),
          ),
          h('div', { className: 'igs-settings-field' },
            h('span', null, '旁白音色'),
            voicePickerTriggerNode('narrator', cfg.narratorVoice, '请选择旁白音色'),
          ),
          h('div', { className: 'igs-settings-field' },
            h('span', null, '未识别说话人默认台词音色'),
            voicePickerTriggerNode('defDlg', cfg.defaultDialogueVoice, '跟随旁白音色'),
          ),
          h('div', { className: 'igs-source-filter-grid' },
            h('label', { className: 'igs-settings-field' },
              h('span', null, '主角姓名'),
              h('input', { id: 'ttsUserCharName', value: cfg.userCharacterName || '', placeholder: '用于识别主角台词' }),
            ),
            h('div', { className: 'igs-settings-field' },
              h('span', null, '主角默认音色'),
              voicePickerTriggerNode('userVoice', cfg.userVoice, '跟随默认台词'),
            ),
          ),
          h('div', { className: 'igs-settings-row' },
            h('span'),
            h('button', { id: 'ttsSaveUserName', className: 'igs-settings-action is-active', type: 'button' }, '保存主角姓名'),
          ),
        ),
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '角色专属音色'),
            h('div', { className: 'igs-text-links' },
              importableCount > 0
                ? h('button', { id: 'ttsImportDnaChars', className: 'igs-review-link is-primary', type: 'button' }, '从角色库导入')
                : null,
              importableCount > 0 ? h('span', null, '·') : null,
              h('button', { id: 'ttsToggleAddChar', className: 'igs-review-link is-primary', type: 'button' }, ttsState.creatingVoiceChar ? '收起' : '新增角色'),
            ),
          ),
          h('div', { className: 'igs-segmented is-full' },
            [['all', '全部'], ['card', '本卡'], ['global', '全局']].map(([val, lbl]) =>
              h('button', { type: 'button', className: `igs-segmented-btn${filter === val ? ' is-active' : ''}`, 'data-tts-role-filter': val }, lbl),
            ),
          ),
          ttsState.creatingVoiceChar ? h('div', { className: 'igs-edit-card', style: { padding: '10px', gap: '8px', display: 'flex', flexDirection: 'column' } },
            h('div', { className: 'igs-source-filter-grid' },
              h('label', { className: 'igs-settings-field' }, h('span', null, '角色名'), h('input', { id: 'ttsNewCharName', value: draft.name || '', placeholder: '输入角色完整全名' })),
              h('label', { className: 'igs-settings-field' }, h('span', null, '别名'), h('input', { id: 'ttsNewCharAliases', value: draft.aliases || '', placeholder: '多个用逗号分隔' })),
            ),
            activeSave ? h('div', { className: 'igs-settings-field' },
              h('span', null, '归属范围'),
              h('div', { className: 'igs-segmented is-full' },
                h('button', { type: 'button', className: `igs-segmented-btn${draft.scope !== 'global' ? ' is-active' : ''}`, 'data-tts-new-scope': 'card' }, '本卡'),
                h('button', { type: 'button', className: `igs-segmented-btn${draft.scope === 'global' ? ' is-active' : ''}`, 'data-tts-new-scope': 'global' }, '全局'),
              ),
            ) : null,
            h('div', { className: 'igs-settings-field' },
              h('span', null, '绑定音色'),
              voicePickerTriggerNode('newChar', draft.voiceId || '', '选择该角色音色'),
            ),
            h('div', { className: 'igs-settings-row' },
              h('span'),
              h('button', { id: 'ttsAddCharSubmit', className: 'igs-settings-action is-active', type: 'button' }, '添加绑定'),
            ),
          ) : null,
          visibleRows.length
            ? h('div', { className: 'sp-tts-char-list' }, visibleRows.map((row) =>
                h('div', { className: 'sp-tts-char-row' },
                  h('div', { className: 'sp-tts-char-head' },
                    h('div', { className: 'sp-tts-char-name-wrap' },
                      h('b', null, row.name),
                      h('span', { className: `igs-scope-tag${row.scope === 'card' ? ' is-private' : ''}` }, row.scope === 'card' ? '本卡' : '全局'),
                      (row.aliases || []).length ? h('span', { className: 'igs-scope-tag' }, row.aliases.join(' / ')) : null,
                    ),
                    h('div', { className: 'igs-text-links' },
                      activeSave ? h('button', { type: 'button', className: 'igs-review-link', 'data-tts-move-char': row.name, 'data-tts-move-scope': row.scope }, row.scope === 'card' ? '转全局' : '转本卡') : null,
                      activeSave ? h('span', null, '·') : null,
                      h('button', { type: 'button', className: 'igs-review-link is-danger', 'data-tts-del-char': row.name, 'data-tts-del-scope': row.scope }, '移除'),
                    ),
                  ),
                  voicePickerTriggerNode('char', row.voiceId, '跟随默认台词', { charName: row.name, charScope: row.scope }),
                ),
              ))
            : h('div', { className: 'igs-source-filter-note', style: { textAlign: 'center', padding: '8px 0' } }, '当前分类下暂无角色音色'),
        ),
      );
    }

    if (tab === 'voices') {
      const tier = ttsState.voiceTierFilter || 'all';
      const gFilter = ttsState.voiceGenderFilter || 'all';
      const lang = ttsState.voiceLangFilter || 'all';
      return h('div', { className: 'igs-settings-grid' },
        h('div', { className: 'igs-source-filter' },
          h('div', { className: 'igs-source-filter-head' },
            h('div', { className: 'igs-source-filter-title' }, '在线声音库'),
            h('div', { className: 'igs-text-links' },
              h('button', { id: 'ttsTogglePreviewInput', className: 'igs-review-link', type: 'button' }, ttsState.showPreviewInput ? '收起试听词' : '试听词'),
              h('span', null, '·'),
              h('button', { id: 'ttsRefreshVoices', className: 'igs-review-link is-primary', type: 'button' }, ttsState.voicesLoading ? '刷新中…' : '刷新'),
              cfg.panelUrl ? h('span', null, '·') : null,
              cfg.panelUrl ? h('a', { href: cfg.panelUrl, target: '_blank', rel: 'noopener noreferrer', className: 'igs-review-link' }, '管理台') : null,
            ),
          ),
          ttsState.voicesError ? h('div', { className: 'igs-settings-result is-error' }, ttsState.voicesError) : null,
          ttsState.showPreviewInput ? h('label', { className: 'igs-settings-field' },
            h('input', { id: 'ttsPreviewText', value: ttsState.previewText, placeholder: '输入一句中文/日文/英文用来试听音色' }),
          ) : null,
          h('div', { className: 'sp-tts-filter-row' },
            h('div', { className: 'igs-segmented' },
              [
                ['all', '全部'],
                ['private', '私有'],
                ['public', '公共'],
              ].map(([v, lbl]) =>
                h('button', { type: 'button', className: `igs-segmented-btn${tier === v ? ' is-active' : ''}`, 'data-tts-tier': v }, lbl),
              ),
            ),
            h('select', { id: 'ttsGenderFilterSel', className: 'sp-tts-mini-sel', 'aria-label': '按性别筛选' },
              [['all', '性别'], ['f', '女声'], ['m', '男声'], ['n', '中性'], ['u', '未标']].map(([v, lbl]) =>
                h('option', { value: v, selected: gFilter === v }, lbl),
              ),
            ),
            h('select', { id: 'ttsLangFilterSel', className: 'sp-tts-mini-sel', 'aria-label': '按语种筛选' },
              [['all', '语种'], ['zh', '中文'], ['ja', '日文'], ['en', '英文']].map(([v, lbl]) =>
                h('option', { value: v, selected: lang === v }, lbl),
              ),
            ),
          ),
          h('label', { className: 'igs-settings-field' },
            h('input', { id: 'ttsVoiceSearch', value: ttsState.voiceSearch, placeholder: '搜索音色名、声优、标签或备注…' }),
          ),
          h('div', { id: 'ttsVoiceTagBarWrap' }, renderTtsVoiceTagBar()),
          h('div', { id: 'ttsVoiceListWrap' }, renderTtsVoiceCardsList()),
        ),
      );
    }

    // tab === 'connect'
    const probe = ttsState.probeResult;
    const cacheText = ttsState.cacheCount === null ? '统计中…' : `${ttsState.cacheCount} 条`;
    return h('div', { className: 'igs-settings-grid' },
      h('div', { className: 'igs-source-filter' },
        h('div', { className: 'igs-source-filter-head' },
          h('div', { className: 'igs-source-filter-title' }, '在线 TTS 服务连接'),
          cfg.panelUrl ? h('a', { href: cfg.panelUrl, target: '_blank', rel: 'noopener noreferrer', className: 'igs-review-link is-primary' }, '打开管理台') : null,
        ),
        h('label', { className: 'igs-settings-field' },
          h('span', null, '服务地址'),
          h('input', { id: 'ttsBaseUrl', value: cfg.baseUrl, placeholder: 'https://your-tts-server.example.com' }),
        ),
        h('label', { className: 'igs-settings-field' },
          h('span', null, 'API Key'),
          h('input', { id: 'ttsApiKey', type: 'password', autocomplete: 'off', value: cfg.apiKey, placeholder: '粘贴你的 TTS 接口密钥' }),
        ),
        h('label', { className: 'igs-settings-field' },
          h('span', null, '管理台快捷链接'),
          h('input', { id: 'ttsPanelUrl', value: cfg.panelUrl, placeholder: '留空自动隐藏' }),
        ),
        h('div', { className: 'igs-source-filter-grid' },
          h('label', { className: 'igs-settings-field' },
            h('span', null, '接口格式'),
            h('select', { id: 'ttsApiFormat' },
              h('option', { value: 'fish', selected: cfg.apiFormat === 'fish' }, 'Fish 兼容'),
              h('option', { value: 'openai', selected: cfg.apiFormat === 'openai' }, 'OpenAI 兼容'),
            ),
          ),
          h('label', { className: 'igs-settings-field' },
            h('span', null, '音频格式'),
            h('select', { id: 'ttsRespFmt' },
              h('option', { value: 'mp3', selected: cfg.responseFormat === 'mp3' }, 'MP3'),
              h('option', { value: 'wav', selected: cfg.responseFormat === 'wav' }, 'WAV'),
            ),
          ),
        ),
        h('div', { className: 'igs-settings-row' },
          h('span', { className: 'igs-source-filter-note' }, '密钥仅留本机'),
          h('div', { className: 'igs-inline-actions' },
            h('button', { id: 'ttsSaveConnect', className: 'igs-settings-action', type: 'button' }, '保存设置'),
            h('button', { id: 'ttsProbeBtn', className: 'igs-settings-action is-active', type: 'button' }, probe?.loading ? '测试中…' : '测连通并拉音色'),
          ),
        ),
        probe && !probe.loading ? h('div', { className: `igs-settings-result${probe.ok ? '' : ' is-error'}` },
          h('div', { className: 'igs-settings-result-main' }, probe.text),
        ) : null,
      ),
      h('div', { className: 'igs-source-filter' },
        h('div', { className: 'igs-source-filter-title' }, '读音替换表'),
        h('label', { className: 'igs-settings-field' },
          h('span', null, '每行一条「原词=替换读音」'),
          h('textarea', { id: 'ttsLexicon', rows: 3, value: cfg.lexicon || '', placeholder: '原词=替换读音' }),
        ),
        h('div', { className: 'igs-settings-row' },
          h('span', { className: 'igs-source-filter-note' }, `本地音频缓存：${cacheText}`),
          h('div', { className: 'igs-inline-actions' },
            h('button', { id: 'ttsClearCache', className: 'igs-settings-action', type: 'button' }, '清空缓存'),
            h('button', { id: 'ttsSaveLexicon', className: 'igs-settings-action is-active', type: 'button' }, '保存词典'),
          ),
        ),
      ),
    );
  }

  function renderDrawerBody() {
    const d = state.data;
    if (!d) {
      return h('div', { className: 'igs-source-filter', style: { textAlign: 'center', padding: '24px 16px' } },
        h('div', { className: 'igs-source-filter-title' }, state.bridgeWin ? '正在同步故事月台数据…' : '等待连接故事月台'),
        h('div', { className: 'igs-source-filter-note' }, '请先在侧边栏打开一次故事月台以同步配置与存档数据。'),
        h('div', { className: 'igs-inline-actions', style: { justifyContent: 'center', marginTop: '6px' } },
          h('button', { className: 'igs-settings-action is-active', 'data-retry': '1', type: 'button' }, '重新连接'),
        ),
      );
    }
    if (state.module === 'tts') {
      return renderTtsDrawerBody();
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
            h('label', { className: 'igs-settings-field' }, h('span', null, '角色名'), h('input', { id: 'mDnaName', value: curKey, placeholder: '如：角色名' })),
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
          summary: String(entry?.summary || '').trim(),
          prompt: String(entry?.prompt ?? entry?.description ?? '').trim(),
          promptHalfBody: String(entry?.promptHalfBody ?? entry?.descriptionHalfBody ?? '').trim(),
          _scope: filter,
        };
        if (q && !row.name.toLowerCase().includes(q) && !row.summary.toLowerCase().includes(q) && !row.prompt.toLowerCase().includes(q)) continue;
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
          h('label', { className: 'igs-settings-field' }, h('span', null, '外观简述'), h('input', { id: 'mOwSummary', placeholder: '选填，简短写明款式颜色供正文参考，留空将自动提炼' })),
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
          h('label', { className: 'igs-settings-field' }, h('span', null, '外观简述'), h('input', { id: 'mEditOwSummary', value: editing.summary || '', placeholder: '选填，简短写明款式颜色供正文参考，留空将自动提炼' })),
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
                  h('button', { className: 'is-primary-soft', 'data-g-orig': g.id, type: 'button' }, '原图'),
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

  function formatImgBytes(bytes) {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(n / 1024))} KB`;
  }

  function isIosMobileEnv() {
    const ua = String(navigator.userAgent || '');
    return /iP(hone|ad|od)/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }

  function dataUrlToBlobSafe(dataUrl) {
    const m = /^data:([^;,]+);base64,(.+)$/i.exec(String(dataUrl || ''));
    if (!m) return null;
    try {
      const bin = atob(m[2]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: m[1] || 'image/png' });
    } catch {
      return null;
    }
  }

  function triggerTopImageDownload(dataUrl, fileName) {
    try {
      const blob = dataUrlToBlobSafe(dataUrl);
      if (!blob) return false;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = String(fileName || 'story-cg.png').trim() || 'story-cg.png';
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 15000);
      return true;
    } catch {
      return false;
    }
  }

  function getCachedOriginalEntry(cgId) {
    if (!cgId || !state.originalCache.has(cgId)) return null;
    const val = state.originalCache.get(cgId);
    state.originalCache.delete(cgId);
    state.originalCache.set(cgId, val);
    return val;
  }

  function setCachedOriginalEntry(cgId, entry) {
    if (!cgId || !entry?.dataUrl) return;
    if (state.originalCache.has(cgId)) state.originalCache.delete(cgId);
    state.originalCache.set(cgId, entry);
    while (state.originalCache.size > 6) {
      const oldest = state.originalCache.keys().next().value;
      if (oldest === undefined) break;
      state.originalCache.delete(oldest);
    }
  }

  async function fetchDrawerOriginalCg(cgId) {
    const cached = getCachedOriginalEntry(cgId);
    if (cached) return { ok: true, entry: cached };
    const saveName = state.data?.activeSave || '';
    const item = (state.data?.gallery || []).find((x) => x.id === cgId) || null;
    const res = await sendBridgeAction('getImage', {
      saveName,
      cgId,
      filePath: item?.pngPath || item?.previewPath || '',
      original: true,
    }, 60000);
    if (!res?.ok || !res.dataUrl) {
      return { ok: false, error: res?.error || '未能读取原图' };
    }
    const entry = {
      dataUrl: res.dataUrl,
      fileName: res.fileName || `${cgId || 'story-cg'}.png`,
      bytes: Number(res.bytes || 0),
    };
    setCachedOriginalEntry(cgId, entry);
    return { ok: true, entry };
  }

  async function downloadDrawerOriginalCg(cgId, btnEl = null, opts = {}) {
    const prevText = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '读取中…';
    }
    try {
      const loaded = await fetchDrawerOriginalCg(cgId);
      if (!loaded.ok) {
        showToast(loaded.error);
        if (btnEl) btnEl.textContent = prevText;
        return null;
      }
      const { entry } = loaded;
      if (opts.updateLightboxImg && state.lightboxCgId === cgId) {
        const lbImg = shadowRoot?.getElementById('spCgLightboxImg');
        if (lbImg) lbImg.src = entry.dataUrl;
      }
      if (btnEl) btnEl.textContent = opts.loadedLabel || '已存';
      triggerTopImageDownload(entry.dataUrl, entry.fileName);
      const sz = formatImgBytes(entry.bytes);
      if (isIosMobileEnv()) {
        showToast(`已载入原图${sz ? `（${sz}）` : ''}，点图放大可长按存相册`);
      } else {
        showToast(`已开始保存原图${sz ? `（${sz}）` : ''}`);
      }
      return entry;
    } catch (err) {
      showToast(err?.message || '读取原图失败');
      if (btnEl) btnEl.textContent = prevText;
      return null;
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  function closeDrawerCgLightbox() {
    state.lightboxCgId = '';
    const mask = shadowRoot?.getElementById('spCgLightboxMask');
    if (mask) mask.hidden = true;
  }

  async function openDrawerCgLightbox(cgId) {
    const g = (state.data?.gallery || []).find((x) => x.id === cgId);
    if (!g || !shadowRoot) return;
    state.lightboxCgId = cgId;
    const mask = shadowRoot.getElementById('spCgLightboxMask');
    const imgEl = shadowRoot.getElementById('spCgLightboxImg');
    const titleEl = shadowRoot.getElementById('spCgLightboxTitle');
    const saveBtn = shadowRoot.getElementById('spCgLightboxSave');
    if (!mask || !imgEl) return;
    if (titleEl) titleEl.textContent = g.analysis || '剧情画面';
    const cachedOrig = getCachedOriginalEntry(cgId);
    imgEl.src = cachedOrig?.dataUrl || state.imgCache.get(cgId) || '';
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = cachedOrig ? '已载原图' : '下载原图';
    }
    mask.hidden = false;
    if (!cachedOrig) {
      if (saveBtn) saveBtn.textContent = '载入原图中…';
      try {
        const loaded = await fetchDrawerOriginalCg(cgId);
        if (state.lightboxCgId !== cgId) return;
        if (loaded.ok) {
          imgEl.src = loaded.entry.dataUrl;
          if (saveBtn) saveBtn.textContent = '下载原图';
        } else if (saveBtn) {
          saveBtn.textContent = '下载原图';
        }
      } catch {
        if (saveBtn && state.lightboxCgId === cgId) saveBtn.textContent = '下载原图';
      }
    }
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
    const ttsSubNav = shadowRoot.getElementById('spTtsSubNav');
    if (ttsSubNav) ttsSubNav.hidden = state.module !== 'tts';
    shadowRoot.querySelectorAll('#spSubNav .igs-page-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === state.cgTab));
    shadowRoot.querySelectorAll('#spTtsSubNav .igs-page-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.ttsTab === state.ttsTab));
    if (state.module === 'tts' && ttsState.config.baseUrl && !ttsState.voices.length && !ttsState.voicesLoading && !ttsState.voicesError) {
      fetchTtsVoices({ silent: true }).catch(() => {});
    }
    if (state.module === 'tts' && state.ttsTab === 'connect' && ttsState.cacheCount === null) {
      refreshTtsCacheCount().then(() => { if (state.open && state.module === 'tts' && state.ttsTab === 'connect') renderDrawer(); });
    }
    const body = shadowRoot.getElementById('spBody');
    const scroller = shadowRoot.querySelector('.igs-settings-content');
    const prevScroll = scroller ? scroller.scrollTop : 0;
    const prevVoiceList = shadowRoot.querySelector('.sp-tts-voice-list');
    const prevVoiceScroll = prevVoiceList ? prevVoiceList.scrollTop : 0;
    if (body) {
      setNodeChildren(body, renderDrawerBody());
      if (state.module === 'cg' && state.cgTab === 'gallery') hydrateDrawerThumbs();
    }
    if (scroller && prevScroll > 0) scroller.scrollTop = prevScroll;
    if (prevVoiceScroll > 0) {
      const nextVoiceList = shadowRoot.querySelector('.sp-tts-voice-list');
      if (nextVoiceList) nextVoiceList.scrollTop = prevVoiceScroll;
    }
  }

  const SHADOW_CSS = `
        :host { --igs-settings-shell-bg:#FAF6EE; --igs-settings-panel:#F3EFE4; --igs-settings-surface:#F1ECE0; --igs-settings-field:#E9E3D3; --igs-settings-highlight:#E1DAC7; --igs-settings-raised:#FDFBF6; --igs-settings-paper:#EAE4D4; --igs-settings-line:rgba(118,141,113,.14); --igs-settings-line-strong:rgba(118,141,113,.28); --igs-settings-ink:#232623; --igs-settings-ink-2:#353835; --igs-settings-ink-3:#788078; --igs-settings-ink-4:#969E95; --igs-settings-accent:#768D71; --igs-settings-on-accent:#fff; --igs-settings-knob:#FDFBF6; --igs-settings-danger:#A64632; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei",sans-serif; }
        * { box-sizing:border-box; box-shadow:none !important; }
        [hidden] { display:none !important; }
        .sp-fab { position:fixed; right:14px; bottom:calc(56px + env(safe-area-inset-bottom, 0px)); z-index:2; pointer-events:auto; display:inline-flex; align-items:center; gap:5px; border:0; background:var(--igs-settings-raised); color:var(--igs-settings-ink); border-radius:999px; padding:5px 11px; font:inherit; font-size:11.5px; font-weight:500; line-height:1.35; cursor:pointer; touch-action:none; -webkit-tap-highlight-color:transparent; }
        .sp-fab-dot { display:none; width:6px; height:6px; border-radius:50%; background:var(--igs-settings-ink-4); flex-shrink:0; }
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
        .igs-image-cg-tile { display:flex; flex-direction:column; gap:5px; font-size:11.5px; min-width:0; }
        .igs-image-cg-tile img { width:100%; aspect-ratio:16/10; object-fit:cover; border:0; border-radius:8px; background:var(--igs-settings-paper); cursor:zoom-in; }
        .igs-image-cg-title { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--igs-settings-ink-2); }
        .igs-image-cg-ops { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:4px; }
        .igs-image-cg-ops > button { height:26px; padding:0 4px; border:0; border-radius:999px; background:var(--igs-settings-paper); color:var(--igs-settings-ink-2); font:inherit; font-size:11px; white-space:nowrap; cursor:pointer; }
        .igs-image-cg-ops > button.is-primary-soft { background:var(--igs-settings-highlight); color:var(--igs-settings-accent); font-weight:500; }
        .igs-image-cg-ops > button.is-danger { color:var(--igs-settings-danger); }
        .sp-cg-lb-mask { position:fixed; inset:0; z-index:2147483150; background:rgba(16,18,22,.88); display:flex; align-items:center; justify-content:center; padding:16px; }
        .sp-cg-lb-box { width:min(520px, 100%); max-height:92vh; display:flex; flex-direction:column; align-items:center; gap:10px; overflow:auto; }
        .sp-cg-lb-img { width:100%; max-height:68vh; object-fit:contain; border:0; border-radius:12px; background:rgba(255,255,255,.04); }
        .sp-cg-lb-title { color:#ECEFF4; font-size:12.5px; text-align:center; }
        .sp-cg-lb-ops { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; }
        .sp-cg-lb-btn { border:0; height:32px; padding:0 14px; border-radius:999px; background:rgba(255,255,255,.14); color:#F8FAFC; font:inherit; font-size:12px; font-weight:500; cursor:pointer; }
        .sp-cg-lb-btn.is-primary { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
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
        .igs-scope-tag.is-private { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .sp-tts-voice-group-head { display:flex; align-items:center; gap:8px; padding:4px 2px 2px; font-size:11px; font-weight:600; color:var(--igs-settings-ink-3); }
        .sp-tts-voice-group-head::after { content:""; flex:1; height:1px; background:var(--igs-settings-line-strong); }
        .igs-trait-chip.is-active .igs-scope-tag { background:rgba(255,255,255,.22); color:var(--igs-settings-on-accent); }
        .igs-field-head-row { display:flex; align-items:center; justify-content:space-between; gap:6px; }
        .igs-inline-actions { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
        .igs-page-tabs.is-tts { grid-template-columns:repeat(4, minmax(0, 1fr)); }
        .sp-tts-voice-list { display:flex; flex-direction:column; gap:8px; max-height:52vh; overflow-y:auto; -webkit-overflow-scrolling:touch; }
        .sp-tts-voice-card { display:flex; flex-direction:column; gap:5px; padding:10px 12px; border:0; border-radius:6px; background:var(--igs-settings-field); }
        .sp-tts-voice-head { display:flex; align-items:center; justify-content:space-between; gap:8px; min-width:0; }
        .sp-tts-voice-title { display:flex; align-items:center; flex-wrap:wrap; gap:5px; font-size:12.5px; color:var(--igs-settings-ink); min-width:0; flex:1; }
        .sp-tts-voice-name { font-weight:600; color:var(--igs-settings-ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
        .sp-tts-filter-row { display:flex; align-items:center; gap:6px; min-width:0; }
        .sp-tts-filter-row .igs-segmented { flex:1; min-width:0; }
        .sp-tts-filter-row .igs-segmented-btn { padding:0 5px; }
        .sp-tts-mini-sel { height:32px; padding:0 8px; border:0; border-radius:999px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); font:inherit; font-size:11.5px; outline:none; flex-shrink:0; }
        .sp-tts-card-foot { display:flex; align-items:center; justify-content:space-between; gap:6px; }
        .sp-tts-gender-link { border:0; background:transparent; padding:2px 4px; border-radius:4px; color:var(--igs-settings-ink-4); font:inherit; font-size:11px; cursor:pointer; white-space:nowrap; flex-shrink:0; }
        .sp-tts-gender-link:hover { color:var(--igs-settings-ink-2); }
        .sp-picker-trigger { width:100%; height:35px; padding:0 10px; border:0; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink); font:inherit; font-size:12.5px; display:flex; align-items:center; justify-content:space-between; gap:8px; cursor:pointer; text-align:left; }
        .sp-tts-char-row .sp-picker-trigger, .igs-edit-card .sp-picker-trigger { background:var(--igs-settings-raised); height:32px; }
        .sp-picker-trigger-val { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
        .sp-picker-caret { color:var(--igs-settings-ink-3); font-size:11px; flex-shrink:0; }
        .igs-source-filter-grid.is-single { grid-template-columns:minmax(0, 1fr); }
        .igs-segmented.is-full { display:grid; width:100%; }
        .sp-tts-voice-card .igs-settings-action { height:auto; padding:2px 6px; background:transparent; color:var(--igs-settings-ink-2); font-size:12px; }
        .sp-tts-voice-card .igs-settings-action:hover, .sp-tts-voice-card .igs-settings-action.is-active { background:var(--igs-settings-highlight); color:var(--igs-settings-accent); }
        .sp-tts-char-name-wrap { display:flex; align-items:center; flex-wrap:wrap; gap:3px; min-width:0; flex:1; }
        .sp-picker-mask { position:absolute; inset:0; z-index:20; background:rgba(0,0,0,.32); display:flex; align-items:center; justify-content:center; padding:12px; }
        .sp-picker-sheet { width:100%; max-height:82%; background:var(--igs-settings-shell-bg); color:var(--igs-settings-ink); border-radius:12px; display:flex; flex-direction:column; overflow:hidden; }
        .sp-picker-head { height:42px; padding:0 12px 0 14px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; }
        .sp-picker-title { font-size:13px; font-weight:600; color:var(--igs-settings-ink); }
        .sp-picker-list { flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:0 12px 14px; display:flex; flex-direction:column; gap:4px; }
        .sp-picker-group { display:flex; align-items:center; gap:10px; padding:10px 4px 4px; font-size:11px; font-weight:600; color:var(--igs-settings-ink-3); text-align:center; }
        .sp-picker-group::before, .sp-picker-group::after { content:""; flex:1; height:1px; background:var(--igs-settings-line-strong); }
        .sp-picker-search-wrap { padding:0 12px 8px; flex-shrink:0; }
        .sp-picker-search { width:100%; border:0; outline:none; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink); font:inherit; font-size:12px; padding:7px 10px; }
        .sp-picker-search:focus { background:var(--igs-settings-raised); }
        .sp-picker-opt { width:100%; min-height:36px; padding:7px 10px; border:0; border-radius:7px; background:var(--igs-settings-surface); color:var(--igs-settings-ink); font:inherit; font-size:12.5px; display:flex; flex-direction:column; align-items:stretch; gap:3px; cursor:pointer; text-align:left; }
        .sp-picker-opt:hover { background:var(--igs-settings-field); }
        .sp-picker-opt.is-selected { background:var(--igs-settings-highlight); }
        .sp-picker-opt-top { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; min-width:0; }
        .sp-picker-opt-name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
        .sp-picker-opt.is-selected .sp-picker-opt-name { font-weight:600; }
        .sp-picker-opt-tags { font-size:11px; color:var(--igs-settings-ink-3); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%; }
        .sp-picker-opt-meta { font-size:11px; color:var(--igs-settings-ink-3); font-weight:400; white-space:nowrap; flex-shrink:0; display:inline-flex; align-items:center; gap:6px; }
        .sp-picker-check { color:var(--igs-settings-accent); font-weight:700; }
        .sp-tts-tag-bar { display:flex; align-items:center; gap:6px; overflow-x:auto; scrollbar-width:none; padding-bottom:1px; }
        .sp-tts-tag-bar::-webkit-scrollbar { display:none; }
        .sp-tts-tag-filter-chip { flex:0 0 auto; height:24px; padding:0 9px; border:0; border-radius:999px; background:var(--igs-settings-field); color:var(--igs-settings-ink-3); font:inherit; font-size:11px; cursor:pointer; white-space:nowrap; }
        .sp-tts-tag-filter-chip:hover { background:var(--igs-settings-highlight); color:var(--igs-settings-ink); }
        .sp-tts-tag-filter-chip.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); font-weight:600; }
        .sp-tts-tags-row { display:flex; flex-wrap:wrap; align-items:center; gap:5px; min-width:0; }
        .sp-tts-style-tag { display:inline-flex; align-items:center; height:20px; padding:0 7px; border-radius:4px; background:var(--igs-settings-raised); color:var(--igs-settings-ink-2); font-size:11px; font-weight:500; white-space:nowrap; }
        .sp-tts-note-text { font-size:11.5px; line-height:1.45; color:var(--igs-settings-ink-3); word-break:break-word; }
        .sp-tts-foot-right { display:inline-flex; align-items:center; gap:3px; flex-shrink:0; }
        .sp-tag-mask { position:absolute; inset:0; z-index:26; background:rgba(0,0,0,.34); display:flex; align-items:center; justify-content:center; padding:14px; }
        .sp-tag-dialog { width:min(332px, 100%); max-height:86%; overflow-y:auto; background:var(--igs-settings-shell-bg); color:var(--igs-settings-ink); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:11px; }
        .sp-preset-grid { display:flex; flex-wrap:wrap; gap:6px; }
        .sp-preset-chip { height:27px; padding:0 10px; border:0; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); font:inherit; font-size:12px; cursor:pointer; white-space:nowrap; }
        .sp-preset-chip:hover { background:var(--igs-settings-highlight); }
        .sp-preset-chip.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); font-weight:600; }
        .sp-dialog-foot { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:2px; }
        .sp-gender-mask { position:absolute; inset:0; z-index:25; background:rgba(0,0,0,.32); display:flex; align-items:center; justify-content:center; padding:18px; }
        .sp-gender-dialog { width:min(280px, 100%); background:var(--igs-settings-shell-bg); color:var(--igs-settings-ink); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:10px; }
        .sp-gender-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
        .sp-gender-title { font-size:13px; font-weight:600; color:var(--igs-settings-ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
        .sp-gender-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .sp-gender-opt { height:36px; border:0; border-radius:8px; background:var(--igs-settings-surface); color:var(--igs-settings-ink-2); font:inherit; font-size:12.5px; font-weight:500; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
        .sp-gender-opt.is-selected { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); font-weight:600; }
        .sp-tts-char-list { display:flex; flex-direction:column; gap:8px; }
        .sp-tts-char-row { display:flex; flex-direction:column; gap:6px; padding:9px 10px; border:0; border-radius:6px; background:var(--igs-settings-field); }
        .sp-tts-char-row select { width:100%; height:32px; padding:0 9px; border:0; border-radius:6px; background:var(--igs-settings-raised); color:var(--igs-settings-ink); font:inherit; font-size:12.5px; outline:none; }
        .sp-tts-char-head { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12.5px; color:var(--igs-settings-ink); }
        .sp-tts-mini-host { position:fixed; left:50%; transform:translateX(-50%); bottom:calc(154px + env(safe-area-inset-bottom, 0px)); width:min(520px, calc(100vw - 20px)); z-index:4; pointer-events:auto; display:flex; flex-direction:column; gap:6px; }
        .sp-tts-fab { position:fixed; right:76px; bottom:calc(56px + env(safe-area-inset-bottom, 0px)); z-index:2; pointer-events:auto; display:inline-flex; align-items:center; justify-content:center; border:0; background:var(--igs-settings-raised); color:var(--igs-settings-ink); border-radius:999px; padding:5px 12px; font:inherit; font-size:11.5px; font-weight:500; line-height:1.35; cursor:pointer; -webkit-tap-highlight-color:transparent; }
        .sp-tts-fab.is-sage-shimmer {
          background-color:var(--sp-fab-shimmer-bg, var(--igs-settings-raised));
          background-image:var(--sp-fab-shimmer-grad);
          background-size:260% 100%;
          color:var(--sp-fab-shimmer-fg, var(--igs-settings-ink));
          font-weight:600;
          animation:spFabThemeFlow 2.7s linear infinite, spFabThemeGlow 2.7s ease-in-out infinite;
        }
        @keyframes spFabThemeFlow {
          0% { background-position:220% 50%; }
          100% { background-position:-40% 50%; }
        }
        @keyframes spFabThemeGlow {
          0%, 100% { box-shadow:var(--sp-fab-glow-a, 0 2px 10px rgba(118, 141, 113, 0.24)); }
          50% { box-shadow:var(--sp-fab-glow-b, 0 4px 16px rgba(118, 141, 113, 0.42)); }
        }
        .sp-tts-mini { display:flex; flex-direction:column; gap:7px; padding:9px 11px; border:0; border-radius:10px; background:var(--igs-settings-raised); color:var(--igs-settings-ink); }
        .sp-tts-mini-info { min-width:0; display:flex; flex-direction:column; gap:3px; cursor:pointer; }
        .sp-tts-mini-top { display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--igs-settings-ink-3); min-width:0; }
        .sp-tts-mini-dot { width:7px; height:7px; border-radius:50%; background:var(--igs-settings-ink-4); flex-shrink:0; }
        .sp-tts-mini-dot.is-playing { background:var(--igs-settings-accent); }
        .sp-tts-mini-dot.is-loading { background:var(--igs-settings-accent); opacity:.55; }
        .sp-tts-mini-dot.is-ready { background:var(--igs-settings-accent); opacity:.72; }
        .sp-tts-mini-dot.is-error { background:var(--igs-settings-danger); }
        .sp-tts-mini-role { flex:1; min-width:0; font-weight:600; color:var(--igs-settings-ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sp-tts-mini-meta { flex-shrink:0; white-space:nowrap; font-size:11px; color:var(--igs-settings-ink-3); }
        .sp-tts-mini-line { font-size:12px; color:var(--igs-settings-ink-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sp-tts-mini-line.is-error { color:var(--igs-settings-danger); }
        .sp-tts-mini-ops { display:flex; align-items:center; justify-content:flex-end; gap:5px; flex-wrap:nowrap; }
        .sp-tts-mbtn { min-width:28px; height:28px; padding:0 7px; border:0; border-radius:6px; background:var(--igs-settings-field); color:var(--igs-settings-ink-2); font:inherit; font-size:12px; font-weight:500; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; white-space:nowrap; -webkit-tap-highlight-color:transparent; }
        .sp-tts-mbtn:disabled { opacity:.38; cursor:default; }
        .sp-tts-mbtn.is-primary, .sp-tts-mbtn.is-active { background:var(--igs-settings-accent); color:var(--igs-settings-on-accent); }
        .sp-tts-mbtn.is-text { font-size:11px; padding:0 7px; }
        .sp-tts-mbtn.is-sm { height:24px; min-width:24px; padding:0 7px; font-size:11px; }
        .sp-tts-mbtn.is-muted { opacity:.48; }
        .sp-tts-audio-row { display:flex; align-items:center; gap:6px; padding:5px 7px; border-radius:6px; background:var(--igs-settings-surface); min-width:0; }
        .sp-tts-audio-now { flex:1; min-width:0; font-size:11.5px; color:var(--igs-settings-ink-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sp-tts-audio-now span { color:var(--igs-settings-ink-4); margin-left:4px; }
        .sp-track-item { border-radius:6px; background:var(--igs-settings-field); overflow:hidden; transition:background-color .18s ease; }
        .sp-track-item.is-on { background:var(--igs-settings-highlight); }
        .sp-track-item .igs-switch { height:36px; background:transparent; border-radius:0; }
        .sp-track-item .igs-switch:has(input:checked) { background:transparent; }
        .sp-track-slider { padding:0 12px 10px 52px; display:flex; align-items:center; }
        .sp-track-item:not(.is-on) .sp-track-slider { display:none; }
        input[type="range"].sp-vol-range { -webkit-appearance:none; appearance:none; width:100%; height:4px; border-radius:999px; background:var(--igs-settings-line-strong); outline:none; cursor:pointer; }
        input[type="range"].sp-vol-range::-webkit-slider-thumb { -webkit-appearance:none; appearance:none; width:13px; height:13px; border-radius:4px; background:var(--igs-settings-accent); }
        .sp-tts-playlist { max-height:42vh; display:flex; flex-direction:column; gap:6px; padding:10px; border:0; border-radius:10px; background:var(--igs-settings-shell-bg); color:var(--igs-settings-ink); }
        .sp-tts-playlist-head { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px; font-weight:600; color:var(--igs-settings-ink); }
        .sp-tts-playlist-list { flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; display:flex; flex-direction:column; gap:5px; }
        .sp-tts-pl-row { display:flex; flex-direction:column; gap:6px; padding:7px 8px; border-radius:6px; background:var(--igs-settings-field); }
        .sp-tts-pl-row.is-active { background:var(--igs-settings-highlight); }
        .sp-tts-pl-main { display:flex; align-items:flex-start; gap:7px; }
        .sp-tts-pl-role { flex-shrink:0; height:22px; padding:0 7px; border:0; border-radius:4px; background:var(--igs-settings-raised); color:var(--igs-settings-accent); font:inherit; font-size:11px; font-weight:600; cursor:pointer; }
        .sp-tts-pl-text { flex:1; min-width:0; border:0; background:transparent; color:var(--igs-settings-ink-2); font:inherit; font-size:12px; line-height:1.45; text-align:left; padding:1px 0; cursor:pointer; }
        .sp-tts-pl-editor { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
        .sp-tts-pl-sel { width:100%; height:28px; padding:0 7px; border:0; border-radius:5px; background:var(--igs-settings-raised); color:var(--igs-settings-ink); font:inherit; font-size:11.5px; }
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
      h('span', null, '月台'),
    );
    const ttsFabNode = h('button', { id: 'spTtsFab', className: 'sp-tts-fab', type: 'button' },
      h('span', { id: 'spTtsFabLbl' }, '朗读'),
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
            h('button', { className: 'igs-settings-nav-item', 'data-mod': 'tts', type: 'button' }, '语音朗读'),
          ),
          h('div', { id: 'spNavMask', className: 'igs-settings-nav-mask' }),
          h('div', { className: 'igs-settings-content' },
            h('div', { id: 'spSubNav', className: 'igs-page-tabs' },
              [['control', '生图'], ['connect', '连接'], ['dna', '角色'], ['wardrobe', '衣柜'], ['gallery', 'CG库'], ['presets', '日志']].map(([tab, label], idx) =>
                h('button', { className: `igs-page-tab${idx === 0 ? ' is-active' : ''}`, 'data-tab': tab, type: 'button' }, label),
              ),
            ),
            h('div', { id: 'spTtsSubNav', className: 'igs-page-tabs is-tts', hidden: true },
              [['play', '朗读'], ['roles', '角色'], ['voices', '声音库'], ['connect', '连接']].map(([tab, label], idx) =>
                h('button', { className: `igs-page-tab${idx === 0 ? ' is-active' : ''}`, 'data-tts-tab': tab, type: 'button' }, label),
              ),
            ),
            h('div', { id: 'spBody' }),
          ),
        ),
        h('div', { id: 'spVoicePickerMask', className: 'sp-picker-mask', hidden: true },
          h('div', { className: 'sp-picker-sheet' },
            h('div', { className: 'sp-picker-head' },
              h('span', { id: 'spVoicePickerTitle', className: 'sp-picker-title' }, '选择音色'),
              h('button', { id: 'spVoicePickerClose', className: 'igs-review-link', type: 'button' }, '关闭'),
            ),
            h('div', { className: 'sp-picker-search-wrap' },
              h('input', { id: 'spVoicePickerSearch', className: 'sp-picker-search', type: 'text', placeholder: '按音色名、风格标签或备注搜索…' }),
            ),
            h('div', { id: 'spVoicePickerList', className: 'sp-picker-list' }),
          ),
        ),
        h('div', { id: 'spGenderMask', className: 'sp-gender-mask', hidden: true },
          h('div', { className: 'sp-gender-dialog' },
            h('div', { className: 'sp-gender-head' },
              h('span', { id: 'spGenderTitle', className: 'sp-gender-title' }, '标性别'),
              h('button', { id: 'spGenderClose', className: 'igs-review-link', type: 'button' }, '取消'),
            ),
            h('div', { id: 'spGenderGrid', className: 'sp-gender-grid' }),
          ),
        ),
        h('div', { id: 'spTagMask', className: 'sp-tag-mask', hidden: true },
          h('div', { className: 'sp-tag-dialog' },
            h('div', { className: 'sp-gender-head' },
              h('span', { id: 'spTagTitle', className: 'sp-gender-title' }, '标签与备注'),
              h('button', { id: 'spTagClose', className: 'igs-review-link', type: 'button' }, '取消'),
            ),
            h('div', { id: 'spTagPresetGrid', className: 'sp-preset-grid' }),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '自定义标签'),
              h('input', { id: 'spTagCustomInput', type: 'text', placeholder: '多个标签用空格或逗号分隔' }),
            ),
            h('label', { className: 'igs-settings-field' },
              h('span', null, '备注'),
              h('input', { id: 'spTagNoteInput', type: 'text', placeholder: '例如：适合冷静职场角色' }),
            ),
            h('div', { className: 'sp-dialog-foot' },
              h('button', { id: 'spTagClear', className: 'igs-review-link', type: 'button' }, '清空'),
              h('button', { id: 'spTagSave', className: 'igs-settings-action is-active', type: 'button' }, '保存'),
            ),
          ),
        ),
      ),
    );

    const cgLightboxMask = h('div', { id: 'spCgLightboxMask', className: 'sp-cg-lb-mask', hidden: true },
      h('div', { className: 'sp-cg-lb-box' },
        h('img', { id: 'spCgLightboxImg', className: 'sp-cg-lb-img', alt: '剧情原图' }),
        h('div', { id: 'spCgLightboxTitle', className: 'sp-cg-lb-title' }, ''),
        h('div', { className: 'sp-cg-lb-ops' },
          h('button', { id: 'spCgLightboxSave', className: 'sp-cg-lb-btn is-primary', type: 'button' }, '下载原图'),
          h('button', { id: 'spCgLightboxClose', className: 'sp-cg-lb-btn', type: 'button' }, '关闭'),
        ),
      ),
    );
    const fileInput = h('input', { id: 'spFile', type: 'file', accept: '.json,application/json', hidden: true });
    const ttsMiniHost = h('div', { id: 'spTtsMiniHost', className: 'sp-tts-mini-host', hidden: true });
    const toastNode = h('div', { id: 'spToast', className: 'sp-toast', hidden: true });

    shadowRoot.appendChild(styleEl);
    shadowRoot.appendChild(fabNode);
    shadowRoot.appendChild(ttsFabNode);
    shadowRoot.appendChild(ttsMiniHost);
    shadowRoot.appendChild(backdropNode);
    shadowRoot.appendChild(cgLightboxMask);
    shadowRoot.appendChild(fileInput);
    shadowRoot.appendChild(toastNode);

    document.body.appendChild(hostEl);
    applyThemeVars();

    fabBtn = fabNode;
    ttsFabBtn = ttsFabNode;
    drawerBackdrop = backdropNode;
    makeFabDraggable(fabBtn);
    syncFabVisibility();

    fabBtn.addEventListener('click', () => {
      if (fabBtn._justDragged) return;
      toggleOpen();
    });
    ttsFabBtn.addEventListener('click', () => {
      if (ttsState.status === 'ready' && ttsState.segments.length) {
        toggleTtsPanel(true);
        toggleTtsPlayPause();
        return;
      }
      toggleTtsPanel();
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
        if (state.data?.tts) applyDesktopTtsSnapshot(state.data.tts);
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
      if (q('mEditOwSummary')) state.editingOutfit.summary = q('mEditOwSummary').value;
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

    shadowRoot.getElementById('spVoicePickerClose').addEventListener('click', () => {
      ttsState.pickerTarget = null;
      renderVoicePickerSheet();
    });
    shadowRoot.getElementById('spVoicePickerSearch').addEventListener('input', (e) => {
      ttsState.pickerSearch = e.target.value || '';
      renderVoicePickerList();
    });
    shadowRoot.getElementById('spVoicePickerMask').addEventListener('click', (e) => {
      if (e.target.id === 'spVoicePickerMask') {
        ttsState.pickerTarget = null;
        renderVoicePickerSheet();
        return;
      }
      const btn = e.target.closest('[data-vp-val]');
      if (!btn || !ttsState.pickerTarget) return;
      const val = btn.dataset.vpVal || '';
      const target = ttsState.pickerTarget;
      ttsState.pickerTarget = null;
      if (target.kind === 'narrator') {
        saveTtsConfig({ narratorVoice: val });
        showToast('已保存旁白音色');
      } else if (target.kind === 'defDlg') {
        saveTtsConfig({ defaultDialogueVoice: val });
        showToast('已保存默认台词音色');
      } else if (target.kind === 'userVoice') {
        saveTtsConfig({ userVoice: val });
        showToast('已保存主角默认音色');
      } else if (target.kind === 'newChar') {
        ttsState.newCharDraft = { ...(ttsState.newCharDraft || { name: '', aliases: '', scope: 'card' }), voiceId: val };
      } else if (target.kind === 'char' && target.charName) {
        const sc = target.charScope === 'global' ? 'global' : 'card';
        const bucket = sc === 'global' ? ttsState.globalCharacterVoices : ttsState.cardCharacterVoices;
        const aliases = bucket?.[target.charName]?.aliases || [];
        saveTtsConfig({}, {
          charVoiceOp: { action: 'upsert', scope: sc, name: target.charName, voiceId: val, aliases },
        });
        showToast(`已更新 ${target.charName} 音色`);
      }
      renderVoicePickerSheet();
      renderDrawer();
    });

    shadowRoot.getElementById('spGenderClose').addEventListener('click', () => {
      ttsState.genderDialogVoiceId = '';
      renderGenderDialog();
    });
    shadowRoot.getElementById('spGenderMask').addEventListener('click', (e) => {
      if (e.target.id === 'spGenderMask') {
        ttsState.genderDialogVoiceId = '';
        renderGenderDialog();
        return;
      }
      const btn = e.target.closest('[data-set-gender]');
      if (!btn || !ttsState.genderDialogVoiceId) return;
      const vid = ttsState.genderDialogVoiceId;
      const nextG = setVoiceGender(vid, btn.dataset.setGender);
      ttsState.genderDialogVoiceId = '';
      renderGenderDialog();
      refreshTtsVoiceListInPlace();
      showToast(`已标为：${formatVoiceGenderLabel(nextG)}`);
    });

    shadowRoot.getElementById('spTagClose').addEventListener('click', () => {
      ttsState.tagDialogVoiceId = '';
      renderTagDialog();
    });
    shadowRoot.getElementById('spTagMask').addEventListener('click', (e) => {
      if (e.target.id === 'spTagMask') {
        ttsState.tagDialogVoiceId = '';
        renderTagDialog();
        return;
      }
      const chip = e.target.closest('[data-toggle-preset-tag]');
      if (!chip) return;
      const tag = chip.dataset.togglePresetTag || '';
      const prev = ttsState.tagDraft?.presetTags || [];
      const next = prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag];
      ttsState.tagDraft = { ...(ttsState.tagDraft || { customText: '', note: '' }), presetTags: next };
      renderTagDialogPresets();
    });
    shadowRoot.getElementById('spTagClear').addEventListener('click', () => {
      ttsState.tagDraft = { presetTags: [], customText: '', note: '' };
      const customEl = shadowRoot.getElementById('spTagCustomInput');
      const noteEl = shadowRoot.getElementById('spTagNoteInput');
      if (customEl) customEl.value = '';
      if (noteEl) noteEl.value = '';
      renderTagDialogPresets();
    });
    shadowRoot.getElementById('spTagSave').addEventListener('click', () => {
      const vid = ttsState.tagDialogVoiceId;
      if (!vid) return;
      const customRaw = String(shadowRoot.getElementById('spTagCustomInput')?.value || '');
      const customTags = customRaw.split(/[\s,，、/]+/).map((s) => s.trim().slice(0, 20)).filter(Boolean);
      const mergedTags = Array.from(new Set([...(ttsState.tagDraft?.presetTags || []), ...customTags])).slice(0, 16);
      const note = String(shadowRoot.getElementById('spTagNoteInput')?.value || '').trim().slice(0, 120);
      ttsState.tagDialogVoiceId = '';
      renderTagDialog();
      const saved = setVoiceNote(vid, { tags: mergedTags, note });
      if (saved) {
        refreshTtsVoiceListInPlace();
        showToast(mergedTags.length || note ? '已保存音色标签' : '已清空音色标签');
      }
    });

    shadowRoot.querySelectorAll('.igs-settings-nav-item').forEach((b) => {
      b.addEventListener('click', () => { state.module = b.dataset.mod; ttsState.pickerTarget = null; ttsState.genderDialogVoiceId = ''; ttsState.tagDialogVoiceId = ''; renderVoicePickerSheet(); renderGenderDialog(); renderTagDialog(); setNavOpen(false); renderDrawer(); });
    });
    shadowRoot.querySelectorAll('#spSubNav .igs-page-tab').forEach((b) => {
      b.addEventListener('click', () => { state.cgTab = b.dataset.tab; renderDrawer(); });
    });
    shadowRoot.querySelectorAll('#spTtsSubNav .igs-page-tab').forEach((b) => {
      b.addEventListener('click', () => { state.ttsTab = b.dataset.ttsTab; ttsState.pickerTarget = null; ttsState.genderDialogVoiceId = ''; ttsState.tagDialogVoiceId = ''; renderVoicePickerSheet(); renderGenderDialog(); renderTagDialog(); renderDrawer(); });
    });

    const ttsMiniEl = shadowRoot.getElementById('spTtsMiniHost');
    ttsMiniEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (btn) {
        const act = btn.dataset.miniAct;
        if (act === 'startNow') { playTtsSegmentAt(Math.max(0, ttsState.currentIndex), ttsState.sessionId); return; }
        if (act === 'prev') { stepTtsSegment(-1); return; }
        if (act === 'next') { stepTtsSegment(1); return; }
        if (act === 'toggle') { toggleTtsPlayPause(); return; }
        if (act === 'close') { stopTtsPlayback(); return; }
        if (act === 'hide') { toggleTtsPanel(false); return; }
        if (act === 'toggleAutoPlay') {
          toggleAutoPlaySetting(!ttsState.config.autoPlay);
          return;
        }
        if (act === 'toggleSfx') {
          const nextOn = ttsState.config.sfxEnabled === false;
          saveTtsConfig({ sfxEnabled: nextOn });
          showToast(nextOn ? '已开启音效' : '已静音音效');
          return;
        }
        if (act === 'toggleBgm') {
          const nextOn = ttsState.config.bgmEnabled === false;
          saveTtsConfig({ bgmEnabled: nextOn });
          showToast(nextOn ? '已开启配乐' : '已关闭配乐');
          return;
        }
        if (act === 'skipBgm') {
          unlockMobileAudio();
          skipBgmTrackNow();
          return;
        }
        if (act === 'playLatest') {
          toggleTtsPanel(false);
          requestLatestFloorPlayback();
          return;
        }
        if (act === 'openSettings') {
          toggleTtsPanel(false);
          state.module = 'tts';
          toggleOpen(true);
          return;
        }
        if (act === 'list') {
          ttsState.playlistOpen = !ttsState.playlistOpen;
          ttsState.editingSegIdx = -1;
          renderTtsMiniPlayer();
          return;
        }
        if (act === 'speed') {
          const curIdx = TTS_SPEED_STEPS.findIndex((x) => Math.abs(x - ttsState.config.speed) < 0.01);
          const nextSpeed = TTS_SPEED_STEPS[(curIdx + 1) % TTS_SPEED_STEPS.length];
          saveTtsConfig({ speed: nextSpeed });
          showToast(`朗读语速：${nextSpeed}x`);
          return;
        }
        if (btn.dataset.miniJump !== undefined) {
          const idx = Number(btn.dataset.miniJump);
          if (Number.isInteger(idx) && ttsState.segments[idx]) {
            const sid = ++ttsState.sessionId;
            replayPrecedingCues(idx);
            playTtsSegmentAt(idx, sid);
          }
          return;
        }
        if (btn.dataset.miniEditSeg !== undefined) {
          const idx = Number(btn.dataset.miniEditSeg);
          ttsState.editingSegIdx = ttsState.editingSegIdx === idx ? -1 : idx;
          renderTtsMiniPlayer();
          return;
        }
      }
      if (e.target.closest('[data-mini-toggle-list]')) {
        ttsState.playlistOpen = !ttsState.playlistOpen;
        ttsState.editingSegIdx = -1;
        renderTtsMiniPlayer();
      }
    });
    ttsMiniEl.addEventListener('change', (e) => {
      const sel = e.target;
      if (!sel) return;
      if (sel.dataset.miniSegChar !== undefined) {
        const idx = Number(sel.dataset.miniSegChar);
        const seg = ttsState.segments[idx];
        const picked = sel.value;
        if (!seg || !picked) return;
        if (picked === '__narrator__') {
          seg.kind = 'narration';
          seg.speaker = '旁白';
          seg.isUser = false;
          seg.voiceOverride = '';
        } else {
          seg.kind = 'dialogue';
          seg.speaker = picked;
          seg.isUser = picked === ttsState.config.userCharacterName;
          seg.voiceOverride = '';
        }
        seg.voiceId = resolveVoiceForSegment(seg);
        ttsState.editingSegIdx = -1;
        const sid = ++ttsState.sessionId;
        playTtsSegmentAt(idx, sid);
        showToast(`已改由「${seg.speaker}」朗读`);
        return;
      }
      if (sel.dataset.miniSegVoice !== undefined) {
        const idx = Number(sel.dataset.miniSegVoice);
        const seg = ttsState.segments[idx];
        const vid = sel.value;
        if (!seg || !vid) return;
        seg.voiceOverride = vid;
        seg.voiceId = vid;
        ttsState.editingSegIdx = -1;
        const sid = ++ttsState.sessionId;
        playTtsSegmentAt(idx, sid);
        showToast(`已改用音色「${getVoiceDisplayName(vid)}」重播`);
      }
    });

    const spBody = shadowRoot.getElementById('spBody');
    spBody.addEventListener('input', (e) => {
      const el = e.target;
      if (el?.id === 'ttsPreviewText') {
        ttsState.previewText = el.value;
        return;
      }
      if (el?.id === 'ttsNewCharName') {
        ttsState.newCharDraft = { ...(ttsState.newCharDraft || { aliases: '', voiceId: '' }), name: el.value };
        return;
      }
      if (el?.id === 'ttsNewCharAliases') {
        ttsState.newCharDraft = { ...(ttsState.newCharDraft || { name: '', voiceId: '' }), aliases: el.value };
        return;
      }
      if (el?.id === 'ttsVoiceSearch') {
        ttsState.voiceSearch = el.value;
        const wrap = shadowRoot.getElementById('ttsVoiceListWrap');
        if (wrap) setNodeChildren(wrap, renderTtsVoiceCardsList());
        return;
      }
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
      if (state.module === 'tts' && (el.id === 'ttsSfxVol' || el.id === 'ttsAmbientVol' || el.id === 'ttsBgmVol')) {
        const pct = Math.max(0, Math.min(100, Math.round(Number(el.value) || 0)));
        const ratio = Number((pct / 100).toFixed(2));
        if (el.id === 'ttsSfxVol') ttsState.config.sfxVolume = ratio;
        else if (el.id === 'ttsAmbientVol') ttsState.config.ambientVolume = ratio;
        else if (el.id === 'ttsBgmVol') ttsState.config.bgmVolume = ratio;
        const noteEl = el.closest('.sp-track-item')?.querySelector('.igs-switch-note');
        if (noteEl) noteEl.textContent = `${pct}%`;
        retargetMixGains(0.08);
      }
    });
    spBody.addEventListener('toggle', (e) => {
      const det = e.target;
      if (det?.tagName === 'DETAILS' && det.dataset.fold) state.openFolds[det.dataset.fold] = det.open;
    }, true);

    // 统一保存规范（路线 B）：仅开关与下拉即时保存，所有键盘输入框显式点击「保存」落盘
    spBody.addEventListener('change', (e) => {
      const el = e.target;
      if (!el) return;
      if (state.module === 'tts') {
        if (el.id === 'ttsGenderFilterSel') {
          ttsState.voiceGenderFilter = el.value || 'all';
          const wrap = shadowRoot.getElementById('ttsVoiceListWrap');
          if (wrap) setNodeChildren(wrap, renderTtsVoiceCardsList());
          return;
        }
        if (el.id === 'ttsLangFilterSel') {
          ttsState.voiceLangFilter = el.value || 'all';
          const wrap = shadowRoot.getElementById('ttsVoiceListWrap');
          if (wrap) setNodeChildren(wrap, renderTtsVoiceCardsList());
          return;
        }
        if (el.id === 'ttsMarkupEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ markupEnabled: on, enabled: on });
          showToast(on ? '本存档已开启台词标记' : '本存档已关闭台词标记');
          return;
        }
        if (el.id === 'ttsSoundCueEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ soundCueEnabled: on });
          showToast(on ? '本存档已开启声音与配乐标记' : '本存档已关闭声音与配乐标记');
          return;
        }
        if (el.id === 'ttsSfxEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ sfxEnabled: on });
          renderDrawer();
          showToast(on ? '已开启瞬时音效' : '已静音瞬时音效');
          return;
        }
        if (el.id === 'ttsAmbientEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ ambientEnabled: on });
          renderDrawer();
          showToast(on ? '已开启环境底噪' : '已关闭环境底噪');
          return;
        }
        if (el.id === 'ttsBgmEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ bgmEnabled: on });
          renderDrawer();
          showToast(on ? '已开启背景音乐' : '已关闭背景音乐');
          return;
        }
        if (el.id === 'ttsSfxVol') {
          const ratio = Number((Math.max(0, Math.min(100, Number(el.value) || 0)) / 100).toFixed(2));
          saveTtsConfig({ sfxVolume: ratio });
          return;
        }
        if (el.id === 'ttsAmbientVol') {
          const ratio = Number((Math.max(0, Math.min(100, Number(el.value) || 0)) / 100).toFixed(2));
          saveTtsConfig({ ambientVolume: ratio });
          return;
        }
        if (el.id === 'ttsBgmVol') {
          const ratio = Number((Math.max(0, Math.min(100, Number(el.value) || 0)) / 100).toFixed(2));
          saveTtsConfig({ bgmVolume: ratio });
          return;
        }
        if (el.id === 'ttsVoiceFilterEnabled') {
          const on = Boolean(el.checked);
          saveTtsConfig({ voiceFilterEnabled: on });
          showToast(on ? '已开启人声质感' : '已关闭人声质感');
          return;
        }
        if (el.id === 'ttsHideSoundTags') {
          const hide = Boolean(el.checked);
          saveTtsConfig({ hideSoundTags: hide });
          showToast(hide ? '已隐藏正文声音标记' : '已显示正文声音标记');
          return;
        }
        if (el.id === 'ttsShowFloorButton') {
          const on = Boolean(el.checked);
          if (!on) {
            ttsState.panelOpen = false;
            if (ttsState.status !== 'idle') stopTtsPlayback({ keepVisible: false });
          }
          saveTtsConfig({ showFloorButton: on });
          showToast(on ? '已显示朗读按钮' : '已隐藏朗读按钮');
          return;
        }
        if (el.id === 'ttsAutoPlay') {
          toggleAutoPlaySetting(Boolean(el.checked));
          return;
        }
        if (el.id === 'ttsDefaultNewMarkup') {
          const on = Boolean(el.checked);
          saveTtsConfig({ defaultNewSaveMarkupEnabled: on, defaultNewSaveEnabled: on });
          showToast(on ? '新开存档将默认开启台词标记' : '新开存档将默认关闭台词标记');
          return;
        }
        if (el.id === 'ttsReadMode') {
          const mode = el.value === 'full' ? 'full' : 'dialogue';
          saveTtsConfig({ readMode: mode });
          renderDrawer();
          showToast(mode === 'full' ? '已切至完整朗读' : '已切至台词朗读');
          return;
        }
        if (el.id === 'ttsBufferMode') {
          const bm = ['stream', 'buffer', 'full'].includes(el.value) ? el.value : 'buffer';
          saveTtsConfig({ bufferMode: bm });
          renderDrawer();
          return;
        }
        if (el.id === 'ttsBufferCount') {
          const cnt = Math.max(2, Math.min(5, Number(el.value) || 3));
          saveTtsConfig({ bufferCount: cnt });
          showToast(`缓冲句数已设为 ${cnt} 句`);
          return;
        }
        if (el.id === 'ttsMaxChars') {
          const n = Math.max(30, Math.min(200, Math.round(Number(el.value) || 75)));
          saveTtsConfig({ maxSegmentChars: n });
          showToast('已保存断句字数');
          return;
        }
        if (el.id === 'ttsHideTags') {
          const hide = Boolean(el.checked);
          saveTtsConfig({ hideSpeakerTags: hide });
          showToast(hide ? '已隐藏正文台词标记' : '已显示原文台词标记');
          return;
        }
        if (el.id === 'ttsScope') { saveTtsConfig({ scope: el.value }); showToast(el.value === 'dialogue' ? '已设为仅读台词' : '已设为旁白 + 台词'); return; }
        if (el.id === 'ttsSpeed') { saveTtsConfig({ speed: Number(el.value) || 1.0 }); showToast(`语速已设为 ${el.value}x`); return; }
        if (el.id === 'ttsReadUser') { saveTtsConfig({ readUserDialogue: Boolean(el.checked) }); showToast('已保存'); return; }
        if (el.id === 'ttsNarratorVoice') { saveTtsConfig({ narratorVoice: el.value }); showToast('已保存旁白音色'); return; }
        if (el.id === 'ttsDefDlgVoice') { saveTtsConfig({ defaultDialogueVoice: el.value }); showToast('已保存默认台词音色'); return; }
        if (el.id === 'ttsUserVoice') { saveTtsConfig({ userVoice: el.value }); showToast('已保存主角音色'); return; }
        if (el.id === 'ttsApiFormat') { saveTtsConfig({ apiFormat: el.value }); showToast('已切换接口格式'); return; }
        if (el.id === 'ttsRespFmt') { saveTtsConfig({ responseFormat: el.value }); showToast('已切换音频格式'); return; }
        if (el.dataset.ttsCharVoice) {
          const cname = el.dataset.ttsCharVoice;
          const nextMap = { ...(ttsState.config.characterVoices || {}) };
          nextMap[cname] = { ...(nextMap[cname] || { aliases: [] }), voiceId: el.value };
          saveTtsConfig({ characterVoices: nextMap });
          showToast(`已更新「${cname}」音色`);
          return;
        }
        return;
      }
      if (!state.data) return;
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

    shadowRoot.getElementById('spCgLightboxMask').addEventListener('click', (e) => {
      if (e.target.id === 'spCgLightboxMask' || e.target.id === 'spCgLightboxClose') {
        closeDrawerCgLightbox();
        return;
      }
      if (e.target.id === 'spCgLightboxSave' && state.lightboxCgId) {
        downloadDrawerOriginalCg(state.lightboxCgId, e.target, {
          updateLightboxImg: true,
          loadedLabel: '已存原图',
        });
      }
    });

    spBody.addEventListener('click', async (e) => {
      const thumbImg = e.target.closest('img[data-g-thumb]');
      if (thumbImg) {
        openDrawerCgLightbox(thumbImg.getAttribute('data-g-thumb'));
        return;
      }
      const t = e.target.closest('button');
      if (!t) return;
      const saveName = state.data?.activeSave || '';
      try {
        if (t.dataset.openTts) {
          state.module = 'tts';
          renderDrawer();
          return;
        }
        if (state.module === 'tts') {
          if (t.dataset.ttsJump) { state.ttsTab = t.dataset.ttsJump; renderDrawer(); return; }
          if (t.id === 'ttsPlayLatest') {
            toggleOpen(false);
            requestLatestFloorPlayback();
            return;
          }
          if (t.id === 'ttsStopNow') { stopTtsPlayback(); renderDrawer(); return; }
          if (t.dataset.audioPack) {
            const pack = t.dataset.audioPack;
            saveTtsConfig({ bgmPack: pack });
            renderDrawer();
            if (ttsState.config.bgmEnabled && activeBgmSession) {
              applyBgmCue(audioState.currentBgmMood || 'daily', { skip: true });
            }
            return;
          }
          if (t.dataset.audioAfter) {
            saveTtsConfig({ bgmAfterTurn: t.dataset.audioAfter === 'keep' ? 'keep' : 'fade' });
            renderDrawer();
            return;
          }
          if (t.id === 'ttsTestSfxBtn') {
            unlockMobileAudio();
            playSfxByName('敲门').then((res) => {
              showToast(res?.source === 'local' ? '试听本地音效：敲门' : (res?.played ? '试听合成音效：敲门' : '瞬时音效已静音'));
            });
            return;
          }
          if (t.id === 'ttsRefreshAudioBtn') {
            if (!state.bridgeWin) {
              showToast('请先打开一次故事月台侧栏');
              return;
            }
            refreshAudioCatalog({ silent: false });
            return;
          }
          if (t.id === 'ttsSavePlayNums') {
            const val = parseFiniteNum(q('ttsMaxChars'), '自动断句字数', 30, 200);
            saveTtsConfig({ maxSegmentChars: val });
            showToast('已保存断句字数');
            return;
          }
          if (t.id === 'ttsSaveUserName') {
            saveTtsConfig({ userCharacterName: q('ttsUserCharName')?.value.trim() || '' });
            showToast('已保存主角姓名');
            return;
          }
          if (t.dataset.ttsRoleFilter) {
            ttsState.roleScopeFilter = t.dataset.ttsRoleFilter;
            renderDrawer();
            return;
          }
          if (t.dataset.ttsNewScope) {
            ttsState.newCharDraft = { ...(ttsState.newCharDraft || { name: '', aliases: '', voiceId: '' }), scope: t.dataset.ttsNewScope };
            renderDrawer();
            return;
          }
          if (t.id === 'ttsToggleAddChar') {
            ttsState.creatingVoiceChar = !ttsState.creatingVoiceChar;
            renderDrawer();
            return;
          }
          if (t.dataset.openVp) {
            const kind = t.dataset.openVp;
            const cfgNow = ttsState.config;
            if (kind === 'narrator') {
              ttsState.pickerTarget = { kind, title: '选择旁白音色', emptyLabel: '不指定旁白音色', currentVal: cfgNow.narratorVoice || '' };
            } else if (kind === 'defDlg') {
              ttsState.pickerTarget = { kind, title: '选择默认台词音色', emptyLabel: '跟随旁白音色', currentVal: cfgNow.defaultDialogueVoice || '' };
            } else if (kind === 'userVoice') {
              ttsState.pickerTarget = { kind, title: '选择主角默认音色', emptyLabel: '跟随默认台词', currentVal: cfgNow.userVoice || '' };
            } else if (kind === 'newChar') {
              ttsState.pickerTarget = { kind, title: '选择角色音色', emptyLabel: '跟随默认台词', currentVal: ttsState.newCharDraft?.voiceId || '' };
            } else if (kind === 'char') {
              const cn = t.dataset.vpChar || '';
              const sc = t.dataset.vpScope === 'global' ? 'global' : 'card';
              const bucket = sc === 'global' ? ttsState.globalCharacterVoices : ttsState.cardCharacterVoices;
              const curVid = bucket?.[cn]?.voiceId || cfgNow.characterVoices?.[cn]?.voiceId || '';
              ttsState.pickerTarget = { kind, charName: cn, charScope: sc, title: `选择 ${cn} 音色`, emptyLabel: '跟随默认台词', currentVal: curVid };
            }
            renderVoicePickerSheet();
            return;
          }
          if (t.id === 'ttsAddCharSubmit') {
            const cname = q('ttsNewCharName')?.value.trim() || ttsState.newCharDraft?.name?.trim() || '';
            if (!cname) { showToast('请填写角色名'); return; }
            const aliases = (q('ttsNewCharAliases')?.value || ttsState.newCharDraft?.aliases || '').split(/[,，、\s]+/).map((x) => x.trim()).filter(Boolean);
            const voiceId = ttsState.newCharDraft?.voiceId || '';
            const scope = ttsState.newCharDraft?.scope === 'global' ? 'global' : 'card';
            ttsState.creatingVoiceChar = false;
            ttsState.newCharDraft = { name: '', aliases: '', scope: 'card', voiceId: '' };
            saveTtsConfig({}, { charVoiceOp: { action: 'upsert', scope, name: cname, voiceId, aliases } });
            renderDrawer();
            showToast(`已绑定角色 ${cname}`);
            return;
          }
          if (t.id === 'ttsImportDnaChars') {
            const dna = state.data?.assets?.characterDna || {};
            const dnaAliases = state.data?.assets?.characterAliases || {};
            const dnaScopes = state.data?.assets?.characterScopes || {};
            const dnaUser = String(state.data?.assets?.userCharacter || '').trim();
            const items = [];
            for (const name of Object.keys(dna)) {
              const sc = dnaScopes[name] === 'global' ? 'global' : 'card';
              const exists = sc === 'global'
                ? Boolean(ttsState.globalCharacterVoices?.[name])
                : Boolean(ttsState.cardCharacterVoices?.[name]);
              if (!exists) {
                items.push({ name, scope: sc, voiceId: '', aliases: Array.isArray(dnaAliases[name]) ? dnaAliases[name] : [] });
              }
            }
            const patch = {};
            if (dnaUser && !ttsState.config.userCharacterName) patch.userCharacterName = dnaUser;
            saveTtsConfig(patch, items.length ? { charVoiceOp: { action: 'bulkImport', items } } : {});
            renderDrawer();
            showToast(items.length ? `已导入 ${items.length} 位角色` : '角色库中的角色已全部导入');
            return;
          }
          if (t.dataset.ttsMoveChar) {
            const cname = t.dataset.ttsMoveChar;
            const fromScope = t.dataset.ttsMoveScope === 'global' ? 'global' : 'card';
            const toScope = fromScope === 'card' ? 'global' : 'card';
            saveTtsConfig({}, { charVoiceOp: { action: 'move', name: cname, fromScope, toScope } });
            showToast(`已移至${toScope === 'card' ? '本卡' : '全局'}`);
            return;
          }
          if (t.dataset.ttsDelChar) {
            const cname = t.dataset.ttsDelChar;
            const scope = t.dataset.ttsDelScope === 'global' ? 'global' : 'card';
            saveTtsConfig({}, { charVoiceOp: { action: 'delete', scope, name: cname } });
            showToast(`已移除 ${cname}`);
            return;
          }
          if (t.id === 'ttsRefreshVoices') {
            try {
              const list = await fetchTtsVoices();
              showToast(`已拉取 ${list.length} 个在线音色`);
            } catch (err) { showToast(err?.message || '拉取声音库失败'); }
            return;
          }
          if (t.id === 'ttsTogglePreviewInput') {
            ttsState.showPreviewInput = !ttsState.showPreviewInput;
            renderDrawer();
            return;
          }
          if (t.dataset.ttsEditTags) {
            openTagDialogForVoice(t.dataset.ttsEditTags);
            return;
          }
          if (t.dataset.ttsTagFilter !== undefined) {
            ttsState.voiceTagFilter = t.dataset.ttsTagFilter || '';
            refreshTtsVoiceListInPlace();
            return;
          }
          if (t.dataset.ttsCycleGender) {
            ttsState.genderDialogVoiceId = t.dataset.ttsCycleGender;
            renderGenderDialog();
            return;
          }
          if (t.dataset.ttsTier) {
            ttsState.voiceTierFilter = t.dataset.ttsTier;
            renderDrawer();
            return;
          }
          if (t.dataset.ttsLang) {
            ttsState.voiceLangFilter = t.dataset.ttsLang;
            renderDrawer();
            return;
          }
          if (t.dataset.ttsPreview) {
            await previewSingleVoice(t.dataset.ttsPreview);
            return;
          }
          if (t.dataset.ttsSetNarrator) {
            saveTtsConfig({ narratorVoice: t.dataset.ttsSetNarrator });
            renderDrawer();
            showToast(`已将「${getVoiceDisplayName(t.dataset.ttsSetNarrator)}」设为旁白`);
            return;
          }
          if (t.dataset.ttsSetDefDlg) {
            saveTtsConfig({ defaultDialogueVoice: t.dataset.ttsSetDefDlg });
            renderDrawer();
            showToast(`已将「${getVoiceDisplayName(t.dataset.ttsSetDefDlg)}」设为默认台词`);
            return;
          }
          if (t.id === 'ttsSaveConnect') {
            const baseUrl = q('ttsBaseUrl')?.value.trim() || '';
            const apiKey = q('ttsApiKey')?.value.trim() || '';
            const panelUrl = q('ttsPanelUrl')?.value.trim() || '';
            saveTtsConfig({ baseUrl, apiKey, panelUrl });
            renderDrawer();
            showToast('已保存连接设置');
            return;
          }
          if (t.id === 'ttsProbeBtn') {
            const baseUrl = q('ttsBaseUrl')?.value.trim() || '';
            const apiKey = q('ttsApiKey')?.value.trim() || '';
            const panelUrl = q('ttsPanelUrl')?.value.trim() || '';
            if (!baseUrl) { showToast('请先填写语音服务地址'); return; }
            saveTtsConfig({ baseUrl, apiKey, panelUrl });
            ttsState.probeResult = { loading: true, ok: false, text: '' };
            renderDrawer();
            try {
              const list = await fetchTtsVoices({ silent: true });
              const privCnt = list.filter((v) => v.isPrivate).length;
              ttsState.probeResult = {
                loading: false,
                ok: true,
                text: `连接成功：获取到 ${list.length} 个音色${privCnt ? `（含 ${privCnt} 个私有音色）` : ''}${apiKey ? '' : '；如需朗读请填写 API Key'}`,
              };
            } catch (err) {
              ttsState.probeResult = { loading: false, ok: false, text: `连接失败：${err?.message || String(err)}` };
            }
            renderDrawer();
            return;
          }
          if (t.id === 'ttsSaveLexicon') {
            saveTtsConfig({ lexicon: q('ttsLexicon')?.value || '' });
            showToast('已保存读音替换表');
            return;
          }
          if (t.id === 'ttsClearCache') {
            await clearTtsAudioCache();
            renderDrawer();
            showToast('已清空本地音频缓存');
            return;
          }
          return;
        }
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
          pingBridge({ broadcast: true });
          state.data = await sendBridgeAction('getState', {});
          state.lastSyncSig = serializeStateSig(state.data);
          if (state.data?.tts) applyDesktopTtsSnapshot(state.data.tts);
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
            summary: o.summary || '',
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
            summary: movedItem.summary || '',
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
              summary: q('mEditOwSummary')?.value.trim() || '',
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
            summary: q('mEditOwSummary')?.value.trim() || '',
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
            outfit: {
              name,
              summary: q('mOwSummary')?.value.trim() || '',
              description: q('mOwDesc')?.value.trim() || '',
              descriptionHalfBody: q('mOwHalf')?.value.trim() || '',
            },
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
        if (t.dataset.gOrig) {
          await downloadDrawerOriginalCg(t.dataset.gOrig, t, { loadedLabel: '已存' });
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
          const delId = t.dataset.gDel;
          state.data = await sendBridgeAction('deleteCg', { saveName, cgId: delId });
          state.imgCache.delete(delId);
          state.originalCache.delete(delId);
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
      if (ttsState.panelOpen) toggleTtsPanel(false);
      if (d.action === 'open') toggleOpen(true);
      else if (d.action === 'close') toggleOpen(false);
      else toggleOpen();
      return;
    }
    if (d.type === 'agy-qr-dock-action' && d.id === 'story-platform-tts') {
      const now = Date.now();
      if (now - lastTtsDockActionTs < 140) return;
      lastTtsDockActionTs = now;
      if (ttsState.status === 'ready' && ttsState.segments.length && d.action !== 'close') {
        toggleTtsPanel(true);
        toggleTtsPlayPause();
        return;
      }
      if (d.action === 'open') toggleTtsPanel(true);
      else if (d.action === 'close') toggleTtsPanel(false);
      else toggleTtsPanel();
      return;
    }
    if (d.type === 'story-platform-download-image' && d.dataUrl) {
      const ok = triggerTopImageDownload(d.dataUrl, d.fileName || 'story-cg.png');
      if (d.reqId && event.source) {
        try {
          event.source.postMessage({ type: 'story-platform-download-image-ack', reqId: d.reqId, ok }, '*');
        } catch { /* ignore */ }
      }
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
      if (!shouldAcceptBridgeSource(event.source, d)) return;
      const switched = bindBridgeSource(event.source, d);
      if (switched || !state.data) {
        sendHostReadyOnce(state.bridgeWin);
      }
      syncFabVisibility();
      registerWithQrDock();
      return;
    }
    if (d.type === 'story-platform-bridge-ack') {
      if (!shouldAcceptBridgeSource(event.source, d)) return;
      bindBridgeSource(event.source, d);
      syncFabVisibility();
      registerWithQrDock();
      return;
    }
    if (d.type === 'story-platform-sync') {
      if (!shouldAcceptBridgeSource(event.source, d)) return;
      bindBridgeSource(event.source, d);
      const hadData = Boolean(state.data);
      const nextSig = serializeStateSig(d.state);
      state.data = d.state;
      if (d.state?.tts) applyDesktopTtsSnapshot(d.state.tts);
      syncFabVisibility();
      registerWithQrDock();
      if (ttsState.config.autoPlay && state.bridgeWin && !bridgeAutoBaselineReady) {
        pollBridgeLatestTurnForAutoPlay();
      }
      const editingNow = isDrawerEditingNow();
      if (state.open && (!hadData || (nextSig !== state.lastSyncSig && !editingNow))) {
        state.lastSyncSig = nextSig;
        renderDrawer();
      } else {
        state.lastSyncSig = nextSig;
      }
      return;
    }
    if (d.type === 'sp-tts-sub-hello') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) ttsSubframeWin = event.source;
      ttsState.subframeFloorCount = Number(d.floorCount || 0);
      if (typeof d.href === 'string' && d.href) ttsSubframeHref = d.href;
      if (typeof d.cid === 'string' && d.cid) ttsSubframeCid = d.cid;
      const dc = Number(d.dockClearance || 0);
      if (dc >= 90 && dc <= 360) ttsState.dockClearance = dc;
      broadcastTtsStateToSubframes();
      if (ttsState.panelOpen) renderTtsMiniPlayer();
      if (state.open && state.module === 'tts' && state.ttsTab === 'play') renderDrawer();
      return;
    }
    if (d.type === 'sp-tts-play-floor') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) ttsSubframeWin = event.source;
      startParagraphsTtsPlayback(String(d.floorKey || ''), Array.isArray(d.paragraphs) ? d.paragraphs : []);
      return;
    }
    if (d.type === 'sp-tts-auto-play-floor') {
      if (event.source && event.source !== window && event.source !== PAGE_WIN) ttsSubframeWin = event.source;
      startParagraphsTtsPlayback(
        String(d.floorKey || ''),
        Array.isArray(d.paragraphs) ? d.paragraphs : [],
        null,
        { isAuto: true, digest: String(d.digest || '') },
      );
      return;
    }
    if (d.type === 'sp-tts-user-send') {
      lastUserSendTs = Date.now();
      return;
    }
    if (d.type === 'sp-tts-stop') {
      stopTtsPlayback();
      return;
    }
    if (d.type === 'sp-tts-latest-empty') {
      showToast('当前页未找到可朗读的 AI 回复');
      return;
    }
    if (d.type === 'story-platform-action-result' && d.requestId) {
      if (event.source && event.source === state.bridgeWin) {
        state.bridgeLastSeenAt = Date.now();
      }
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
  ensureTtsPageStyle();
  syncTtsFloorButtons();
  renderTtsMiniPlayer();
  // 开启自动朗读时，借用户日常点击或发送消息手势提前静默解锁音频通道，减少浏览器自动播放拦截
  const tryUnlockAutoAudioOnGesture = () => {
    if (ttsState.config.autoPlay && !ttsAudioUnlocked) {
      unlockMobileAudio();
    }
  };
  window.addEventListener('pointerdown', tryUnlockAutoAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      lastUserSendTs = Date.now();
      tryUnlockAutoAudioOnGesture();
    }
  }, { capture: true, passive: true });

  try {
    const ttsObserver = new MutationObserver(() => {
      if (ttsState.config.showFloorButton !== false || ttsState.config.autoPlay || ttsState.config.hideSpeakerTags !== false) {
        scheduleTtsFloorScan(260);
      }
    });
    if (document.body) {
      ttsObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  } catch { /* ignore */ }
  [500, 1400, 3000, 6000].forEach((ms) => setTimeout(() => {
    ensureHostMounted();
    syncFabVisibility();
    requestCreamTheme();
    broadcastInlineViewport();
    registerWithQrDock();
    queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
    if (ttsState.config.showFloorButton !== false || ttsState.config.autoPlay || ttsState.config.hideSpeakerTags !== false) {
      syncTtsFloorButtons();
    }
  }, ms));
  setInterval(() => {
    ensureHostMounted();
    syncFabVisibility();
    registerWithQrDock();
    if (!state.qrDockActive) queryQrDockStatus();
    if (!state.bridgeWin) pingBridge();
    if (ttsState.config.showFloorButton !== false || ttsState.config.autoPlay || ttsState.config.hideSpeakerTags !== false) {
      syncTtsFloorButtons();
    }
  }, 6000);
  setInterval(() => {
    if (ttsState.config.autoPlay && state.bridgeWin && !document.hidden) {
      pollBridgeLatestTurnForAutoPlay();
    }
  }, 2200);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('打开故事月台', () => toggleOpen(true));
    GM_registerMenuCommand('朗读本页最新回复', () => {
      requestLatestFloorPlayback();
    });
  }
})();
