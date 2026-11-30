/* CLC YA 歌詞後台｜編輯器、Word 上傳（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
function setMode(m) {
  S.mode = m;
  $('modeText').classList.toggle('lfa-on', m === 'text');
  $('modeWord').classList.toggle('lfa-on', m === 'word');
  $('wordBox').classList.toggle('hidden', m !== 'word');
}
function showError(msg) { const e = $('edError'); e.textContent = msg || ''; e.classList.toggle('hidden', !msg); }

async function openEditor(row) {
  showError('');
  const ed = { row, id: row ? row.id : randomId(), origin: 'custom', baseId: '', baseTitle: '', originalLyrics: '', existing: false };
  S.ed = ed;
  const ro = !S.canEdit;
  $('edTitle').textContent = row ? (ro ? `檢視歌詞：${row.title}` : `編輯歌詞：${row.title}`) : '新增歌詞';
  $('edModeBar').classList.toggle('hidden', ro);
  $('edSave').classList.toggle('hidden', ro);
  $('btnHistory').classList.toggle('hidden', !(row && row.kind !== 'static'));
  setMode('text');
  const note = $('edNote');
  note.classList.add('hidden');
  let lyrics = '', loadFailed = false;
  $('edSave').disabled = false;
  if (row) {
    const ov = S.fs.get(row.id);
    ed.existing = true;
    if (ov) { ed.origin = ov.origin; ed.baseId = ov.baseId || ''; ed.baseTitle = ov.baseTitle || ''; lyrics = ov.lyrics; }
    else {
      ed.origin = 'static-override'; ed.baseId = row.id; ed.baseTitle = row.title;
      note.textContent = '這是靜態歌詞庫的原始版本。儲存後會在 Firestore 建立「覆寫版本」，原始 Word / JSON 檔不會被修改，隨時可按「還原原始」。';
      note.classList.remove('hidden');
      $('edLyrics').value = '正在載入原始歌詞…';
      $('editorModal').classList.remove('hidden');
      try { lyrics = await fetchOriginalLyrics(row.id); ed.originalLyrics = lyrics; }
      catch (e) { showError('無法載入原始歌詞：' + (e.message || e) + '（為避免覆蓋成空白，已停用儲存）'); loadFailed = true; lyrics = ''; }
    }
  }
  $('edName').value = row ? row.title : '';
  $('edAliases').value = row ? row.aliases.join(', ') : '';
  $('edVersionNote').value = row ? row.note || '' : '';
  showYoutube(row && row.id);
  fillCategories(row ? row.category : '慢歌', row ? row.category : '');
  $('edActive').checked = row ? row.active : true;
  $('edLyrics').value = lyrics;
  ['edName', 'edAliases', 'edLyrics', 'edCat', 'edCatOther', 'edVersionNote', 'edActive'].forEach(id => { $(id).disabled = ro; });
  $('edSave').disabled = loadFailed;
  $('editorModal').classList.remove('hidden');
  refreshPreview();
}
function closeEditor() { $('editorModal').classList.add('hidden'); S.ed = null; }

function currentForm() {
  const title = H.stripBrackets($('edName').value);
  const aliases = H.parseAliases($('edAliases').value, title);
  let category = $('edCat').value === '__other' ? $('edCatOther').value.trim() : $('edCat').value;
  return { title, aliases, category: (category || '其他').slice(0, 20), note: $('edVersionNote').value.trim(), lyricsRaw: $('edLyrics').value, active: $('edActive').checked };
}
function refreshPreview() {
  if (!S.ed) return;
  const f = currentForm();
  const a = H.analyze(f.title, f.lyricsRaw, { aliases: f.aliases });
  const sim = f.title ? H.findSimilar(f.title, f.aliases, S.rows.map(r => ({ id: r.id, title: r.title, aliases: r.aliases })), S.ed.id) : { exact: [], similar: [] };
  $('edPreview').innerHTML = a.sections.length
    ? `<div class="font-extrabold text-base">${esc(f.title || '（未命名）')}</div>` + a.sections.map(s => `<div><div class="text-[10px] font-bold text-[#007E8A] dark:text-teal-300 mb-0.5">${esc(s.label)}</div>${s.lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>`).join('')
    : '<div class="text-slate-400 text-xs">尚無歌詞</div>';
  const items = [];
  a.errors.forEach(t => items.push(`<div class="text-rose-500">⛔ ${esc(t)}</div>`));
  const exactTitle = H.versionConflict(f.title, f.note, S.rows, S.ed.id);
  const grandfathered = !!S.ed.row && H.normKey(S.ed.row.title) === H.normKey(f.title) &&
    H.normKey(S.ed.row.note || '') === H.normKey(f.note || '');
  if (exactTitle.matches.length) items.push(`<div class="text-amber-600 dark:text-amber-400">⚠️ 已有同名歌曲：${exactTitle.matches.map(x => esc(x.title + '（' + (x.note || '原始版') + '）')).join('、')}。</div>`);
  if (exactTitle.error && !grandfathered) items.push(`<div class="text-rose-600 font-bold">⛔ ${esc(exactTitle.error)}</div>`);
  sim.similar.slice(0, 3).forEach(r => items.push(`<div class="text-amber-600 dark:text-amber-400">ℹ️ 可能相似的歌名：「${esc(r.title)}」</div>`));
  a.warnings.forEach(t => items.push(`<div class="text-amber-600 dark:text-amber-400">⚠️ ${esc(t)}</div>`));
  if (!items.length && a.sections.length) items.push('<div class="text-emerald-600 dark:text-emerald-400">✅ 格式正常，可儲存。</div>');
  $('edIssues').innerHTML = items.join('');
}
function tidy() { const f = currentForm(); $('edLyrics').value = H.normalizeLyrics(f.lyricsRaw, f.title); refreshPreview(); }
function dedupe() {
  const f = currentForm();
  const p = H.parseLyrics(f.lyricsRaw, f.title);
  $('edLyrics').value = H.serialize(H.dedupeSections(p.sections)); refreshPreview();
}

async function save() {
  if (!S.canEdit || !S.ed || S.busy) return;
  showError('');
  const f = currentForm(), ed = S.ed;
  const a = H.analyze(f.title, f.lyricsRaw, { aliases: f.aliases });
  if (a.errors.length) { showError(a.errors.join(' ')); return; }
  const conflict = H.versionConflict(f.title, f.note, S.rows, ed.id);
  const unchangedVersion = ed.row && H.normKey(ed.row.title) === H.normKey(f.title) &&
    H.normKey(ed.row.note || '') === H.normKey(f.note || '');
  if (conflict.error && !unchangedVersion) { showError(conflict.error); refreshPreview(); return; }
  if (conflict.matches.length && !unchangedVersion &&
      !confirm(`「${f.title}」已有其他版本，確定新增備註「${f.note}」的獨立版本？`)) return;
  S.busy = true; $('edSave').disabled = true; $('edSave').textContent = '儲存中…';
  try {
    await writeSong({ id: ed.id, title: f.title, aliases: f.aliases, category: f.category, lyrics: a.normalized, active: f.active,
      note: f.note, origin: ed.origin, baseId: ed.baseId, baseTitle: ed.baseTitle, originalLyrics: ed.originalLyrics, action: ed.existing ? 'update' : 'create' });
    const subId = ed.submissionId;
    closeEditor();
    S.busy = false;
    if (subId) {
      await window.db.collection('hymn_submissions').doc(subId)
        .update({ status: 'approved', reviewedBy: window.auth.currentUser.email, reviewedAt: ts() }).catch(e => console.warn(e));
      loadSubmissions();
    }
    await loadAll(); verifySync();
  } catch (e) { console.error(e); showError('儲存失敗：' + friendly(e)); }
  finally { S.busy = false; $('edSave').disabled = false; $('edSave').textContent = '💾 儲存'; }
}

async function onWordFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file || !S.ed) return;
  showError('');
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('檔案超過 5 MB。');
    const r = await H.readWord(await file.arrayBuffer(), file.name, window.JSZip, window.docToText);
    if (!S.ed.existing || !$('edName').value.trim()) $('edName').value = r.title;
    $('edLyrics').value = r.lyrics;
    refreshPreview();
    const dup = H.versionConflict($('edName').value, $('edVersionNote').value, S.rows, S.ed.id);
    if (dup.matches.length && !S.ed.existing) {
      showError(dup.error || `「${r.title}」已有其他版本；請確認此歌的新版本備註。`);
      $('edVersionNote').focus();
    }
    if (r.warnings.length) $('edIssues').insertAdjacentHTML('beforeend', r.warnings.map(w => `<div class="text-amber-600 dark:text-amber-400">📄 ${esc(w)}</div>`).join(''));
    if (S.ed.existing && H.normKey(r.title) !== H.normKey($('edName').value)) $('edIssues').insertAdjacentHTML('beforeend', `<div class="text-amber-600 dark:text-amber-400">📄 Word 內的歌名是「${esc(r.title)}」，與目前歌名不同；已保留目前歌名。</div>`);
    setMode('text');
  } catch (e) { showError('Word 匯入失敗：' + (e.message || e)); }
}


// YouTube 主要推薦（hymn_youtube/{歌曲ID}，在歌詞頁歌名下方按 ✎ 或「存為預設排版」設定）：這裡只顯示連結
function showYoutube(id) {
  const box = $('edYoutube'); if (!box) return;
  const none = '尚未設定（在歌詞頁歌名下方按 ✎，或按「存為預設排版」設定）';
  box.textContent = id ? '讀取中…' : none;
  if (!id || !/^[a-f0-9]{24}$/.test(id) || !window.db) { box.textContent = none; return; }
  window.db.collection('hymn_youtube').doc(id).get().then(s => {
    if (S.ed?.id !== id) return;
    if (!s.exists) { box.textContent = none; return; }
    const d = s.data(), a = document.createElement('a');
    a.href = 'https://www.youtube.com/watch?v=' + d.videoId; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = (d.title || 'YouTube 影片') + ' ↗'; a.style.color = 'var(--lfa-accent, #007E8A)'; a.style.fontWeight = '700';
    box.replaceChildren(a);
  }).catch(() => { if (S.ed?.id === id) box.textContent = '讀取失敗'; });
}
