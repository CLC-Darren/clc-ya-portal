/* CLC YA 歌詞後台｜多首 Word 匯入（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
// ------------------------------------------------------------------ 多個 Word 匯入：待匯入項目可略過或安全覆蓋同名同備註版本。
const sameVersion = (a, b) => H.normKey(a.title) === H.normKey(b.title) &&
  H.normKey(a.note || '') === H.normKey(b.note || '');

function bulkCheck(item) {
  if (item.done) return { error: '', mode: 'done' };
  if (item.error) return { error: item.error, mode: 'error' };
  const analyzed = H.analyze(item.title, item.lyrics, { aliases: [] });
  if (analyzed.errors.length) return { error: analyzed.errors[0], mode: 'error' };

  // 同批多個 Word 若歌名＋備註都一樣，先移除或重新命名，不能不明確地互相覆蓋。
  const queued = S.bulk.filter(x => x.id !== item.id && !x.done && !x.error && sameVersion(x, item));
  if (queued.length) return { error: '本次上傳清單內有相同「歌名＋備註」的另一份 Word；請按「✕ 不匯入」移除其一，或修改版本備註。', mode: 'error' };

  const exact = S.rows.filter(r => sameVersion(r, item));
  if (exact.length > 1) return { error: '資料庫中已有多筆相同歌名與備註，無法安全判定覆蓋對象；請先到歌曲清單整理。', mode: 'error' };
  if (exact.length === 1) {
    const target = exact[0];
    const prior=S.fs.get(target.id);
    if(prior?.origin==='custom' && typeof prior.lyrics==='string' && !prior.lyrics.trim())return {error:'',mode:'fill',target};
    if (item.mode === 'overwrite') {
      if (item.overwriteId && item.overwriteId !== target.id) return { error: '原本指定的覆蓋對象已改變，請取消覆蓋後重新選擇。', mode: 'error' };
      return { error: '', mode: 'overwrite', target };
    }
    return {
      error: '已有完全相同的歌名＋版本備註。可選「✕ 不匯入」或「覆蓋現有版（需雙重確認）」。',
      mode: 'duplicate', target
    };
  }
  if (item.mode === 'overwrite') return { error: '找不到原本指定的覆蓋對象，已取消覆蓋資格，請重新檢查。', mode: 'error' };
  // 同歌名但不同備註，遵守既有新增版本規則（包括本批次的其他歌曲）。
  const others = [...S.rows, ...S.bulk.filter(x => x.id !== item.id && !x.done && !x.error)];
  const conflict = H.versionConflict(item.title, item.note, others);
  return { error: conflict.error || '', mode: conflict.error ? 'error' : 'create' };
}

// 「一次移除所有重複」：與資料庫同歌名＋同備註（且未選擇覆蓋），或本次清單內較晚出現的同名同備註。
function bulkDuplicates() {
  return S.bulk.filter((item, i) => !item.done && item.title && item.mode !== 'overwrite' && (
    S.rows.some(r => sameVersion(r, item) && !(S.fs.get(r.id)?.origin==='custom' && S.fs.get(r.id)?.lyrics==='')) ||
    S.bulk.slice(0, i).some(x => !x.done && x.title && sameVersion(x, item))));
}
function dropBulkDuplicates() {
  if (!S.canEdit || S.busy) return;
  const dupes = bulkDuplicates();
  if (!dupes.length) { alert('目前沒有相同「歌名＋備註」的待匯入項目。'); return; }
  if (!confirm(`將從待匯入清單移除 ${dupes.length} 份重複的 Word（與資料庫相同，或本次清單內重複的）。\n只是不匯入，資料庫歌曲不會被刪除或更動。確定嗎？`)) return;
  const drop = new Set(dupes);
  S.bulk = S.bulk.filter(x => !drop.has(x));
  renderBulk();
}

function validateBulkItem(item) { return bulkCheck(item).error; }

function renderBulk() {
  const panel = $('bulkPanel');
  panel.classList.toggle('hidden', !S.bulk.length);
  if (!S.bulk.length) {
    $('bulkRows').innerHTML = '';
    $('bulkStatus').textContent = '';
    $('bulkSave').disabled = true;
    return;
  }
  let create = 0, overwrite = 0, invalid = 0, done = 0;
  $('bulkRows').innerHTML = S.bulk.map((item, i) => {
    const check = bulkCheck(item);
    if (item.done) done++;
    else if (check.error) invalid++;
    else if (check.mode === 'overwrite') overwrite++;
    else create++;
    const status = item.done ? '✅ 已匯入' : check.mode === 'fill' ? '✅ 補入空白歌詞' : check.mode === 'overwrite' && !check.error ? '🟠 待覆蓋' : check.error ? '⚠️ 需處理' : '✅ 可新增';
    const statusClass = item.done || (!check.error && check.mode === 'create') ? 'text-emerald-600' : check.mode === 'overwrite' && !check.error ? 'text-amber-600' : 'text-rose-600';
    const shownCategory = item.mode === 'overwrite' && check.target ? check.target.category : item.category;
    const categoriesForRow = [...new Set([...CATS, shownCategory].filter(Boolean))];
    const actions = !item.done ? `<button type="button" class="btn btn-danger shrink-0" data-remove-bulk="${i}" aria-label="不匯入 ${esc(item.fileName)}" title="只移除待匯入的這筆，不刪除資料庫歌曲">✕ 不匯入</button>
      ${check.mode === 'duplicate' && check.target ? `<button type="button" class="btn btn-ghost shrink-0 !border-amber-500 !text-amber-600" data-overwrite-bulk="${i}" title="保留原歌曲 ID、分類及修改紀錄，只取代歌詞，正式匯入前仍需雙重確認">覆蓋現有版</button>` : ''}
      ${item.mode === 'overwrite' ? `<button type="button" class="btn btn-ghost shrink-0" data-cancel-overwrite="${i}">取消覆蓋</button>` : ''}` : '';
    return `<div class="rounded-xl border border-slate-200 dark:border-white/10 p-2 space-y-1.5 text-xs" data-bulk-row="${i}">
      <div class="flex flex-wrap items-center justify-between gap-2"><b class="min-w-0 flex-1 truncate" title="${esc(item.fileName)}">${esc(item.fileName)}</b>
        <span class="shrink-0 ${statusClass}">${status}</span>${actions}</div>
      ${!item.done ? `<div class="grid grid-cols-1 sm:grid-cols-[1fr_150px_110px] gap-2">
        <input class="field" aria-label="歌名" data-bulk="${i}" data-field="title" maxlength="100" value="${esc(item.title)}" placeholder="歌名">
        <input class="field" aria-label="版本備註" data-bulk="${i}" data-field="note" maxlength="80" value="${esc(item.note || '')}" placeholder="台語版／CLC版">
        <select class="field" data-bulk="${i}" data-field="category" ${item.mode === 'overwrite' ? 'disabled title="覆蓋時保留原有分類"' : ''}>${categoriesForRow.map(c => `<option value="${esc(c)}" ${c === shownCategory ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>` : ''}
      ${check.error && !item.done ? `<div class="text-rose-600">${esc(check.error)}</div>` : ''}
      ${item.mode === 'overwrite' && check.target && !check.error ? `<div class="text-amber-600">將覆蓋資料庫「${esc(check.target.title)}${check.target.note ? '｜' + esc(check.target.note) : ''}」的歌詞；保留原 ID、分類、別名、啟用狀態及修改紀錄。正式儲存前還會再確認。</div>` : ''}
      ${item.warnings?.length ? `<div class="text-amber-600">${esc(item.warnings.join('；'))}</div>` : ''}
    </div>`;
  }).join('');
  $('bulkStatus').textContent = `已解析 ${S.bulk.length} 份｜可新增 ${create}｜待覆蓋 ${overwrite}｜待處理／無法讀取 ${invalid}｜已匯入 ${done}。`;
  $('bulkSave').disabled = !S.canEdit || !(create + overwrite) || S.busy;
  const dupeCount = bulkDuplicates().length;
  $('bulkDropDupes').textContent = `✕ 移除所有重複（${dupeCount}）`;
  $('bulkDropDupes').disabled = !S.canEdit || S.busy || !dupeCount;
}

async function ingestBulk(files) {
  if (!S.canEdit || S.busy) return;
  const incoming = [...files].filter(f => /\.docx?$/i.test(f.name));
  if (!incoming.length) { alert('請選擇 .docx 或 .doc Word 檔案（不使用 ZIP）。'); return; }
  if (incoming.length + S.bulk.length > 100) { alert('每次最多 100 個 Word 檔，請分批操作。'); return; }
  $('bulkPanel').classList.remove('hidden');
  $('bulkStatus').textContent = '正在本機解析 Word 檔案…';
  for (const file of incoming) {
    const item = { id: randomId(), fileName: file.name, title: '', note: '', category: '慢歌', lyrics: '', warnings: [], error: '', done: false, mode: 'create', overwriteId: '' };
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('單一檔案不可超過 5 MB');
      const result = await H.readWord(await file.arrayBuffer(), file.name, window.JSZip, window.docToText);
      item.title = result.title; item.lyrics = result.lyrics; item.warnings = result.warnings || [];
    } catch (e) { item.error = e.message || String(e); }
    S.bulk.push(item); renderBulk();
  }
  const dup = S.bulk.filter(x => !x.error && !x.done && S.rows.some(r => sameVersion(x, r))).length;
  if (dup) alert(`發現 ${dup} 首與資料庫「歌名＋備註」完全相同的歌曲。每筆可按「✕ 不匯入」，或選擇「覆蓋現有版」，覆蓋前須經雙重確認。`);
  renderBulk();
}

async function overwriteBulkSong(item, target, a) {
  // 保留既有歌曲的所有辨識資訊及狀態，批次 Word 只替換歌詞。
  const prior = S.fs.get(target.id);
  const origin = prior?.origin || (target.kind === 'static' || target.kind === 'override' ? 'static-override' : 'custom');
  if (origin === 'custom' && !prior) throw new Error('找不到原來的後台歌曲，已停止覆蓋。');
  let originalLyrics = '';
  if (origin === 'static-override' && !prior) {
    // 靜態歌曲不修改原始檔，只寫同 ID 的覆寫文件；原歌詞另存為 v0 修改紀錄。
    originalLyrics = await fetchOriginalLyrics(target.id);
  }
  await writeSong({
    id: target.id, title: target.title, aliases: (prior?.aliases || target.aliases || []).slice(),
    category: prior?.category || target.category || '其他', note: prior?.note || target.note || '',
    lyrics: a.normalized, active: prior ? prior.active !== false : target.active !== false,
    origin, baseId: prior?.baseId || (origin === 'static-override' ? target.id : ''),
    baseTitle: prior?.baseTitle || (origin === 'static-override' ? target.baseTitle || target.title : ''),
    originalLyrics, action: 'bulk-overwrite', expectedOverwrite: true,
    expectedVersion: Number(target.version || 0)
  });
}

// 覆蓋二次確認：須在輸入框填入指定文字；可點指定文字（或📋）自動帶入並複製，免手打。
function typeToConfirm(message, phrase) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'fixed inset-0 z-[90] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4';
    wrap.innerHTML = `<div role="dialog" aria-modal="true" class="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1A1D27] shadow-2xl p-5 space-y-3 text-sm">
      <h3 class="font-extrabold">【覆蓋二次確認】</h3>
      <p></p>
      <p class="text-xs">請在下方輸入 <button type="button" data-fill class="font-bold text-[#007E8A] dark:text-teal-300 underline underline-offset-2" title="點一下自動帶入"></button>
        <button type="button" data-fill title="複製並帶入" aria-label="複製並帶入">📋</button> 才會開始上傳。</p>
      <input class="field" autocomplete="off">
      <div class="flex justify-end gap-2"><button type="button" data-no class="btn btn-ghost">取消</button><button type="button" data-yes class="btn btn-danger" disabled>確認覆蓋</button></div>
    </div>`;
    wrap.querySelector('p').textContent = message;
    wrap.querySelector('[data-fill]').textContent = phrase;
    const input = wrap.querySelector('input'), yes = wrap.querySelector('[data-yes]');
    const sync = () => { yes.disabled = input.value.trim() !== phrase; };
    const done = v => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter' && !yes.disabled) done(true); };
    wrap.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => {
      input.value = phrase; sync(); input.focus();
      try { navigator.clipboard && navigator.clipboard.writeText(phrase).catch(() => {}); } catch (e) {}
    }));
    input.addEventListener('input', sync);
    yes.addEventListener('click', () => done(true));
    wrap.querySelector('[data-no]').addEventListener('click', () => done(false));
    wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap); input.focus();
  });
}
async function saveBulk() {
  if (!S.canEdit || S.busy) return;
  const ready = S.bulk.filter(x => !x.done && !validateBulkItem(x));
  if (!ready.length) { alert('沒有合格的歌曲可以匯入。請按「✕ 不匯入」移除重複歌曲，或選擇覆蓋／修改備註。'); return; }
  const toOverwrite = ready.filter(x => bulkCheck(x).mode === 'overwrite');
  const toFill=ready.filter(x=>bulkCheck(x).mode==='fill');
  const toCreate = ready.length - toOverwrite.length - toFill.length;
  const names = toOverwrite.slice(0, 12).map(x => `「${x.title}${x.note ? '｜' + x.note : ''}」`).join('、');
  // 第一次確認：清楚列出新歌與即將取代的既有歌詞。
  if (!confirm(`即將新增 ${toCreate} 首，補入空白歌詞 ${toFill.length} 首，覆蓋既有歌詞 ${toOverwrite.length} 首。\n${toOverwrite.length ? '覆蓋對象：' + names + (toOverwrite.length > 12 ? ' 等' : '') + '\n' : ''}\n覆蓋會取代原歌詞，保留原歌曲 ID、分類與修改紀錄。確定繼續？`)) return;
  // 第二次確認：有任何覆蓋時必須手動輸入指定文字；取消即整批不寫入。
  if (toOverwrite.length) {
    const ok = await typeToConfirm(`即將取代 ${toOverwrite.length} 首既有歌曲的歌詞。`, `覆蓋 ${toOverwrite.length}`);
    if (!ok) { alert('已取消本次匯入，原有資料沒有被更動。'); return; }
  }
  S.busy = true;
  let created = 0, replaced = 0, filled = 0;
  const failures = [];
  $('bulkSave').disabled = true;
  try {
    for (const item of ready) {
      try {
        const check = bulkCheck(item);
        if (check.error) throw new Error(check.error);
        const a = H.analyze(item.title, item.lyrics);
        if (a.errors.length) throw new Error(a.errors[0]);
        if(check.mode==='fill'){
          const target=check.target,prior=S.fs.get(target.id);
          await writeSong({id:target.id,title:target.title,aliases:prior.aliases||[],category:prior.category||'其他',note:prior.note||'',lyrics:a.normalized,active:prior.active!==false,origin:'custom',action:'fill-missing-lyrics',expectedFill:true,expectedVersion:Number(prior.version||0)});
          filled++;
        }else if (check.mode === 'overwrite') {
          await overwriteBulkSong(item, check.target, a);
          replaced++;
        } else {
          await writeSong({ id: item.id, title: item.title.trim(), aliases: [], category: item.category,
            note: item.note.trim(), lyrics: a.normalized, active: true, origin: 'custom', action: 'create' });
          created++;
        }
        item.done = true;
      } catch (e) { item.error = friendly(e); failures.push(item.fileName + '：' + item.error); }
      $('bulkStatus').textContent = `已儲存 ${created + replaced + filled}/${ready.length} 首…`;
    }
    await loadAll(); verifySync();
    renderBulk();
    alert(`完成：新增 ${created} 首、補入歌詞 ${filled} 首、覆蓋 ${replaced} 首。${failures.length ? '另有 ' + failures.length + ' 首未完成，仍留在清單。' : ''}`);
  } finally { S.busy = false; renderBulk(); }
}

function initializeBulk() {
  const input = $('bulkFiles'), drop = $('bulkDrop');
  drop.addEventListener('click', () => { if (S.canEdit) input.click(); });
  drop.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && S.canEdit) { e.preventDefault(); input.click(); } });
  input.addEventListener('change', e => { ingestBulk(e.target.files); e.target.value = ''; });
  for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, e => { e.preventDefault(); drop.classList.add('bg-teal-500/10'); });
  for (const type of ['dragleave', 'drop']) drop.addEventListener(type, e => { e.preventDefault(); drop.classList.remove('bg-teal-500/10'); });
  drop.addEventListener('drop', e => { if (S.canEdit) ingestBulk(e.dataTransfer.files); });
  $('bulkRows').addEventListener('input', e => {
    const target = e.target.closest('[data-field]'); if (!target) return;
    const item = S.bulk[Number(target.dataset.bulk)]; if (!item) return;
    item[target.dataset.field] = target.value; item.error = '';
    if (target.dataset.field === 'title' || target.dataset.field === 'note') { item.mode = 'create'; item.overwriteId = ''; }
    const status = bulkCheck(item);
    $('bulkStatus').textContent = status.error || '正在調整匯入資料；離開欄位後會更新檢查結果。';
  });
  $('bulkRows').addEventListener('change', () => renderBulk());
  $('bulkRows').addEventListener('click', e => {
    const rm = e.target.closest('[data-remove-bulk]');
    if (rm && S.canEdit && !S.busy) {
      const i = Number(rm.dataset.removeBulk);
      if (Number.isInteger(i) && i >= 0 && i < S.bulk.length && !S.bulk[i].done) { S.bulk.splice(i, 1); renderBulk(); }
      return;
    }
    const choose = e.target.closest('[data-overwrite-bulk]');
    if (choose && S.canEdit && !S.busy) {
      const item = S.bulk[Number(choose.dataset.overwriteBulk)];
      if (!item || item.done) return;
      const check = bulkCheck(item);
      if (check.mode !== 'duplicate' || !check.target) return;
      item.mode = 'overwrite'; item.overwriteId = check.target.id;
      renderBulk();
      return;
    }
    const cancel = e.target.closest('[data-cancel-overwrite]');
    if (cancel && S.canEdit && !S.busy) {
      const item = S.bulk[Number(cancel.dataset.cancelOverwrite)];
      if (!item || item.done) return;
      item.mode = 'create'; item.overwriteId = '';
      renderBulk();
    }
  });
  $('bulkSave').addEventListener('click', saveBulk);
  $('bulkDropDupes').addEventListener('click', dropBulkDuplicates);
  $('bulkClear').addEventListener('click', () => { if (!S.busy) { S.bulk = []; renderBulk(); } });
}

