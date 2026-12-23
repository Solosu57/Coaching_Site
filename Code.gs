/**
 * 教練回報系統：Google Apps Script 後端
 * Coaching check-in backend (Google Apps Script)
 *
 * 1. 在 Google 試算表裡：擴充功能 → Apps Script，把這整份貼上。
 * 2. 把下面的 CLIENT_ID 換成你在 Google Cloud 建立的 OAuth 用戶端 ID。
 * 3. 部署 → 新增部署作業 → 網頁應用程式；執行身分：我；存取權：所有人。
 *
 * 學員用 Google 帳號登入網站，這裡驗證登入憑證，
 * 只有 Students 分頁裡 active = TRUE 的 email 可以使用，
 * 每個人只會拿到、也只能寫入自己的資料。
 */
/** 試算表 ID：網址 /spreadsheets/d/ 和 /edit 中間那一段。 */
const SHEET_ID = '1Vtc-u3EAwPI77TxvC_lahvdryRIa03bDVgbWIjvIZEs';
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

/** 教練帳號：可以看教練後台、寫回饋。 */
const COACH_EMAILS = ['wuchien57@gmail.com'];

const CLIENT_ID = '154166892882-v9e9pc30e1jv24b5fc1vacc4nes31401.apps.googleusercontent.com';
const TZ = 'Asia/Taipei';

/* ===== 試算表的中文分頁名稱與欄位名稱（程式內部用英文代號） ===== */
const SCHEMA = {
  Students: ['學員名單', { email: 'Google 帳號', name: '名字', programId: '課表代號', active: '啟用', startDate: '開始日期', notes: '備註' }],
  Programs: ['課表設定', { programId: '課表代號', titleZh: '課表名稱', titleEn: '課表名稱（英）', showDate: '比賽日期', showZh: '比賽名稱', showEn: '比賽名稱（英）', stageZh: '首頁階段', stageEn: '首頁階段（英）', phaseZh: '階段說明', phaseEn: '階段說明（英）', posingZh: 'Posing 說明', posingEn: 'Posing 說明（英）' }],
  Days: ['每日安排', { programId: '課表代號', day: '星期幾', titleZh: '標題', titleEn: '標題（英）', introZh: '說明', introEn: '說明（英）', noteZh: '提醒', noteEn: '提醒（英）', posing: '練 Posing' }],
  Exercises: ['動作', { programId: '課表代號', day: '星期幾', order: '順序', nameZh: '動作名稱', nameEn: '動作名稱（英）', setsZh: '組數次數', setsEn: '組數次數（英）', whyZh: '為什麼', whyEn: '為什麼（英）', howZh: '怎麼做', howEn: '怎麼做（英）', progressZh: '進步目標', progressEn: '進步目標（英）', video: '示範影片', log: '要回報重量' }],
  Videos: ['Posing 影片', { programId: '課表代號', section: '分類', title: '影片標題', by: '作者', url: '連結' }],
  Checkins: ['每日回報', { email: '學員帳號', date: '日期', status: '完成狀況', runStatus: '跑步狀況', liftStatus: '重訓狀況', weight: '體重 kg', fatigue: '疲勞 1-10', sleep: '睡眠小時', cycle: '生理期第幾天', runKm: '跑步 km', runPace: '配速', runTime: '跑步時間', liftsText: '動作紀錄', lifts: '動作紀錄（系統用，勿改）', notes: '心得', savedAt: '送出時間' }],
  Profiles: ['學員資料', { email: '學員帳號', updatedAt: '填寫時間', gender: '性別', birthYear: '出生年', height: '身高 cm', bodyWeight: '體重 kg', experience: '訓練經歷', injuries: '傷病或身體狀況', pb5k: '5K 成績', pb10k: '10K 成績', pbHalf: '半馬成績', pbFull: '全馬成績', easyPace: '輕鬆跑配速', weeklyKm: '目前週跑量 km', strength: '重訓經驗', availability: '可訓練時間', goal: '目標', other: '其他想讓教練知道的' }],
  Reminders: ['回報提醒', { email: '學員帳號', date: '日期', createdAt: '建立時間' }],
  Feedback: ['每週回饋', { email: '學員帳號', week: '該週週一', textZh: '回饋內容', textEn: '回饋內容（英）', publish: '給學員看' }]
};
const STATUS_ZH = { done: '完成', partial: '部分完成', todo: '還沒練', rest: '休息' };
const PART_ZH = { done: '完成', partial: '部分完成', none: '未做' };
const PROFILE_KEYS = ['gender', 'birthYear', 'height', 'bodyWeight', 'experience', 'injuries', 'pb5k', 'pb10k', 'pbHalf', 'pbFull', 'easyPace', 'weeklyKm', 'strength', 'availability', 'goal', 'other'];

function sheet_(key) {
  const ss = ss_();
  return ss.getSheetByName(SCHEMA[key][0]) || ss.getSheetByName(key);
}
/** 欄位名稱（中文或英文）→ 程式代號 */
function keyOf_(key, header) {
  const map = SCHEMA[key][1];
  for (const k in map) if (map[k] === header) return k;
  return header;
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const email = verifyToken_(req.token);
    const isCoach = COACH_EMAILS.indexOf(email) >= 0;
    if (String(req.action).indexOf('coach') === 0) {
      if (!isCoach) throw new Error('forbidden');
      if (req.action === 'coachWeek') out = coachWeek_(req.week);
      else if (req.action === 'coachFeedback') out = coachFeedback_(req.feedback || {});
      else if (req.action === 'coachRemind') out = coachRemind_(req.remind || {});
      else throw new Error('bad_action');
      out.ok = true;
      return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
    }
    const student = findStudent_(email);
    if (!student && !(isCoach && req.action === 'bootstrap')) throw new Error('not_enrolled');
    if (req.action === 'bootstrap') { out = student ? bootstrap_(student) : { student: null }; out.coach = isCoach; }
    else if (req.action === 'save') out = saveCheckin_(student, req.checkin || {});
    else if (req.action === 'profile') out = saveProfile_(student, req.profile || {});
    else throw new Error('bad_action');
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'coaching-checkin' }))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 驗證 Google 登入憑證，回傳 email。 */
function verifyToken_(token) {
  if (!token) throw new Error('no_token');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('bad_token');
  const t = JSON.parse(res.getContentText());
  if (t.aud !== CLIENT_ID) throw new Error('bad_audience');
  if (String(t.email_verified) !== 'true') throw new Error('unverified_email');
  if (Number(t.exp) * 1000 < Date.now()) throw new Error('expired');
  return String(t.email).trim().toLowerCase();
}

/** 讀一個分頁，回傳物件陣列（第一列是欄位名稱）。 */
function table_(name) {
  const sh = sheet_(name);
  if (!sh) throw new Error('missing_sheet_' + name);
  const values = sh.getDataRange().getValues();
  const head = values.shift().map(h => keyOf_(name, String(h).trim()));
  const rows = values
    .map((r, i) => { const o = { _row: i + 2 }; head.forEach((k, j) => { if (k) o[k] = clean_(r[j]); }); return o; })
    .filter(o => head.some(k => k && o[k] !== ''));
  return { sh, head, rows };
}

function clean_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return v;
}

function truthy_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function strip_(o) { const c = Object.assign({}, o); delete c._row; return c; }

function findStudent_(email) {
  return table_('Students').rows.find(s => String(s.email).trim().toLowerCase() === email && truthy_(s.active)) || null;
}

function bootstrap_(student) {
  const pid = String(student.programId);
  const email = String(student.email).trim().toLowerCase();
  const program = table_('Programs').rows.find(p => String(p.programId) === pid) || {};
  const days = table_('Days').rows.filter(d => String(d.programId) === pid).map(d => Object.assign(strip_(d), { posing: truthy_(d.posing) }));
  const exercises = table_('Exercises').rows.filter(x => String(x.programId) === pid)
    .map(x => Object.assign(strip_(x), { log: truthy_(x.log) }))
    .sort((a, b) => a.day - b.day || a.order - b.order);
  const videos = table_('Videos').rows.filter(v => String(v.programId) === pid).map(strip_);
  const checkins = table_('Checkins').rows
    .filter(c => String(c.email).trim().toLowerCase() === email)
    .map(c => {
      const o = strip_(c); delete o.email; delete o.savedAt; delete o.liftsText;
      for (const k in STATUS_ZH) if (o.status === STATUS_ZH[k]) o.status = k;
      for (const k in PART_ZH) { if (o.runStatus === PART_ZH[k]) o.runStatus = k; if (o.liftStatus === PART_ZH[k]) o.liftStatus = k; }
      try { o.lifts = o.lifts ? JSON.parse(o.lifts) : []; } catch (e) { o.lifts = []; }
      return o;
    })
    .sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 120);
  const fb = table_('Feedback').rows
    .filter(f => String(f.email).trim().toLowerCase() === email && truthy_(f.publish))
    .sort((a, b) => a.week < b.week ? 1 : -1)[0];
  return {
    student: { name: student.name, email: email, startDate: student.startDate || '' },
    program: strip_(program), days, exercises, videos, checkins,
    profile: getProfile_(email),
    reminders: getReminders_(email),
    feedback: fb ? { week: fb.week, textZh: fb.textZh || fb.text || '', textEn: fb.textEn || '' } : null
  };
}

function num_(v, lo, hi) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!isFinite(n) || n < lo || n > hi) return '';
  return n;
}
function text_(v, max) { return String(v == null ? '' : v).slice(0, max); }

function saveCheckin_(student, c) {
  const date = String(c.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('bad_date');
  const email = String(student.email).trim().toLowerCase();
  const lifts = Array.isArray(c.lifts) ? c.lifts.slice(0, 80).map(l => ({ ex: text_(l.ex, 80), set: num_(l.set, 1, 20), kg: num_(l.kg, 0, 400), reps: num_(l.reps, 0, 200) })) : [];
  const part = v => ['done', 'partial', 'none'].indexOf(v) >= 0 ? v : '';
  const runStatus = part(c.runStatus), liftStatus = part(c.liftStatus);
  let status = ['done', 'partial', 'todo', 'rest'].indexOf(c.status) >= 0 ? c.status : '';
  if (runStatus && liftStatus) status = runStatus === 'done' && liftStatus === 'done' ? 'done' : (runStatus === 'none' && liftStatus === 'none' ? 'todo' : 'partial');
  // 動作紀錄：同一個動作的每一組串在一起，例如「六角槓硬舉 60kg×8、65kg×8」
  const byEx = [];
  lifts.filter(l => l.kg !== '' || l.reps !== '').forEach(l => {
    let g = byEx.find(x => x.ex === l.ex); if (!g) { g = { ex: l.ex, sets: [] }; byEx.push(g); }
    g.sets.push((l.kg === '' ? '—' : l.kg + 'kg') + '×' + (l.reps === '' ? '—' : l.reps));
  });
  const liftsText = byEx.map(g => (String(g.ex).split(' · ')[1] || g.ex) + ' ' + g.sets.join('、')).join('；');
  const record = {
    email, date, status: STATUS_ZH[status] || '', runStatus: PART_ZH[runStatus] || '', liftStatus: PART_ZH[liftStatus] || '', liftsText,
    weight: num_(c.weight, 25, 200), fatigue: num_(c.fatigue, 1, 10), sleep: num_(c.sleep, 0, 16),
    cycle: num_(c.cycle, 1, 60), runKm: num_(c.runKm, 0, 60), runPace: text_(c.runPace, 12), runTime: text_(c.runTime, 12),
    lifts: JSON.stringify(lifts), notes: text_(c.notes, 1500),
    savedAt: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm')
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const t = table_('Checkins');
    const values = [t.head.map(k => record[k] !== undefined ? record[k] : '')];
    const existing = t.rows.find(r => String(r.email).trim().toLowerCase() === email && r.date === date);
    const row = existing ? existing._row : t.sh.getLastRow() + 1;
    const range = t.sh.getRange(row, 1, 1, t.head.length);
    range.setNumberFormat('@');
    range.setValues(values.map(r => r.map(String)));
  } finally {
    lock.releaseLock();
  }
  try { refreshOverview_(); } catch (e) { console.error(e); }
  return { saved: date };
}

/* ===== 學員資料（第一次登入填寫） ===== */
function profileSheet_() {
  let sh = sheet_('Profiles');
  if (!sh) {
    const m = SCHEMA.Profiles[1], keys = ['email', 'updatedAt'].concat(PROFILE_KEYS);
    sh = ss_().insertSheet(SCHEMA.Profiles[0]);
    sh.getRange(1, 1, 1, keys.length).setValues([keys.map(k => m[k])]).setFontWeight('bold').setBackground('#E8D9C1').setFontColor('#3A2F22');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, keys.length).setNumberFormat('@');
  }
  return sh;
}
function getProfile_(email) {
  if (!sheet_('Profiles')) return null;
  const row = table_('Profiles').rows.find(r => String(r.email).trim().toLowerCase() === email);
  if (!row) return null;
  const o = {}; PROFILE_KEYS.forEach(k => o[k] = row[k] == null ? '' : String(row[k])); o.updatedAt = row.updatedAt;
  return o;
}
function saveProfile_(student, p) {
  const email = String(student.email).trim().toLowerCase();
  profileSheet_();
  const rec = { email, updatedAt: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') };
  PROFILE_KEYS.forEach(k => rec[k] = text_(p[k], 300));
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const t = table_('Profiles');
    const ex = t.rows.find(r => String(r.email).trim().toLowerCase() === email);
    const row = ex ? ex._row : t.sh.getLastRow() + 1;
    const range = t.sh.getRange(row, 1, 1, t.head.length);
    range.setNumberFormat('@'); range.setValues([t.head.map(k => String(rec[k] !== undefined ? rec[k] : ''))]);
  } finally { lock.releaseLock(); }
  try { refreshOverview_(); } catch (e) { console.error(e); }
  return { profile: getProfile_(email) };
}

/** 一次性：替「每日回報」補上跑步狀況、重訓狀況兩欄，並建立「學員資料」分頁。 */
function migrateV2() {
  const sh = sheet_('Checkins');
  const head = () => sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => keyOf_('Checkins', String(h).trim()));
  [['liftStatus', '重訓狀況'], ['runStatus', '跑步狀況']].forEach(([k, label]) => {
    const h = head();
    if (h.indexOf(k) >= 0) return;
    const at = h.indexOf('status') + 1;
    sh.insertColumnAfter(at);
    sh.getRange(1, at + 1).setValue(label);
    sh.getRange(2, at + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  });
  if (head().indexOf('runTime') < 0) {
    const at = head().indexOf('runPace') + 1;
    sh.insertColumnAfter(at);
    sh.getRange(1, at + 1).setValue('跑步時間');
    sh.getRange(2, at + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  }
  profileSheet_();
  return head().join(',');
}

/* ===== 回報提醒（教練在後台按「提醒補回報」） ===== */
function reminderSheet_() {
  let sh = sheet_('Reminders');
  if (!sh) {
    const m = SCHEMA.Reminders[1], keys = ['email', 'date', 'createdAt'];
    sh = ss_().insertSheet(SCHEMA.Reminders[0]);
    sh.getRange(1, 1, 1, keys.length).setValues([keys.map(k => m[k])]).setFontWeight('bold').setBackground('#E8D9C1').setFontColor('#3A2F22');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, keys.length).setNumberFormat('@');
  }
  return sh;
}
/** 還沒補回報的提醒日期（最近 21 天內；那天已經有回報就自動消失）。 */
function getReminders_(email) {
  if (!sheet_('Reminders')) return [];
  const since = Utilities.formatDate(new Date(Date.now() - 21 * 864e5), TZ, 'yyyy-MM-dd');
  const done = {};
  table_('Checkins').rows.forEach(r => { if (String(r.email).trim().toLowerCase() === email && statusKey_(r.status) !== 'todo') done[String(r.date)] = 1; });
  const out = [];
  table_('Reminders').rows.forEach(r => {
    const d = String(r.date);
    if (String(r.email).trim().toLowerCase() === email && d >= since && !done[d] && out.indexOf(d) < 0) out.push(d);
  });
  return out.sort();
}
function coachRemind_(p) {
  const email = String(p.email || '').trim().toLowerCase(), date = String(p.date || '');
  if (!email || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('bad_remind');
  if (!table_('Students').rows.some(s => String(s.email).trim().toLowerCase() === email)) throw new Error('no_student');
  reminderSheet_();
  let isNew = false;
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const t = table_('Reminders');
    if (!t.rows.some(r => String(r.email).trim().toLowerCase() === email && String(r.date) === date)) {
      const row = t.rows.filter(r => String(r.email).trim()).reduce((m, r) => Math.max(m, r._row), 1) + 1;
      const rec = { email, date, createdAt: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') };
      const range = t.sh.getRange(row, 1, 1, t.head.length);
      range.setNumberFormat('@'); range.setValues([t.head.map(k => String(rec[k] !== undefined ? rec[k] : ''))]);
      isNew = true;
    }
  } finally { lock.releaseLock(); }
  let mailed = false, mailError = '';
  if (isNew) { try { sendReminderMail_(email, date); mailed = true; } catch (e) { mailError = String(e && e.message || e); } }
  return { reminded: date, mailed: mailed, mailError: mailError };
}

const SITE_URL = 'https://solosu57.github.io/Coaching_Site/';
/** 提醒信的內容（主旨、純文字、HTML）。另外拆出來方便預覽與測試。 */
function reminderMail_(email, date) {
  const st = table_('Students').rows.find(s => String(s.email).trim().toLowerCase() === email) || {};
  const name = String(st.name || '').trim();
  const d = dow_(date), wd = '一二三四五六日'.charAt(d - 1);
  const week = weekNo_(st.startDate, monday_(date));
  const day = table_('Days').rows.find(x => String(x.programId) === String(st.programId) && Number(x.day) === d) || {};
  const hasEx = table_('Exercises').rows.some(x => String(x.programId) === String(st.programId) && Number(x.day) === d);
  const title = pickWeek_(String(day.titleZh || ''), week) || (hasEx ? '訓練' : '休息日');
  const url = SITE_URL + '#log=' + date;
  const when = md_(date) + '（週' + wd + '）';
  const subject = '【Solo大乾哥】' + when + '的訓練還沒回報';
  const text = (name ? name + '，' : '') + '嗨！\n\n' + when + '「' + title + '」還沒看到你的回報。\n' +
    '有練、部分完成、或那天休息都可以，花一分鐘補一下，我才能照你的狀況調整下週課表。\n\n' +
    '點這裡直接補填：' + url + '\n\nSolo大乾哥';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html =
    '<div style="background:#F3EFE8;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,\'PingFang TC\',\'Noto Sans TC\',\'Microsoft JhengHei\',sans-serif">' +
    '<div style="max-width:440px;margin:0 auto;background:#FFFDF9;border-radius:18px;padding:26px 24px;color:#2E2A25">' +
    '<div style="font-size:13px;color:#8A8177;letter-spacing:.5px">Solo大乾哥 · 回報提醒</div>' +
    '<div style="font-size:21px;font-weight:600;margin:10px 0 16px">' + esc(name ? name + '，' : '') + '這天還沒回報喔</div>' +
    '<div style="background:#F6DDD5;border-radius:12px;padding:14px 16px;margin-bottom:16px">' +
    '<div style="font-size:13px;color:#7A3B2E">' + esc(when) + '</div>' +
    '<div style="font-size:17px;font-weight:600;color:#5A1C12;margin-top:2px">' + esc(title) + '</div></div>' +
    '<div style="font-size:15px;line-height:1.8">有練、部分完成、或那天休息都可以，花一分鐘補一下，我才能照你的狀況調整下週課表。</div>' +
    '<a href="' + esc(url) + '" style="display:block;text-align:center;background:#D9C3A0;color:#2E2A25;text-decoration:none;font-weight:600;font-size:16px;border-radius:999px;padding:14px 0;margin:22px 0 14px">打開網站補回報</a>' +
    '<div style="font-size:12.5px;color:#8A8177;line-height:1.7">按鈕會直接打開那天的回報表單。補完之後網站首頁的提醒會自動消失。</div>' +
    '<div style="font-size:14px;margin-top:18px">Solo大乾哥</div></div></div>';
  return { to: email, subject: subject, text: text, html: html };
}
/** 教練發布回饋時寄給學員的通知信。 */
function feedbackMail_(email, text) {
  const st = table_('Students').rows.find(s => String(s.email).trim().toLowerCase() === email) || {};
  const name = String(st.name || '').trim();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const subject = '【Solo大乾哥】給你的訓練回饋';
  const body = (name ? name + '，' : '') + '嗨！\n\n教練剛給你新的回饋：\n\n' + text + '\n\n打開網站看：' + SITE_URL + '\n\nSolo大乾哥';
  const html =
    '<div style="background:#F3EFE8;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,\'PingFang TC\',\'Noto Sans TC\',\'Microsoft JhengHei\',sans-serif">' +
    '<div style="max-width:440px;margin:0 auto;background:#FFFDF9;border-radius:18px;padding:26px 24px;color:#2E2A25">' +
    '<div style="font-size:13px;color:#8A8177;letter-spacing:.5px">Solo大乾哥 · 訓練回饋</div>' +
    '<div style="font-size:21px;font-weight:600;margin:10px 0 16px">' + esc(name ? name + '，' : '') + '教練給你新的回饋</div>' +
    '<div style="background:#F3EEE5;border-radius:12px;padding:16px;font-size:15px;line-height:1.85;white-space:pre-line">' + esc(text) + '</div>' +
    '<a href="' + esc(SITE_URL) + '" style="display:block;text-align:center;background:#D9C3A0;color:#2E2A25;text-decoration:none;font-weight:600;font-size:16px;border-radius:999px;padding:14px 0;margin:22px 0 14px">打開網站</a>' +
    '<div style="font-size:12.5px;color:#8A8177;line-height:1.7">有問題直接回這封信就會寄給教練。</div>' +
    '<div style="font-size:14px;margin-top:18px">Solo大乾哥</div></div></div>';
  return { to: email, subject: subject, text: body, html: html };
}
function sendFeedbackMail_(email, text) {
  const m = feedbackMail_(email, text);
  MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.text, htmlBody: m.html, name: 'Solo大乾哥', replyTo: COACH_EMAILS[0] });
}
function sendReminderMail_(email, date) {
  const m = reminderMail_(email, date);
  MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.text, htmlBody: m.html, name: 'Solo大乾哥', replyTo: COACH_EMAILS[0] });
}

