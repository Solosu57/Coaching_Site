/**
 * 教練總覽：每次有學員送出回報就自動更新「教練總覽」分頁。
 * 也可以在 Apps Script 編輯器選 refreshOverview → 執行，手動更新。
 *
 * 課表文字可以按週寫，例如「第1週 2×8｜第2週 3×8」：
 * 網站和總覽只會顯示這週對應的那一段（以學員的開始日期算第幾週）。
 */
const OVERVIEW_SHEET = '教練總覽';
const WDZ_ = ['一', '二', '三', '四', '五', '六', '日'];
const SWAP_RE_ = /^【做週([一二三四五六日])的課】\s*/;

/* ----- 日期（全部用 yyyy-MM-dd 字串，以 UTC 計算避免時區誤差） ----- */
function ms_(s) { const p = String(s).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function str_(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
function addDays_(s, n) { return str_(ms_(s) + n * 864e5); }
function dow_(s) { const g = new Date(ms_(s)).getUTCDay(); return g === 0 ? 7 : g; }
function monday_(s) { return addDays_(s, 1 - dow_(s)); }
function md_(s) { const p = String(s).split('-'); return Number(p[1]) + '/' + Number(p[2]); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

/** 第幾週：開始日期那週的週一算第 1 週。 */
function weekNo_(startDate, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate))) return 1;
  return Math.max(1, Math.floor((ms_(monday_(date)) - ms_(monday_(startDate))) / (7 * 864e5)) + 1);
}

/** 「第1週 2×8｜第2週 3×8」→ 依週數取對應的一段；沒有週標記就原樣回傳。 */
function pickWeek_(text, week) {
  const s = String(text == null ? '' : text);
  if (s.indexOf('｜') < 0 || !/第\s*\d+\s*週/.test(s)) return s;
  let best = null, bestN = -1, first = null;
  s.split('｜').forEach(function (p) {
    const m = /^\s*第\s*(\d+)\s*週\s*(.*)$/.exec(p);
    if (!m) return;
    const n = Number(m[1]);
    if (first === null) first = m[2].trim();
    if (n <= week && n > bestN) { bestN = n; best = m[2].trim(); }
  });
  return best !== null ? best : (first !== null ? first : s);
}

function statusKey_(v) {
  for (const k in STATUS_ZH) if (v === STATUS_ZH[k] || v === k) return k;
  return '';
}

function refreshOverview() { refreshOverview_(); return 'done'; }

function refreshOverview_() {
  const ss = ss_();
  const today = today_(), mon = monday_(today), sun = addDays_(mon, 6);
  const students = table_('Students').rows.filter(function (s) { return truthy_(s.active); });
  const programs = table_('Programs').rows, days = table_('Days').rows, exs = table_('Exercises').rows;
  const checks = table_('Checkins').rows.map(function (c) {
    const notes = String(c.notes || ''), m = SWAP_RE_.exec(notes);
    return {
      email: String(c.email).trim().toLowerCase(), date: String(c.date), status: statusKey_(c.status),
      planDay: m ? WDZ_.indexOf(m[1]) + 1 : dow_(c.date), notes: m ? notes.replace(SWAP_RE_, '') : notes,
      weight: c.weight === '' ? null : Number(c.weight), fatigue: c.fatigue === '' ? null : Number(c.fatigue),
      sleep: c.sleep === '' ? null : Number(c.sleep), runKm: c.runKm === '' ? 0 : Number(c.runKm) || 0,
      runPace: String(c.runPace || ''), runTime: String(c.runTime || ''), liftsText: String(c.liftsText || ''),
      runStatus: String(c.runStatus || ''), liftStatus: String(c.liftStatus || '')
    };
  });
  const avg = function (a) { a = a.filter(function (x) { return x != null && isFinite(x); }); return a.length ? a.reduce(function (p, q) { return p + q; }, 0) / a.length : null; };
  const f1 = function (n) { return n == null ? '—' : (Math.round(n * 10) / 10).toFixed(1); };

  const summary = [], grids = [];
  students.forEach(function (st) {
    const email = String(st.email).trim().toLowerCase(), pid = String(st.programId);
    const prog = programs.find(function (p) { return String(p.programId) === pid; }) || {};
    const week = weekNo_(st.startDate, today);
    const dayRow = function (d) { return days.find(function (x) { return String(x.programId) === pid && Number(x.day) === d; }) || {}; };
    const exFor = function (d) { return exs.filter(function (x) { return String(x.programId) === pid && Number(x.day) === d; }).sort(function (a, b) { return a.order - b.order; }); };
    const title = function (d, w) { return pickWeek_(dayRow(d).titleZh || '', w) || (exFor(d).length ? '' : '休息'); };
    const train = [1, 2, 3, 4, 5, 6, 7].filter(function (d) { return exFor(d).length; });
    const mine = checks.filter(function (c) { return c.email === email; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    const wk = mine.filter(function (c) { return c.date >= mon && c.date <= sun; });
    const done = wk.filter(function (c) { return c.status === 'done' || c.status === 'partial'; }).length;
    const km = wk.reduce(function (p, c) { return p + c.runKm; }, 0);
    const w7 = avg(mine.filter(function (c) { return c.date > addDays_(today, -7) && c.date <= today; }).map(function (c) { return c.weight; }));
    const fat = avg(wk.map(function (c) { return c.fatigue; })), slp = avg(wk.map(function (c) { return c.sleep; }));
    const last = mine[0] ? mine[0].date : '';

    // 需要注意
    const flags = [];
    // 課表按週寫到第幾週（沒寫「第N週」的課表不檢查）
    let maxWeek = 0;
    days.concat(exs).filter(function (x) { return String(x.programId) === pid; }).forEach(function (x) {
      Object.keys(x).forEach(function (k) { String(x[k]).replace(/第\s*(\d+)\s*週/g, function (_, n) { maxWeek = Math.max(maxWeek, Number(n)); return _; }); });
    });
    if (maxWeek && week > maxWeek) flags.push('課表該更新了（只排到第 ' + maxWeek + ' 週）');
    else if (maxWeek && week === maxWeek) flags.push('下週課表還沒排');
    const missed = train.filter(function (d) { const ds = addDays_(mon, d - 1); return ds < today && !wk.some(function (c) { return c.date === ds; }); }).length;
    if (missed >= 2) flags.push('本週 ' + missed + ' 天未回報');
    if (wk.some(function (c) { return c.fatigue >= 8; })) flags.push('疲勞 ≥ 8');
    if (slp != null && slp < 6.5) flags.push('睡眠偏少');
    if (last && ms_(today) - ms_(last) >= 3 * 864e5) flags.push(md_(last) + ' 後沒回報');
    if (!last) flags.push('還沒有任何回報');
    if (typeof getProfile_ === 'function' && sheet_('Profiles') && !getProfile_(email)) flags.push('還沒填學員資料');

    // 每日明細
    const rows = [];
    for (let d = 1; d <= 7; d++) {
      const ds = addDays_(mon, d - 1), c = wk.find(function (x) { return x.date === ds; });
      const did = c && c.planDay !== d ? '週' + WDZ_[c.planDay - 1] + '的課：' + title(c.planDay, week) : '';
      const st2 = c ? ((c.runStatus || c.liftStatus) ? '跑步' + (c.runStatus || '—') + '・重訓' + (c.liftStatus || '—') : (STATUS_ZH[c.status] || '已回報')) : (ds >= today ? '' : (exFor(d).length ? '未回報' : '—'));
      rows.push(['週' + WDZ_[d - 1], md_(ds), title(d, week), did, st2,
        c && c.weight != null ? c.weight : '', c && c.fatigue != null ? c.fatigue : '', c && c.sleep != null ? c.sleep : '',
        c && c.runKm ? c.runKm + ' km' + (c.runTime ? '、' + c.runTime : '') + (c.runPace ? ' @' + c.runPace : '') : '', c ? c.liftsText : '', c ? c.notes : '']);
    }
    grids.push({ name: st.name || email, rows: rows });

    // 給 Claude 的摘要
    const L = [];
    const showDays = prog.showDate ? Math.ceil((ms_(prog.showDate) - ms_(today)) / 864e5) : null;
    L.push('【' + (st.name || email) + '｜' + (prog.titleZh || pid) + '｜第 ' + week + ' 週（' + md_(mon) + '–' + md_(sun) + '）' +
      (prog.showDate ? '｜' + (prog.showZh || '比賽') + ' ' + prog.showDate + '，還有 ' + showDays + ' 天' : '') + '】');
    if (st.notes) L.push('備註：' + st.notes);
    const pf = typeof getProfile_ === 'function' ? getProfile_(email) : null;
    if (pf) {
      const lab = { gender: '性別', birthYear: '出生年', height: '身高 cm', bodyWeight: '體重 kg', experience: '訓練經歷', injuries: '傷病', pb5k: '5K', pb10k: '10K', pbHalf: '半馬', pbFull: '全馬', easyPace: '輕鬆跑配速', weeklyKm: '週跑量 km', strength: '重訓經驗', availability: '可訓練時間', goal: '目標', other: '其他' };
      L.push('學員資料：' + Object.keys(lab).filter(function (k) { return pf[k]; }).map(function (k) { return lab[k] + ' ' + pf[k]; }).join('；'));
    } else L.push('學員資料：尚未填寫');
    L.push('本週：' + train.length + ' 天完成 ' + done + ' 天，跑量 ' + f1(km) + ' km，7 天平均體重 ' + f1(w7) + ' kg，平均疲勞 ' + f1(fat) + '，平均睡眠 ' + f1(slp) + ' 小時');
    L.push('');
    L.push('本週課表與實際：');
    rows.forEach(function (r, i) {
      const d = i + 1;
      const plan = exFor(d).map(function (x) { return x.nameZh + ' ' + pickWeek_(x.setsZh, week); }).join('、');
      L.push(r[0] + ' ' + r[1] + '｜' + r[2] + (plan ? '（' + plan + '）' : '') + '｜' + (r[4] || '—') +
        (r[3] ? '｜' + r[3] : '') + (r[5] !== '' ? '｜體重 ' + r[5] : '') + (r[6] !== '' ? '｜疲勞 ' + r[6] : '') +
        (r[7] !== '' ? '｜睡眠 ' + r[7] : '') + (r[8] ? '｜跑步 ' + r[8] : '') + (r[9] ? '｜動作 ' + r[9] : '') + (r[10] ? '｜心得：' + r[10] : ''));
    });
    L.push('');
    L.push('近 4 週：');
    for (let k = 3; k >= 0; k--) {
      const m0 = addDays_(mon, -7 * k), m1 = addDays_(m0, 6);
      const ww = mine.filter(function (c) { return c.date >= m0 && c.date <= m1; });
      if (!ww.length && k > 0) continue;
      L.push('第 ' + weekNo_(st.startDate, m0) + ' 週（' + md_(m0) + '）：' + train.length + ' 天完成 ' + ww.filter(function (c) { return c.status === 'done' || c.status === 'partial'; }).length + ' 天' +
        '，跑量 ' + f1(ww.reduce(function (p, c) { return p + c.runKm; }, 0)) + ' km，平均體重 ' + f1(avg(ww.map(function (c) { return c.weight; }))) +
        '，平均疲勞 ' + f1(avg(ww.map(function (c) { return c.fatigue; }))) + '，平均睡眠 ' + f1(avg(ww.map(function (c) { return c.sleep; }))));
    }

    summary.push([st.name || email, prog.titleZh || pid, '第 ' + week + ' 週', train.length + ' 天完成 ' + done + ' 天', f1(km),
      f1(w7), f1(fat), f1(slp), last ? md_(last) : '—', flags.join('、') || '正常', L.join('\n')]);
  });

  // ----- 寫進分頁 -----
  let sh = ss.getSheetByName(OVERVIEW_SHEET);
  if (!sh) { sh = ss.insertSheet(OVERVIEW_SHEET, 0); }
  sh.clear();
  const W = 11;
  const head = ['學員', '課表', '週數', '本週完成', '跑量 km', '7 天平均體重', '平均疲勞', '平均睡眠', '最後回報', '需要注意', '給 Claude 的摘要（選這格 → 複製 → 貼給 Claude）'];
  sh.getRange(1, 1).setValue('教練總覽 · 本週 ' + md_(mon) + '–' + md_(sun) + ' · 更新於 ' + Utilities.formatDate(new Date(), TZ, 'M/d HH:mm'))
    .setFontWeight('bold').setFontSize(13);
  sh.getRange(3, 1, 1, W).setValues([head]).setFontWeight('bold').setBackground('#E8D9C1').setFontColor('#3A2F22');
  let r = 4;
  if (summary.length) {
    sh.getRange(r, 1, summary.length, W).setNumberFormat('@').setValues(summary.map(function (row) { return row.map(String); })).setVerticalAlignment('top');
    sh.getRange(r, W, summary.length, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
    sh.setRowHeightsForced(r, summary.length, 28);
    summary.forEach(function (s, i) { if (s[9] !== '正常') sh.getRange(r + i, 10).setFontColor('#B3261E').setFontWeight('bold'); });
    r += summary.length;
  }
  r += 1;
  const gh = ['星期', '日期', '預定課表', '對調', '狀況', '體重', '疲勞', '睡眠', '跑步', '動作紀錄', '心得'];
  grids.forEach(function (g) {
    sh.getRange(r, 1).setValue(g.name + ' · 本週每日').setFontWeight('bold').setFontSize(12);
    r++;
    sh.getRange(r, 1, 1, W).setValues([gh]).setFontWeight('bold').setBackground('#F1EADF').setFontColor('#3A2F22');
    r++;
    sh.getRange(r, 1, 7, W).setNumberFormat('@').setValues(g.rows.map(function (row) { return row.map(String); })).setVerticalAlignment('top').setWrap(true);
    g.rows.forEach(function (row, i) {
      if (row[4] === '未回報') sh.getRange(r + i, 5).setFontColor('#B3261E');
      if (row[1] === md_(today)) sh.getRange(r + i, 1, 1, W).setBackground('#FBF6EE');
    });
    r += 8;
  });
  sh.setFrozenRows(3);
  [70, 140, 150, 110, 70, 80, 60, 60, 100, 220, 320].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  return summary.length;
}
