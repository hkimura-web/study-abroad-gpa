(function () {
  const { TYPES, ORDER } = Rules;
  const { judge, buildSegments, segName, normDate, fmt, fmtFull, TERM, SEG } = Logic;
  const $ = (id) => document.getElementById(id);
  const KEY = 'ryugaku-seiseki.calendar.v1';

  /* ---------- 学校暦の保存 ---------- */
  const GH_KEY = 'ryugaku-seiseki.github.v1';
  const validCals = (o) => o && typeof o === 'object' && Object.keys(o).length > 0 && Object.values(o).every((c) => c && c.t1 && c.t2 && c.t3);
  function loadDraft() {
    try {
      const s = localStorage.getItem(KEY);
      if (s) { const o = JSON.parse(s); if (validCals(o)) return o; }
    } catch (e) { /* 保存できない環境でも動く */ }
    return null;
  }
  let hasDraft = !!loadDraft();            // このパソコンだけの未共有の変更
  let sharedCals = null;                   // GitHub上の共有版 (data/calendar.json)
  let cals = loadDraft() || CalendarDefault.build();
  function saveCals() {
    hasDraft = true;
    try { localStorage.setItem(KEY, JSON.stringify(cals)); } catch (e) { /* ignore */ }
    syncStatus();
  }
  const isDefault = () => JSON.stringify(cals) === JSON.stringify(CalendarDefault.build());
  function syncStatus() {
    const el = document.getElementById('sync-status'); if (!el) return;
    el.textContent = hasDraft ? 'この画面の変更は、このパソコンだけに保存されています。下のボタンでGitHubに保存すると、他のパソコンでも使えます。'
      : sharedCals ? 'GitHubの共有版の学校暦を使っています。' : 'GitHubの共有版はまだありません（初期値を使用中）。';
  }
  function fetchShared() {
    return fetch('data/calendar.json?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then((o) => (validCals(o) ? o : null)).catch(() => null);
  }

  /* ---------- 共通の表示部品 ---------- */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function cellHtml(s) {
    return esc(s).replace(/〇/g, '<span class="o">〇</span>').replace(/×/g, '<span class="x">×</span>')
      .replace(/「(公欠|留学)」/g, '<span class="k">「$1」</span>');
  }
  const flat = (s) => s.replace(/\s*\n\s*/g, ' ');
  function blendSoten(s) {
    const t = flat(s);
    if (/欠を入力/.test(t)) {
      const extra = t.replace(/×\s*\(欠を入力\)/, '').trim();
      return '「欠」を入力' + (extra ? ' ' + extra : '');
    }
    if (t.startsWith('〇')) return '通常どおり入力' + t.slice(1);
    return t + (/^※/.test(t) ? '（備考を参照）' : '');
  }
  const blendDeketsu = (s) => (s === '〇' ? '通常どおり' : s.split('\n').join('／'));
  const blendHyotei = (s) => (s === '〇' ? '通常どおり入力' : s === '×' ? '入力しない' : s);

  function rowRange(baseY, row, segs) {
    const g = segs.find((s) => s.y === baseY + row.yo && s.t === row.term && s.s === row.seg);
    return g ? `${fmt(g.start)}〜${fmt(g.end)}` : '';
  }
  const termLabel = (row, baseY) =>
    (baseY !== null ? `${baseY + row.yo}年度\n` : '') + TERM[row.term];

  /* ---------- 原表（該当行を強調） ---------- */
  function tableHtml(type, ctx) {
    ctx = ctx || {};
    const withDates = ctx.baseY !== undefined && ctx.baseY !== null;
    const segs = withDates ? buildSegments(cals) : [];
    const hasY2 = type.rows.some((r) => r.yo === 1);
    let h = '<div class="scroll"><table class="orig"><thead><tr><th rowspan="2">学期</th><th rowspan="2">項目</th>';
    if (withDates) h += '<th rowspan="2">期間</th>';
    h += '<th rowspan="2">留学</th><th rowspan="2">授業</th><th rowspan="2">平常点</th><th rowspan="2">定期試験</th><th colspan="3">Blend入力</th><th rowspan="2">備考</th></tr>';
    h += '<tr><th>素点</th><th>出欠</th><th>評定</th></tr></thead><tbody>';
    type.rows.forEach((row, i) => {
      const prev = type.rows[i - 1];
      const g = type.groups[row.group] || {};
      const hit = ctx.highlight && row.role;
      h += `<tr class="${hit ? 'hit' : ''}">`;
      if (!prev || prev.yo !== row.yo || prev.term !== row.term) {
        let span = 1;
        while (type.rows[i + span] && type.rows[i + span].yo === row.yo && type.rows[i + span].term === row.term) span++;
        const lbl = withDates ? termLabel(row, ctx.baseY) : (hasY2 ? (row.yo ? '翌年度\n' : '出発年度\n') : '') + TERM[row.term];
        h += `<td class="term c-${g.color || 'none'}" rowspan="${span}" style="white-space:pre-line">${esc(lbl)}</td>`;
      }
      h += `<td>${SEG[row.seg]}</td>`;
      if (withDates) {
        let d = rowRange(ctx.baseY, row, segs);
        if (row.role === 'dep' && ctx.dep) d += `\n出発 ${fmt(ctx.dep)}`;
        if (row.role === 'ret' && ctx.ret) d += `\n帰国 ${fmt(ctx.ret)}`;
        h += `<td class="dates cell">${esc(d)}</td>`;
      }
      h += `<td class="role">${row.role === 'dep' ? '出発' : row.role === 'ret' ? '帰国' : ''}</td>`;
      row.cells.forEach((c, k) => { h += `<td class="cell"${k === 6 ? ' style="min-width:140px;font-size:12px"' : ''}>${cellHtml(c)}</td>`; });
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    const gs = Object.values(type.groups);
    if (gs.length) {
      h += '<div class="legend">' + gs.map((g) =>
        `<div class="grade"><span class="sw c-${g.color || 'none'}"></span><span>${esc(g.text)}</span></div>`).join('') + '</div>';
    }
    return h;
  }

  /* ---------- 入力の指示（Blend） ---------- */
  function stepsHtml(type, baseY, dep, ret) {
    const segs = buildSegments(cals);
    return '<div class="steps">' + type.rows.map((row) => {
      const [kyo, hei, tei, so, de, hy, memo] = row.cells;
      const plain = !row.role && row.cells.slice(0, 6).every((c) => c === '〇') && !memo;
      const range = rowRange(baseY, row, segs);
      const name = `${baseY + row.yo}年度 ${TERM[row.term]} ${SEG[row.seg]}`;
      const gcls = type.groups[row.group] && type.groups[row.group].color ? ' g-' + type.groups[row.group].color[0] : '';
      if (plain) {
        return `<div class="step plain${gcls}">${esc(name)}　${esc(range)}　— 通常どおり</div>`;
      }
      const tag = row.role ? `<span class="tag">${row.role === 'dep' ? '出発 ' + fmt(dep) : '帰国 ' + fmt(ret)}</span>` : '';
      return `<div class="step ${row.role || ''}${gcls}">
        <div class="hd"><span class="nm">${esc(name)}</span><span class="dt">${esc(range)}</span>${tag}</div>
        <div class="blend">
          <div><span>素点</span>${esc(blendSoten(so))}</div>
          <div><span>出欠</span>${esc(blendDeketsu(de))}</div>
          <div><span>評定</span>${esc(blendHyotei(hy))}</div>
        </div>
        <div class="minor">成績に入れるもの　授業：${esc(flat(kyo))}　平常点：${esc(flat(hei))}　定期試験：${esc(flat(tei))}</div>
        ${memo ? `<div class="note">${esc(memo)}</div>` : ''}
      </div>`;
    }).join('') + '</div>';
  }

  /* ---------- 個別判定 ---------- */
  const state = { pick: null };
  function inputs() {
    return {
      dep: $('f-dep').value, ret: $('f-ret').value, exam: $('f-exam').value, name: $('f-name').value,
      school: $('f-school').value, grade: $('f-grade').value, cls: normCls($('f-cls').value), num: normNum($('f-num').value), memo: $('f-memo').value.trim(),
    };
  }
  /* 所属（校種・学年・組・番号）の整え方と表示 */
  const zen2han = (s) => String(s == null ? '' : s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
  const normCls = (s) => zen2han(s).replace(/組$/, '').trim();
  const normNum = (s) => zen2han(s).replace(/番$/, '').trim();
  const normGrade = (s) => { const m = zen2han(s).match(/[1-3]/); return m ? m[0] : ''; };
  const normSchool = (s) => { const t = String(s || ''); return /中/.test(t) ? '中学' : '高校'; };
  function affil(r) {
    if (!r || !r.grade) return '';
    return `${r.school || '高校'}${r.grade}年${r.cls ? r.cls + '組' : ''}${r.num ? r.num + '番' : ''}`;
  }

  function posText(c, fallbackGap) {
    return segName(c.seg) + (c.gap ? '（休業中）' : '');
  }

  function detailHtml(typeId, res, o) {
    const type = TYPES[typeId];
    const baseY = o.dep.seg.y;
    const depTxt = `${fmtFull(res.dep)}　${segName(o.dep.seg)}${o.dep.gap ? '（休業中）' : ''}`;
    const retTxt = `${fmtFull(res.ret)}　${segName(o.ret.seg)}${o.ret.gap ? '（休業中）' : ''}`;
    const months = (res.days / 30.4).toFixed(1).replace(/\.0$/, '');
    let h = `<div class="row no-print" style="justify-content:flex-end"><button data-save class="ghost">判定を保存（生徒一覧へ）</button><button data-print>PDFで保存・印刷</button></div>
      <div class="panel"><div class="verdict"><div class="badge">${esc(type.label)}</div>
      <div><div class="ttl">${esc(type.title)}</div><div class="small" style="margin:0">${esc(type.period)}</div></div></div>
      <div class="flow"><div><b>出発</b>${esc(depTxt)}</div><div><b>帰国</b>${esc(retTxt)}</div><div><b>留学期間</b>${res.days}日（約${months}か月）</div></div>`;
    (res.notes || []).forEach((n) => { h += `<div class="notice" style="margin:10px 0 0">${esc(n)}</div>`; });
    h += '</div>';
    h += '<h2>Blend入力の指示</h2>' + stepsHtml(type, baseY, res.dep, res.ret);
    h += '<h2>学年成績の扱い</h2>' + Object.values(type.groups).map((g) =>
      `<div class="grade"><span class="sw c-${g.color || 'none'}"></span><span>${esc(g.text)}</span></div>`).join('');
    h += '<div class="orig-sec"><h2>早見表（該当行を強調）</h2>' + tableHtml(type, { baseY, highlight: true, dep: res.dep, ret: res.ret }) + '</div>';
    return h;
  }

  function renderSingle() {
    const v = inputs();
    $('calwarn').hidden = !isDefault();
    const box = $('result');
    if (!v.dep || !v.ret) {
      box.innerHTML = '<div class="empty">出発日と帰国日を入れると、成績処理のしかたが表示されます。</div>';
      $('f-exam-wrap').hidden = true; return;
    }
    const res = judge({ dep: v.dep, ret: v.ret, cals, exam: v.exam });
    const head = `<div class="printhead"><b>${esc(affil(v))}　${esc(v.name || '')}</b>　出発 ${esc(v.dep)} / 帰国 ${esc(v.ret)}</div>`;
    $('f-exam-wrap').hidden = !((res.option && res.option.typeId.startsWith('S-C')) ||
      (res.options && res.options.some((o) => o.typeId.startsWith('S-C'))));
    if (res.status === 'error') { box.innerHTML = `<div class="notice">${esc(res.message)}</div>`; return; }
    if (res.status === 'E') {
      box.innerHTML = head + `<div class="panel"><div class="verdict"><div class="badge e">${esc(TYPES['S-E'].label)}</div>
        <div><div class="ttl">${esc(res.message)}</div><div>${esc(TYPES['S-E'].note)}</div></div></div>
        <div class="flow"><div><b>出発</b>${esc(res.depCands.map((c) => posText(c)).join(' ／ '))}</div>
        <div><b>帰国</b>${esc(res.retCands.map((c) => posText(c)).join(' ／ '))}</div></div></div>`;
      return;
    }
    if (res.status === 'ok') { box.innerHTML = head + detailHtml(res.option.typeId, res, res.option); return; }
    // ambiguous
    if (!res.options.some((o) => o.typeId === state.pick)) state.pick = null;
    let h = `<div class="panel"><div class="ttl">休業期間にかかる日付のため、${res.options.length}通りに読めます。どちらで扱うか選んでください。</div><div class="pick">` +
      res.options.map((o) => `<button class="${state.pick === o.typeId ? '' : 'ghost'}" data-pick="${o.typeId}">${esc(TYPES[o.typeId].label)}　${esc(TYPES[o.typeId].title)}</button>`).join('') + '</div></div>';
    if (state.pick) { const o = res.options.find((x) => x.typeId === state.pick); h += detailHtml(o.typeId, res, o); }
    box.innerHTML = head + h;
  }

  /* ---------- 早見表 ---------- */
  let refId = 'L-A';
  function renderRef() {
    $('ref-chips').innerHTML = ORDER.map((id) => `<button data-ref="${id}" class="${id === refId ? 'on' : ''}">${TYPES[id].label}</button>`).join('');
    const t = TYPES[refId];
    $('ref-view').innerHTML = `<div class="panel"><div class="verdict"><div class="badge">${esc(t.label)}</div><div><div class="ttl">${esc(t.title)}</div><div class="small" style="margin:0">${esc(t.period)}</div></div></div></div>` +
      (t.rows.length ? tableHtml(t) : `<div class="panel">${esc(t.note)}</div>`);
  }

  /* ---------- CSV一括 ---------- */
  let batchRows = [];
  function parseCsv(text) {
    const rows = []; let row = [], cur = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === '\t') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('shift_jis').decode(buf); }
  }
  function runBatch(text) {
    const rows = parseCsv(text);
    if (!rows.length) { $('batch-result').innerHTML = '<div class="notice">読み込める行がありません</div>'; return; }
    let ni = 0, di = 1, ri = 2, ei = 3, start = 0, si = -1, gi = -1, ci = -1, mi = -1;
    if (/出発|帰国|氏名|名前/.test(rows[0].join(','))) {
      const f = (re, d) => { const i = rows[0].findIndex((x) => re.test(x)); return i < 0 ? d : i; };
      ni = f(/氏名|名前/, 0); di = f(/出発/, 1); ri = f(/帰国/, 2); ei = f(/受験|期末/, -1); start = 1;
      si = f(/校種/, -1); gi = f(/学年/, -1); ci = f(/^組|クラス/, -1); mi = f(/番号/, -1);
    }
    batchRows = rows.slice(start).map((r) => {
      const ex = ei >= 0 && r[ei] ? (/全|all|C-?2/i.test(r[ei]) ? 'all' : /未|some|C-?1/i.test(r[ei]) ? 'some' : 'auto') : 'auto';
      const dep = normDate(r[di]), ret = normDate(r[ri]);
      const res = judge({ dep: r[di], ret: r[ri], cals, exam: ex });
      return {
        name: (r[ni] || '').trim(), depRaw: r[di] || '', retRaw: r[ri] || '', dep, ret, ex, res,
        school: normSchool(si >= 0 ? r[si] : ''), grade: gi >= 0 ? normGrade(r[gi]) : '', cls: ci >= 0 ? normCls(r[ci]) : '', num: mi >= 0 ? normNum(r[mi]) : '',
      };
    });
    renderBatch();
  }
  function batchCells(b) {
    const { res } = b;
    if (res.status === 'error') return { type: '日付エラー', dep: '', ret: '', note: res.message, bad: true };
    if (res.status === 'E') return { type: '短期E型（要協議）', dep: res.depCands.map((c) => segName(c.seg)).join(' / '), ret: res.retCands.map((c) => segName(c.seg)).join(' / '), note: '執行部・教務部・国際部で協議', bad: true };
    if (res.status === 'ambiguous') return { type: '要確認：' + res.options.map((o) => TYPES[o.typeId].label).join(' / '), dep: res.depCands.map((c) => segName(c.seg)).join(' / '), ret: res.retCands.map((c) => segName(c.seg)).join(' / '), note: '休業期間にかかる日付。個別判定で確認', bad: true };
    const o = res.option;
    return { type: TYPES[o.typeId].label, dep: segName(o.dep.seg) + (o.dep.gap ? '（休業中）' : ''), ret: segName(o.ret.seg) + (o.ret.gap ? '（休業中）' : ''), note: (res.notes || []).filter((n) => /試験期間中/.test(n)).join(' '), bad: false };
  }
  function renderBatch() {
    if (!batchRows.length) { $('batch-result').innerHTML = ''; return; }
    let h = '<div class="row"><button id="csv-out">結果をCSVで保存</button></div><div class="scroll"><table class="res"><thead><tr><th>所属</th><th>番号</th><th>氏名</th><th>出発日</th><th>帰国日</th><th>判定</th><th>出発区間</th><th>帰国区間</th><th>注意</th><th></th></tr></thead><tbody>';
    batchRows.forEach((b, i) => {
      const c = batchCells(b);
      h += `<tr><td>${esc(affil({ school: b.school, grade: b.grade, cls: b.cls }))}</td><td>${esc(b.num)}</td><td>${esc(b.name)}</td><td>${esc(b.depRaw)}</td><td>${esc(b.retRaw)}</td><td class="${c.bad ? 'bad' : 't'}">${esc(c.type)}</td><td>${esc(c.dep)}</td><td>${esc(c.ret)}</td><td>${esc(c.note)}</td>
        <td>${b.dep && b.ret ? `<button class="ghost" data-detail="${i}">詳細</button>` : ''}</td></tr>`;
    });
    $('batch-result').innerHTML = h + '</tbody></table></div>';
  }
  function download(name, text, mime) {
    const blob = new Blob(['﻿' + text], { type: mime || 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;

  /* ---------- 学校暦設定 ---------- */
  let calYear = null;
  const FIELDS = [['start', '開始日'], ['end', '終了日'], ['midStart', '中間試験 開始'], ['midEnd', '中間試験 終了'], ['finStart', '期末試験 開始'], ['finEnd', '期末試験 終了']];
  function validate() {
    const errs = [], ys = Object.keys(cals).map(Number).sort((a, b) => a - b);
    ys.forEach((y) => {
      const c = cals[y];
      [1, 2, 3].forEach((t) => {
        const T = c['t' + t]; if (!T) { errs.push(`${y}年度 ${t}学期が未設定`); return; }
        if (!T.start || !T.end || T.start >= T.end) errs.push(`${y}年度 ${t}学期：開始日・終了日を確認`);
        if (t < 3 && (!T.midEnd || T.midEnd < T.start || T.midEnd >= T.end)) errs.push(`${y}年度 ${t}学期：中間試験の終了日は学期の途中にしてください`);
        if (T.finEnd && T.end && T.finEnd > T.end) errs.push(`${y}年度 ${t}学期：期末試験が学期終了日より後です`);
      });
      if (c.t1 && c.t2 && c.t1.end >= c.t2.start) errs.push(`${y}年度：1学期と2学期が重なっています`);
      if (c.t2 && c.t3 && c.t2.end >= c.t3.start) errs.push(`${y}年度：2学期と3学期が重なっています`);
      if (cals[y + 1] && c.t3 && cals[y + 1].t1 && c.t3.end >= cals[y + 1].t1.start) errs.push(`${y}年度の3学期と翌年度の1学期が重なっています`);
    });
    return errs;
  }
  function renderCal() {
    const ys = Object.keys(cals).map(Number).sort((a, b) => a - b);
    if (!calYear || !cals[calYear]) calYear = ys.includes(new Date().getFullYear()) ? new Date().getFullYear() : ys[0];
    $('cal-year').innerHTML = ys.map((y) => `<option value="${y}" ${y === calYear ? 'selected' : ''}>${y}年度</option>`).join('');
    const c = cals[calYear];
    $('cal-form').innerHTML = '<div class="calgrid">' + [1, 2, 3].map((t) => {
      const list = t === 3 ? FIELDS.filter((f) => !/^mid/.test(f[0])) : FIELDS;
      return `<div class="calcol"><h3>${t}学期</h3>` + list.map(([k, l]) =>
        `<label>${l}<input type="date" data-t="${t}" data-k="${k}" value="${(c['t' + t] || {})[k] || ''}"></label>`).join('') + '</div>';
    }).join('') + '</div><div class="errs" id="cal-errs"></div>';
    showErrs();
  }
  function showErrs() { const e = validate(); const el = $('cal-errs'); if (el) el.innerHTML = e.map(esc).join('<br>'); }

  /* ---------- イベント ---------- */
  function setTab(name) {
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + name));
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  }
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    setTab(b.dataset.tab);
    if (b.dataset.tab === 'students' && !SD.loaded && sdConf().token && sdConf().owner) sdConnect();
  });
  $('home').addEventListener('click', (e) => { e.preventDefault(); setTab('single'); window.scrollTo(0, 0); });   // タイトルを押すと個別判定の最初に戻る
  ['f-school', 'f-grade', 'f-cls', 'f-num', 'f-name', 'f-dep', 'f-ret', 'f-exam'].forEach((id) => $(id).addEventListener('input', () => {
    if (['f-dep', 'f-ret', 'f-exam'].includes(id)) state.pick = null;
    renderSingle();
  }));
  $('result').addEventListener('click', (e) => {
    if (e.target.closest('[data-print]')) { window.print(); return; }
    if (e.target.closest('[data-save]')) { saveCurrent(); return; }
    const b = e.target.closest('[data-pick]'); if (b) { state.pick = b.dataset.pick; renderSingle(); }
  });
  // PDF保存時の初期ファイル名（ブラウザはタイトルをファイル名にする）
  let oldTitle = document.title;
  window.addEventListener('beforeprint', () => {
    oldTitle = document.title;
    const badge = document.querySelector('#result .badge'), nm = $('f-name').value.trim();
    document.title = ['留学成績処理', affil(inputs()), nm, badge ? badge.textContent : ''].filter(Boolean).join('_');
  });
  window.addEventListener('afterprint', () => { document.title = oldTitle; });
  $('ref-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-ref]'); if (b) { refId = b.dataset.ref; renderRef(); } });

  $('csv-file').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = () => runBatch(decode(rd.result)); rd.readAsArrayBuffer(f);
  });
  $('csv-tpl').addEventListener('click', () => download('留学生_日付テンプレート.csv', '氏名,校種,学年,組,番号,出発日,帰国日\n山田 花子,高校,1,3,12,2026-08-25,2027-06-28\n鈴木 太郎,高校,1,3,13,2026-07-25,2026-09-22\n'));
  $('batch-result').addEventListener('click', (e) => {
    const d = e.target.closest('[data-detail]');
    if (d) {
      const b = batchRows[+d.dataset.detail];
      $('f-name').value = b.name; $('f-dep').value = b.dep; $('f-ret').value = b.ret; $('f-exam').value = b.ex; state.pick = null; state.currentId = null; $('save-msg').textContent = '';
      $('f-school').value = b.school; $('f-grade').value = b.grade || '1'; $('f-cls').value = b.cls; $('f-num').value = b.num; $('f-memo').value = '';
      renderSingle(); setTab('single'); window.scrollTo(0, 0); return;
    }
    if (e.target.id === 'csv-out') {
      const lines = ['校種,学年,組,番号,氏名,出発日,帰国日,判定,出発区間,帰国区間,注意'].concat(batchRows.map((b) => {
        const c = batchCells(b); return [b.school, b.grade, b.cls, b.num, b.name, b.depRaw, b.retRaw, c.type, c.dep, c.ret, c.note].map(q).join(',');
      }));
      download('留学生_判定結果.csv', lines.join('\n') + '\n');
    }
  });

  $('cal-year').addEventListener('change', (e) => { calYear = +e.target.value; renderCal(); });
  $('cal-form').addEventListener('input', (e) => {
    const t = e.target.dataset.t; if (!t) return;
    cals[calYear]['t' + t][e.target.dataset.k] = e.target.value;
    saveCals(); showErrs(); renderSingle(); $('cal-msg').textContent = '保存しました';
  });
  $('cal-add').addEventListener('click', () => {
    const next = Math.max(...Object.keys(cals).map(Number)) + 1;
    const prev = cals[next - 1], shift = (s) => (s ? s.replace(/^\d{4}/, (y) => +y + 1) : s);
    cals[next] = prev ? JSON.parse(JSON.stringify(prev), (k, v) => (typeof v === 'string' ? shift(v) : v)) : CalendarDefault.make(next);
    calYear = next; saveCals(); renderCal(); renderSingle(); $('cal-msg').textContent = `${next}年度を追加しました（前年度の日付を1年ずらしています。実際の日程に直してください）`;
  });
  $('cal-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(cals, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '学校暦.json';
    document.body.appendChild(a); a.click(); a.remove();
  });
  $('cal-import').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = () => {
      try {
        const o = JSON.parse(rd.result);
        const ok = Object.values(o).every((c) => c.t1 && c.t2 && c.t3);
        if (!ok) throw new Error();
        cals = o; saveCals(); calYear = null; renderCal(); renderSingle(); $('cal-msg').textContent = '読み込みました';
      } catch (err) { $('cal-msg').textContent = '読み込めませんでした（形式が違います）'; }
    }; rd.readAsText(f);
  });
  $('cal-reset').addEventListener('click', () => {
    if (!confirm('学校暦を初期値（仮の例）に戻します。よろしいですか？')) return;
    cals = CalendarDefault.build(); saveCals(); calYear = null; renderCal(); renderSingle();
  });

  /* ---------- GitHubで共有 ---------- */
  function ghConf() { try { return JSON.parse(localStorage.getItem(GH_KEY)) || {}; } catch (e) { return {}; } }
  function guessRepo() {
    const m = location.hostname.match(/^(.+)\.github\.io$/), seg = location.pathname.split('/').filter(Boolean)[0] || '';
    return { owner: m ? m[1] : '', repo: m && seg && !/\./.test(seg) ? seg : '' };
  }
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
  function ghMsg(t, bad) { const e = $('sync-msg'); e.textContent = t; e.style.color = bad ? 'var(--danger)' : 'var(--sub)'; }
  async function pushCals() {
    const owner = $('gh-owner').value.trim(), repo = $('gh-repo').value.trim(), token = $('gh-token').value.trim() || ghConf().token;
    if (!owner || !repo || !token) { ghMsg('アカウント名・リポジトリ名・トークンを入力してください', true); return; }
    const api = `https://api.github.com/repos/${owner}/${repo}/contents/data/calendar.json`;
    const h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
    ghMsg('保存中…');
    try {
      let sha; const g = await fetch(api, { headers: h, cache: 'no-store' });
      if (g.ok) sha = (await g.json()).sha;
      else if (g.status === 401) throw new Error('トークンが正しくない、または期限切れです');
      else if (g.status !== 404) throw new Error('GitHubに接続できません（' + g.status + '）。リポジトリ名とトークンの権限を確認してください');
      const p = await fetch(api, { method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '学校暦を更新', content: b64(JSON.stringify(cals, null, 2) + '\n'), sha }) });
      if (!p.ok) throw new Error(p.status === 404 || p.status === 403 ? '書き込めません。トークンの権限「Contents: Read and write」と、対象リポジトリの選択を確認してください' : '保存に失敗しました（' + p.status + '）');
      localStorage.setItem(GH_KEY, JSON.stringify({ ...ghConf(), owner, repo, token }));
      $('gh-token').value = '';
      hasDraft = false; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      sharedCals = JSON.parse(JSON.stringify(cals)); syncStatus();
      ghMsg('GitHubに保存しました。他のパソコンには1〜2分後に反映されます。');
    } catch (err) { ghMsg(err.message, true); }
  }
  $('sync-push').addEventListener('click', pushCals);
  $('sync-pull').addEventListener('click', async () => {
    const o = await fetchShared();
    if (!o) { ghMsg('共有版を読み込めませんでした', true); return; }
    sharedCals = o; cals = JSON.parse(JSON.stringify(o)); hasDraft = false;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    calYear = null; renderCal(); renderSingle(); syncStatus(); ghMsg('共有版を読み込みました');
  });
  $('sync-forget').addEventListener('click', () => {
    try { localStorage.removeItem(GH_KEY); } catch (e) { /* ignore */ }
    $('gh-token').value = ''; ghMsg('このパソコンからトークンを消しました');
  });
  (function initSync() {
    const c = ghConf(), g = guessRepo();
    $('gh-owner').value = c.owner || g.owner; $('gh-repo').value = c.repo || g.repo;
    $('gh-token').placeholder = c.token ? '（保存済み。変えるときだけ入力）' : 'github_pat_…';
    syncStatus();
  })();

  /* ---------- 生徒一覧（非公開リポジトリの students.json に保存） ---------- */
  const SD = { list: [], sha: null, loaded: false };
  const decodeB64 = (s) => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));
  function sdConf() { const c = ghConf(); return { owner: c.owner || '', repo: c.dataRepo || 'study-abroad-gpa_data', token: c.token || '' }; }
  function sdApi(path, opt) {
    const c = sdConf(); opt = opt || {};
    return fetch(`https://api.github.com/repos/${c.owner}/${c.repo}${path}`, {
      ...opt, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  }
  function sdMsg(t, bad) { const e = $('sd-status'); e.textContent = t; e.style.color = bad ? 'var(--danger)' : 'var(--sub)'; }
  async function sdLoad() {
    const c = sdConf();
    if (!c.owner || !c.token) throw new Error('アカウント名とトークンを入力してください');
    const rr = await sdApi('');
    if (!rr.ok) throw new Error(rr.status === 401 ? 'トークンが正しくない、または期限切れです' : 'リポジトリを開けません。名前と、トークンの対象リポジトリを確認してください');
    if ((await rr.json()).private !== true) throw new Error('このリポジトリは公開(Public)です。個人情報を守るため使えません。Privateのリポジトリを指定してください');
    const r = await sdApi('/contents/students.json');
    if (r.status === 404) { SD.list = []; SD.sha = null; }
    else if (r.ok) { const j = await r.json(); SD.sha = j.sha; SD.list = JSON.parse(decodeB64(j.content)); }
    else throw new Error('一覧を読み込めませんでした（' + r.status + '）');
    SD.loaded = true;
  }
  async function sdMutate(fn, message) {
    for (let i = 0; i < 3; i++) {
      if (!SD.loaded || i > 0) await sdLoad();
      const next = fn(SD.list.map((x) => ({ ...x })));
      const body = { message, content: b64(JSON.stringify(next, null, 2) + '\n') };
      if (SD.sha) body.sha = SD.sha;
      const r = await sdApi('/contents/students.json', { method: 'PUT', body: JSON.stringify(body) });
      if (r.ok) { SD.sha = (await r.json()).content.sha; SD.list = next; return; }
      if (r.status !== 409 && r.status !== 422)
        throw new Error(r.status === 403 || r.status === 404 ? '書き込めません。トークンの権限（Contents: Read and write）と対象リポジトリを確認してください' : '保存に失敗しました（' + r.status + '）');
    }
    throw new Error('他のパソコンと同時に保存したため失敗しました。もう一度お試しください');
  }
  async function sdConnect() {
    const c = ghConf();
    const owner = $('sd-owner').value.trim(), dataRepo = $('sd-repo').value.trim(), token = $('sd-token').value.trim() || c.token;
    localStorage.setItem(GH_KEY, JSON.stringify({ ...c, owner, dataRepo, token }));
    sdMsg('読み込み中…');
    try { await sdLoad(); sdMsg(`接続しました（${SD.list.length}件）`); $('sd-token').value = ''; $('sd-token').placeholder = '（保存済み）'; }
    catch (err) { SD.loaded = false; sdMsg(err.message, true); }
    renderStudents();
  }
  const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  function sdLabel(rec) {
    const r = judge({ dep: rec.dep, ret: rec.ret, cals, exam: rec.exam || 'auto' });
    if (r.status === 'ok') return TYPES[r.option.typeId].label;
    if (r.status === 'E') return '短期E型（要協議）';
    if (r.status === 'ambiguous' && rec.pick) return TYPES[rec.pick].label;
    return rec.typeId ? TYPES[rec.typeId].label + '（保存時）' : '要確認';
  }
  async function saveCurrent() {
    const msg = $('save-msg'), v = inputs();
    const res = judge({ dep: v.dep, ret: v.ret, cals, exam: v.exam });
    const typeId = res.status === 'ok' ? res.option.typeId : res.status === 'E' ? 'S-E' : (res.status === 'ambiguous' && state.pick) || null;
    if (!v.name.trim()) { msg.textContent = '氏名を入力してから保存してください'; msg.style.color = 'var(--danger)'; return; }
    if (!typeId) { msg.textContent = '判定が確定してから保存してください'; msg.style.color = 'var(--danger)'; return; }
    msg.style.color = 'var(--sub)'; msg.textContent = '保存中…';
    const rec = { id: state.currentId || null, school: v.school, grade: v.grade, cls: v.cls, num: normNum(v.num), name: v.name.trim(), dep: v.dep, ret: v.ret, exam: v.exam, pick: state.pick || null, typeId, ...(v.memo ? { memo: v.memo } : {}), updated: new Date().toISOString() };
    try {
      await sdMutate((list) => {
        let i = rec.id ? list.findIndex((x) => x.id === rec.id) : list.findIndex((x) => x.name === rec.name && x.dep === rec.dep);
        if (i >= 0) rec.id = list[i].id; else rec.id = newId();
        if (i >= 0) list[i] = rec; else list.push(rec);
        return list;
      }, `${rec.name} を保存`);
      state.currentId = rec.id;
      msg.textContent = `保存しました：${affil(rec)} ${rec.name}（${TYPES[typeId].label}）`;
      SD.justId = rec.id; renderStudents();
      sdMsg(`保存しました：${affil(rec)} ${rec.name}（${TYPES[typeId].label}）`);
      setTab('students'); window.scrollTo(0, 0);               // 保存したら生徒一覧へ移動
      const row = document.querySelector(`#sd-list tr[data-id="${rec.id}"]`);
      if (row) { row.scrollIntoView({ block: 'center' }); setTimeout(() => { row.classList.remove('just'); SD.justId = null; }, 4000); }
    } catch (err) { msg.style.color = 'var(--danger)'; msg.textContent = err.message; }
  }
  /* 一覧のその場編集：変更はいったん SD.edits に溜めて、まとめて保存する */
  const EDIT_KEYS = ['school', 'grade', 'cls', 'num', 'name', 'memo'];
  const MEMO_RE = /^\s*(中学|高校)?\s*([1-3１-３])\s*年\s*([0-9０-９]{1,2})\s*組\s*(?:([0-9０-９]{1,3})\s*番)?\s*$/;   // 例：高校1年2組24番
  SD.edits = {};
  const eff = (r) => ({ ...r, ...(SD.edits[r.id] || {}) });
  const optHtml = (pairs, cur) => pairs.map(([v, l]) => `<option value="${v}"${String(cur == null ? '' : cur) === v ? ' selected' : ''}>${l}</option>`).join('');
  const SCHOOL_OPTS = [['', '未設定'], ['中学', '中学'], ['高校', '高校']];
  const GRADE_OPTS = [['', '—'], ['1', '1年'], ['2', '2年'], ['3', '3年']];
  function renderStudents() {
    $('sd-panel').hidden = !SD.loaded;
    if (!SD.loaded) return;
    const q = $('sd-q').value.trim().toLowerCase(), fs = $('sd-school').value, fg = $('sd-grade').value, fc = normCls($('sd-cls').value);
    const list = SD.list.map(eff)
      .filter((r) => (!q || (r.name || '').toLowerCase().includes(q)) && (!fs || r.school === fs) && (!fg || String(r.grade) === fg) && (!fc || normCls(r.cls) === fc))
      .sort(cmpRec);
    if (!SD.list.length) { $('sd-list').innerHTML = '<div class="empty">保存された生徒はまだいません。個別判定で「判定を保存」を押すと、ここに並びます。</div>'; return; }
    if (!list.length) { $('sd-list').innerHTML = '<div class="empty">条件に合う生徒がいません。</div>'; return; }
    const bulk = `<div class="bulk"><b>表示中の${list.length}人にまとめて設定</b>
      校種 <select id="bulk-school">${optHtml([['', '変えない'], ['中学', '中学'], ['高校', '高校']], '')}</select>
      学年 <select id="bulk-grade">${optHtml([['', '変えない'], ['1', '1年'], ['2', '2年'], ['3', '3年']], '')}</select>
      組 <input id="bulk-cls" type="text" class="sm" maxlength="4" placeholder="変えない" autocomplete="off">
      <button class="ghost" data-act="bulk">設定する</button>
      ${list.some((r) => MEMO_RE.test(r.memo || '')) ? '<button class="ghost" data-act="from-memo">メモ（例：高校1年2組24番）から所属を読み取る</button>' : ''}</div>`;
    $('sd-list').innerHTML = `<div class="editbar" id="sd-bar"></div>${bulk}<p class="small" style="margin:6px 0">${list.length}件（校種・学年・組・番号の順）。校種・学年・組・番号・氏名・メモは、そのまま書き換えられます（メモを空にすると削除）。</p><div class="scroll"><table class="res edit"><thead><tr><th>校種</th><th>学年</th><th>組</th><th>番号</th><th>氏名</th><th>出発日</th><th>帰国日</th><th>判定</th><th>メモ</th><th>更新</th><th></th></tr></thead><tbody>` +
      list.map((r) => `<tr data-id="${esc(r.id)}" class="${SD.edits[r.id] ? 'dirty' : ''}${SD.justId === r.id ? ' just' : ''}">
        <td><select data-f="school">${optHtml(SCHOOL_OPTS, r.school)}</select></td>
        <td><select data-f="grade">${optHtml(GRADE_OPTS, r.grade)}</select></td>
        <td><input data-f="cls" class="sm" type="text" maxlength="4" value="${esc(r.cls || '')}" autocomplete="off"></td>
        <td><input data-f="num" class="sm" type="text" inputmode="numeric" maxlength="3" value="${esc(r.num || '')}" autocomplete="off"></td>
        <td><input data-f="name" class="nm" type="text" value="${esc(r.name)}" autocomplete="off"></td>
        <td>${esc(r.dep)}</td><td>${esc(r.ret)}</td><td class="t">${esc(sdLabel(r))}</td><td><input data-f="memo" class="memo" type="text" maxlength="60" value="${esc(r.memo || '')}" autocomplete="off"></td><td>${esc((r.updated || '').slice(0, 10))}</td>
        <td style="white-space:nowrap"><button class="ghost" data-open="${esc(r.id)}">開く</button> <button class="ghost danger" data-del="${esc(r.id)}">削除</button></td></tr>`).join('') + '</tbody></table></div>';
    updateBar();
  }
  function visibleRows() {
    const q = $('sd-q').value.trim().toLowerCase(), fs = $('sd-school').value, fg = $('sd-grade').value, fc = normCls($('sd-cls').value);
    return SD.list.map(eff).filter((r) => (!q || (r.name || '').toLowerCase().includes(q)) && (!fs || r.school === fs) && (!fg || String(r.grade) === fg) && (!fc || normCls(r.cls) === fc));
  }
  function updateBar() {
    const bar = $('sd-bar'); if (!bar) return;
    const n = Object.keys(SD.edits).length;
    bar.classList.toggle('on', n > 0);
    bar.innerHTML = n ? `<span>変更が${n}件あります（まだ保存されていません）</span><button data-act="save-edits">まとめて保存</button><button class="ghost" data-act="undo-edits">変更を取り消す</button>` : '';
  }
  function setEdit(id, patch) {
    const base = SD.list.find((x) => x.id === id); if (!base) return;
    const cur = { ...(SD.edits[id] || {}), ...patch };
    const same = EDIT_KEYS.every((k) => String(cur[k] === undefined ? (base[k] == null ? '' : base[k]) : cur[k]) === String(base[k] == null ? '' : base[k]));
    if (same) delete SD.edits[id]; else SD.edits[id] = cur;
  }
  async function saveEdits() {
    const ids = Object.keys(SD.edits), clean = {};
    for (const id of ids) {
      const base = SD.list.find((x) => x.id === id), e = { ...base, ...SD.edits[id] };
      const name = String(e.name || '').trim();
      if (!name) { sdMsg('氏名が空の行があります。入力してから保存してください', true); return; }
      clean[id] = { school: e.school || '', grade: normGrade(e.grade), cls: normCls(e.cls), num: normNum(e.num), name, ...(SD.edits[id].memo !== undefined ? { memo: SD.edits[id].memo } : {}) };
    }
    sdMsg('保存中…');
    try {
      await sdMutate((list) => list.map((r) => (clean[r.id] ? { ...r, ...clean[r.id], updated: new Date().toISOString() } : r)), `${ids.length}件の所属・氏名を更新`);
      SD.edits = {}; renderStudents(); sdMsg(`${ids.length}件を保存しました`);
    } catch (err) { sdMsg(err.message, true); }
  }
  window.addEventListener('beforeunload', (e) => { if (Object.keys(SD.edits).length) { e.preventDefault(); e.returnValue = ''; } });
  /* 並び順：中学→高校、学年、組、番号、氏名 */
  function cmpRec(a, b) {
    const ord = { 中学: 0, 高校: 1 };
    const so = (ord[a.school] === undefined ? 9 : ord[a.school]) - (ord[b.school] === undefined ? 9 : ord[b.school]); if (so) return so;
    const g = (+a.grade || 9) - (+b.grade || 9); if (g) return g;
    const c = String(a.cls || '￿').localeCompare(String(b.cls || '￿'), 'ja', { numeric: true }); if (c) return c;
    const n = (+a.num || 9999) - (+b.num || 9999); if (n) return n;
    return String(a.name).localeCompare(String(b.name), 'ja');
  }
  $('sd-list').addEventListener('input', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const tr = e.target.closest('tr'); setEdit(tr.dataset.id, { [f]: e.target.value });
    tr.classList.toggle('dirty', !!SD.edits[tr.dataset.id]); updateBar();
  });
  $('sd-connect').addEventListener('click', sdConnect);
  ['sd-q', 'sd-school', 'sd-grade', 'sd-cls'].forEach((id) => $(id).addEventListener('input', renderStudents));
  $('sd-list').addEventListener('click', async (e) => {
    const o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]'), act = e.target.closest('[data-act]');
    if (act) {
      if (act.dataset.act === 'save-edits') await saveEdits();
      if (act.dataset.act === 'undo-edits') { SD.edits = {}; renderStudents(); sdMsg('変更を取り消しました'); }
      if (act.dataset.act === 'from-memo') {
        let n = 0;
        visibleRows().forEach((r) => {
          const m = String(r.memo || '').match(MEMO_RE); if (!m) return;
          setEdit(r.id, { school: m[1] || '高校', grade: normGrade(m[2]), cls: normCls(m[3]), num: m[4] ? normNum(m[4]) : '', memo: '' }); n++;
        });
        renderStudents();
        sdMsg(n ? `${n}人分を表に反映しました（メモの内容は所属欄へ移します）。確かめて「まとめて保存」を押してください` : '読み取れるメモがありませんでした', !n);
      }
      if (act.dataset.act === 'bulk') {
        const sc = $('bulk-school').value, gr = $('bulk-grade').value, cl = normCls($('bulk-cls').value);
        if (!sc && !gr && !cl) { sdMsg('まとめて設定する項目（校種・学年・組）を選んでください', true); return; }
        const q = $('sd-q').value.trim().toLowerCase(), fs = $('sd-school').value, fg = $('sd-grade').value, fc = normCls($('sd-cls').value);
        SD.list.map(eff).filter((r) => (!q || (r.name || '').toLowerCase().includes(q)) && (!fs || r.school === fs) && (!fg || String(r.grade) === fg) && (!fc || normCls(r.cls) === fc))
          .forEach((r) => setEdit(r.id, { ...(sc ? { school: sc } : {}), ...(gr ? { grade: gr } : {}), ...(cl ? { cls: cl } : {}) }));
        renderStudents(); sdMsg('表に反映しました。内容を確かめて「まとめて保存」を押してください');
      }
      return;
    }
    if (o) {
      const r0 = SD.list.find((x) => x.id === o.dataset.open); if (!r0) return; const r = eff(r0);
      $('f-name').value = r.name; $('f-dep').value = r.dep; $('f-ret').value = r.ret; $('f-exam').value = r.exam || 'auto';
      $('f-school').value = r.school || '高校'; $('f-grade').value = r.grade ? String(r.grade) : '1'; $('f-cls').value = r.cls || ''; $('f-num').value = r.num || ''; $('f-memo').value = r.memo || '';
      state.pick = r.pick || null; state.currentId = r.id; renderSingle(); setTab('single'); window.scrollTo(0, 0);
      $('save-msg').style.color = 'var(--sub)'; $('save-msg').textContent = `「${r.name}」を開いています。保存すると上書きされます。`;
    }
    if (d) {
      const r = SD.list.find((x) => x.id === d.dataset.del); if (!r || !confirm(`「${r.name}」を一覧から削除します。よろしいですか？`)) return;
      try { await sdMutate((list) => list.filter((x) => x.id !== r.id), `${r.name} を削除`); delete SD.edits[r.id]; renderStudents(); sdMsg('削除しました'); }
      catch (err) { sdMsg(err.message, true); }
    }
  });
  $('sd-csv').addEventListener('click', () => {
    const lines = ['校種,学年,組,番号,氏名,出発日,帰国日,判定,更新日,メモ'].concat([...SD.list].sort(cmpRec).map((r) => [r.school || '', r.grade || '', r.cls || '', r.num || '', r.name, r.dep, r.ret, sdLabel(r), (r.updated || '').slice(0, 10), r.memo || ''].map(q).join(',')));
    download('留学生_保存一覧.csv', lines.join('\n') + '\n');
  });
  $('f-clear').addEventListener('click', () => {
    ['f-name', 'f-num', 'f-memo', 'f-dep', 'f-ret'].forEach((id) => { $(id).value = ''; });   // 校種・学年・組は残す（同じクラスを続けて入力できる）
    $('f-exam').value = 'auto'; state.pick = null; state.currentId = null; $('save-msg').textContent = ''; renderSingle();
  });
  (function initSd() {
    const c = ghConf(), g = guessRepo();
    $('sd-owner').value = c.owner || g.owner; $('sd-repo').value = c.dataRepo || 'study-abroad-gpa_data';
    $('sd-token').placeholder = c.token ? '（保存済み。変えるときだけ入力）' : 'github_pat_…';
  })();

  renderSingle(); renderRef(); renderCal();
  fetchShared().then((o) => {
    sharedCals = o;
    if (o && !hasDraft) { cals = JSON.parse(JSON.stringify(o)); calYear = null; renderCal(); renderSingle(); }
    syncStatus();
  });
})();
