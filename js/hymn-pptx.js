/**
 * CLC YA 詩歌 PPTX 匯出（瀏覽器端，PptxGenJS）
 * - 只讀取目前歌詞資料 { title, sections:[{label, lines}] }，不使用、不修改 A4/A3/A2 紙張分頁演算法。
 * - 版面：16:9（13.333 × 7.5 in）、深色背景、白色粗體置中文字；文字是真正可編輯的文字方塊，不是圖片。
 * - 分頁：依「估算的折行數 × 行高」決定每頁行數與字級（預設每頁 2–4 行），長句自動折行，
 *   放不下時先減少每頁行數、再縮小字級；極端過長的單行才會被拆到下一張，不會裁切或漏字。
 * - 字型：Microsoft JhengHei（Windows 內建的繁中 + 英文字型；Mac 會自動替換為系統繁中字型）。
 */
(function (root) {
  'use strict';

  const SLIDE_W = 13.333, SLIDE_H = 7.5;           // LAYOUT_WIDE（PowerPoint 預設 16:9）
  const FONT = 'Microsoft JhengHei';
  const BG = '0A0C10', FG = 'FFFFFF', LABEL_COLOR = '7FD6DF';
  const MAX_PT = 48, PREF_MIN_PT = 34, MIN_PT = 28, ABS_MIN_PT = 20, TITLE_MAX_PT = 66;
  const MAX_LINES = 4;                              // 每頁預設最多 4 行（2–4 行為目標）
  const LINE_PITCH = 1.45;                          // 行距估算（偏保守，寧可多折頁也不超框）
  const PARA_GAP_PT = 8;                            // 段落（歌詞行）間距
  const WIDTH_SAFETY = 0.94;                        // 折行寬度安全係數
  const MARGIN_X = 0.7, MARGIN_Y = 0.55;

  function region(withLabel) {
    const top = withLabel ? 1.0 : MARGIN_Y;
    return { x: MARGIN_X, y: top, w: SLIDE_W - 2 * MARGIN_X, h: SLIDE_H - top - MARGIN_Y };
  }

  // ---- 文字寬度估算（單位：em；偏大估計 → 較保守）----
  const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;
  function charEm(ch) {
    if (CJK.test(ch)) return 1.0;
    if (ch === ' ') return 0.34;
    if (/[mwMW@%]/.test(ch)) return 0.95;
    if (/[A-Z]/.test(ch)) return 0.74;
    if (/[a-z0-9]/.test(ch)) return /[ijlft]/.test(ch) ? 0.4 : 0.62;
    if (/[.,;:'!|`]/.test(ch)) return 0.34;
    if (/[‘’“”]/.test(ch)) return 0.5;
    return 0.6;
  }
  const textEm = s => [...s].reduce((a, c) => a + charEm(c), 0);

  /** 模擬自動折行：CJK 逐字可斷；英文以單字為單位，過長單字逐字元斷開。 */
  function wrapLine(text, fontPt, widthPt) {
    const maxEm = widthPt / fontPt;
    const tokens = [];
    let word = '';
    const flush = () => { if (word) { tokens.push(word); word = ''; } };
    for (const ch of String(text)) {
      if (CJK.test(ch)) { flush(); tokens.push(ch); }
      else if (ch === ' ') { flush(); tokens.push(' '); }
      else word += ch;
    }
    flush();
    const lines = [];
    let cur = '', curEm = 0;
    const push = () => { lines.push(cur.replace(/\s+$/, '')); cur = ''; curEm = 0; };
    for (const tk of tokens) {
      const w = textEm(tk);
      if (tk === ' ') { if (cur) { cur += ' '; curEm += w; } continue; }
      if (w > maxEm) {                       // 單字本身比整行還長：逐字元斷開
        if (cur) push();
        for (const ch of tk) {
          const cw = charEm(ch);
          if (curEm + cw > maxEm && cur) push();
          cur += ch; curEm += cw;
        }
        continue;
      }
      if (curEm + w > maxEm && cur) push();
      cur += tk; curEm += w;
    }
    if (cur || !lines.length) push();
    return lines;
  }

  /** 這組歌詞行在 fontPt 下需要的高度（pt）與折行結果。 */
  function measure(lines, fontPt, box) {
    const widthPt = box.w * 72 * WIDTH_SAFETY;
    let visual = 0;
    for (const l of lines) visual += wrapLine(l, fontPt, widthPt).length;
    const heightPt = visual * fontPt * LINE_PITCH + Math.max(0, lines.length - 1) * PARA_GAP_PT;
    return { visual, heightPt, fits: heightPt <= box.h * 72 };
  }

  function bestFont(lines, box, maxPt, minPt) {
    for (let pt = maxPt; pt >= minPt; pt -= 2) if (measure(lines, pt, box).fits) return pt;
    return null;
  }

  /** n 行平均分成每頁至多 max 行（5 → 3+2，避免 4+1 的孤行）。 */
  function balancedSizes(n, max) {
    const k = Math.ceil(n / max), base = Math.floor(n / k), extra = n % k;
    return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
  }

  /** 把一段歌詞行排成多張投影片：[{ lines, fs }] */
  function layoutLines(lines, box) {
    const out = [];
    const place = chunk => {
      const fs = bestFont(chunk, box, MAX_PT, MIN_PT);
      if (fs && (fs >= PREF_MIN_PT || chunk.length === 1)) { out.push({ lines: chunk, fs }); return; }
      if (chunk.length > 1) {                        // 太擠：減少每頁行數，比縮小字級好讀
        const h = Math.ceil(chunk.length / 2);
        place(chunk.slice(0, h)); place(chunk.slice(h));
        return;
      }
      const fs2 = bestFont(chunk, box, MIN_PT, ABS_MIN_PT);
      if (fs2) { out.push({ lines: chunk, fs: fs2 }); return; }
      // 極端過長的單行：依折行位置拆成幾張，仍保留全部文字。
      const pieces = wrapLine(chunk[0], ABS_MIN_PT, box.w * 72 * WIDTH_SAFETY);
      let group = [];
      for (const piece of pieces) {
        if (group.length && !measure([...group, piece], ABS_MIN_PT, box).fits) { out.push({ lines: group, fs: ABS_MIN_PT }); group = []; }
        group.push(piece);
      }
      if (group.length) out.push({ lines: group, fs: ABS_MIN_PT });
    };
    let at = 0;
    for (const size of balancedSizes(lines.length, MAX_LINES)) { place(lines.slice(at, at + size)); at += size; }
    return out;
  }

  const cleanTitle = t => String(t || '').trim().replace(/^[【《〈<\[]\s*/, '').replace(/\s*[】》〉>\]]$/, '').trim();
  const cleanText = t => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim();

  /**
   * 規劃投影片（純函式，不碰 PptxGenJS，方便測試）。
   * opts: { showTitle = true, showLabels = false }
   */
  function plan(song, opts = {}) {
    const showTitle = opts.showTitle !== false;
    const showLabels = opts.showLabels === true;
    const title = cleanTitle(song?.title);
    const slides = [];
    if (showTitle && title) {
      const box = region(false);
      const fs = bestFont([title], box, TITLE_MAX_PT, ABS_MIN_PT) || ABS_MIN_PT;
      slides.push({ kind: 'title', lines: [title], fs, box });
    }
    const box = region(showLabels);
    const body = [];
    for (const sec of song?.sections || []) {
      const lines = (sec.lines || []).map(cleanText).filter(Boolean);
      if (!lines.length) continue;
      for (const s of layoutLines(lines, box)) body.push({ kind: 'lyrics', label: showLabels ? cleanText(sec.label) : '', lines: s.lines, fs: s.fs, box });
    }
    // 整首歌字級一致：取各頁可用字級的最小值（但不低於 32pt；真的放不下的那幾頁才單獨縮小）。
    if (body.length) {
      const base = Math.max(32, Math.min(...body.map(s => s.fs)));
      body.forEach(s => { s.fs = Math.min(s.fs, base); });
    }
    return { title, slides: slides.concat(body) };
  }

  const fileNameOf = title => (String(title || 'lyrics').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim() || 'lyrics') + '.pptx';

  /** 產生 PptxGenJS 簡報物件（尚未寫出）。 */
  function build(song, opts, PptxGenJS) {
    const p = plan(song, opts);
    if (!p.slides.length) throw new Error('目前沒有可輸出的歌詞。');
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.title = p.title || 'lyrics';
    pptx.author = 'CLC YA';
    pptx.subject = '詩歌歌詞投影片';
    pptx.defineSlideMaster({ title: 'CLC_WORSHIP_DARK', background: { color: BG } });
    for (const s of p.slides) {
      const slide = pptx.addSlide({ masterName: 'CLC_WORSHIP_DARK' });
      if (s.label) {
        slide.addText(s.label, {
          x: MARGIN_X, y: 0.35, w: SLIDE_W - 2 * MARGIN_X, h: 0.5, margin: 0, isTextBox: true,
          fontFace: FONT, fontSize: 18, color: LABEL_COLOR, align: 'center', valign: 'middle', lang: 'zh-TW'
        });
      }
      const runs = s.lines.map((text, i) => ({ text, options: i < s.lines.length - 1 ? { breakLine: true } : {} }));
      slide.addText(runs, {
        x: s.box.x, y: s.box.y, w: s.box.w, h: s.box.h, margin: 0, isTextBox: true,
        fontFace: FONT, fontSize: s.fs, bold: true, color: FG, align: 'center', valign: 'middle',
        paraSpaceAfter: PARA_GAP_PT, fit: 'none', wrap: true, lang: 'zh-TW'
      });
    }
    return { pptx, plan: p };
  }

  /** 瀏覽器端：產生並下載 .pptx。 */
  async function download(song, opts) {
    const Lib = root.PptxGenJS;
    if (typeof Lib !== 'function') throw new Error('PPTX 套件尚未載入（需要連線至 jsDelivr CDN），請重新整理後再試。');
    const { pptx, plan: p } = build(song, opts, Lib);
    await pptx.writeFile({ fileName: fileNameOf(p.title) });
    return { slides: p.slides.length, fileName: fileNameOf(p.title) };
  }

  const api = { plan, build, download, wrapLine, measure, layoutLines, balancedSizes, fileNameOf, constants: { SLIDE_W, SLIDE_H, FONT, MAX_PT, MIN_PT, MAX_LINES } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HymnPptx = api;
})(typeof window !== 'undefined' ? window : globalThis);
