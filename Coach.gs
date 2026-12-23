/**
 * 教練後台：每週報告、回饋草稿、發布回饋。只有 COACH_EMAILS 的帳號能呼叫。
 * 需要 Overview.gs 的日期小工具（ms_、addDays_、monday_、weekNo_、pickWeek_…）。
 */
const PAIN_RE_ = /痛|受傷|不舒服|拉傷|扭到|發炎|麻木|頭暈|生病|感冒|發燒/;

function loadCtx_() {
  const profiles = {};
  if (sheet_('Profiles')) table_('Profiles').rows.forEach(function (r) { profiles[String(r.email).trim().toLowerCase()] = r; });
  const fb = {};
  table_('Feedback').rows.forEach(function (r) {
    const k = String(r.email).trim().toLowerCase() + '|' + String(r.week);
    fb[k] = { text: String(r.textZh || r.text || ''), publish: truthy_(r.publish), row: r._row };
  });
  return {
    students: table_('Students').rows.filter(function (s) { return truthy_(s.active) && String(s.email).trim(); }),
    programs: table_('Programs').rows, days: table_('Days').rows, exs: table_('Exercises').rows,
    checks: table_('Checkins').rows.map(function (c) {
      const notes = String(c.notes || ''), m = SWAP_RE_.exec(notes);
      let lifts = []; try { lifts = c.lifts ? JSON.parse(c.lifts) : []; } catch (e) { lifts = []; }
      const n = function (v) { return v === '' || v == null || !isFinite(Number(v)) ? null : Number(v); };
      const part = function (v) { for (const k in PART_ZH) if (v === PART_ZH[k] || v === k) return k; return ''; };
      return {
        email: String(c.email).trim().toLowerCase(), date: String(c.date), status: statusKey_(c.status),
        runStatus: part(c.runStatus), liftStatus: part(c.liftStatus),
        planDay: m ? WDZ_.indexOf(m[1]) + 1 : dow_(c.date), notes: m ? notes.replace(SWAP_RE_, '') : notes,
        weight: n(c.weight), fatigue: n(c.fatigue), sleep: n(c.sleep), runKm: n(c.runKm) || 0,
        runPace: String(c.runPace || ''), runTime: String(c.runTime || ''), liftsText: String(c.liftsText || ''), lifts: lifts
      };
    }),
    profiles: profiles, feedback: fb,
    reminded: (function () { const o = {}; if (sheet_('Reminders')) table_('Reminders').rows.forEach(function (r) { o[String(r.email).trim().toLowerCase() + '|' + String(r.date)] = 1; }); return o; })()
  };
}

function avg_(a) { a = a.filter(function (x) { return x != null && isFinite(x); }); return a.length ? a.reduce(function (p, q) { return p + q; }, 0) / a.length : null; }
function r1_(n) { return n == null ? null : Math.round(n * 10) / 10; }

function weekReport_(st, mon, today, ctx) {
  const email = String(st.email).trim().toLowerCase(), pid = String(st.programId), sun = addDays_(mon, 6);
  const prog = ctx.programs.find(function (p) { return String(p.programId) === pid; }) || {};
  const week = weekNo_(st.startDate, mon);
  const dayRow = function (d) { return ctx.days.find(function (x) { return String(x.programId) === pid && Number(x.day) === d; }) || {}; };
  const exFor = function (d) { return ctx.exs.filter(function (x) { return String(x.programId) === pid && Number(x.day) === d; }).sort(function (a, b) { return a.order - b.order; }); };
  let maxWeek = 0;
  ctx.days.concat(ctx.exs).filter(function (x) { return String(x.programId) === pid; }).forEach(function (x) {
    Object.keys(x).forEach(function (k) { String(x[k]).replace(/第\s*(\d+)\s*週/g, function (_, n) { maxWeek = Math.max(maxWeek, Number(n)); return _; }); });
  });
  const mine = ctx.checks.filter(function (c) { return c.email === email; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  const wk = mine.filter(function (c) { return c.date >= mon && c.date <= sun; });
  const train = [1, 2, 3, 4, 5, 6, 7].filter(function (d) { return exFor(d).length; });
  const title = function (d) { return pickWeek_(dayRow(d).titleZh || '', week) || (exFor(d).length ? '' : '休息'); };

  const days = [];
  for (let d = 1; d <= 7; d++) {
    const date = addDays_(mon, d - 1), c = wk.find(function (x) { return x.date === date; }) || null;
    let state;
    if (c && c.status !== 'todo') state = c.status === 'done' ? 'done' : c.status === 'partial' ? 'partial' : 'rest';
    else if (c) state = date < today ? (exFor(d).length ? 'missed' : 'off') : 'todo';
    else if (date > today) state = 'future';
    else if (date === today) state = 'today';
    else state = exFor(d).length ? 'missed' : 'off';
    days.push({
      d: d, date: date, title: title(d), train: exFor(d).length > 0, state: state, reminded: (!c || c.status === 'todo') && !!ctx.reminded[email + '|' + date],
      plan: exFor(d).map(function (x) { return { name: x.nameZh, sets: pickWeek_(x.setsZh, week) }; }),
      c: c ? { status: c.status, runStatus: c.runStatus, liftStatus: c.liftStatus, weight: c.weight, fatigue: c.fatigue, sleep: c.sleep, runKm: c.runKm, runPace: c.runPace, runTime: c.runTime, liftsText: c.liftsText, notes: c.notes, swapTo: c.planDay !== d ? c.planDay : 0, swapTitle: c.planDay !== d ? title(c.planDay) : '' } : null
    });
  }
  const end = sun < today ? sun : today;
  const done = wk.filter(function (c) { return c.status === 'done' || c.status === 'partial'; }).length;
  const full = wk.filter(function (c) { return c.status === 'done'; }).length;
  const km = wk.reduce(function (p, c) { return p + c.runKm; }, 0);
  const w7 = avg_(mine.filter(function (c) { return c.date > addDays_(end, -7) && c.date <= end; }).map(function (c) { return c.weight; }));
  const wPrev = avg_(mine.filter(function (c) { return c.date > addDays_(end, -14) && c.date <= addDays_(end, -7); }).map(function (c) { return c.weight; }));
  const fats = wk.map(function (c) { return c.fatigue; }).filter(function (x) { return x != null; });
  const fat = avg_(fats), maxFat = fats.length ? Math.max.apply(null, fats) : null, slp = avg_(wk.map(function (c) { return c.sleep; }));
  const missedDays = days.filter(function (x) { return x.state === 'missed'; }).map(function (x) { return x.d; });
  const last = mine[0] ? mine[0].date : '';
  const painNotes = wk.filter(function (c) { return PAIN_RE_.test(c.notes); }).map(function (c) { return { date: c.date, text: c.notes }; });

  // 動作進步：這週的最好重量 vs 前 3 週最好重量
  const prevFrom = addDays_(mon, -21), best = {}, prevBest = {};
  mine.forEach(function (c) {
    (c.lifts || []).forEach(function (l) {
      if (l.kg == null || l.kg === '') return;
      const k = String(l.ex).split(' · ')[1] || l.ex, kg = Number(l.kg);
      if (c.date >= mon && c.date <= sun) best[k] = Math.max(best[k] || 0, kg);
      else if (c.date >= prevFrom && c.date < mon) prevBest[k] = Math.max(prevBest[k] || 0, kg);
    });
  });
  const prs = Object.keys(best).filter(function (k) { return prevBest[k] && best[k] > prevBest[k]; }).map(function (k) { return { name: k, from: prevBest[k], to: best[k] }; });

  const flags = [];
  const pastTrain = days.filter(function (x) { return x.train && x.date < today; }).length;
  if (missedDays.length >= 2) flags.push(missedDays.length + ' 天沒回報');
  if (maxFat != null && maxFat >= 8) flags.push('疲勞最高 ' + maxFat);
  else if (fat != null && fat >= 7) flags.push('疲勞平均 ' + r1_(fat));
  if (slp != null && slp < 6.5) flags.push('睡眠平均 ' + r1_(slp) + ' 小時');
  if (painNotes.length) flags.push('心得提到不舒服');
  if (!last) flags.push('還沒有任何回報');
  else if (ms_(today) - ms_(last) >= 3 * 864e5 && sun >= today) flags.push(md_(last) + ' 後沒回報');
  if (!ctx.profiles[email]) flags.push('還沒填學員資料');
  if (maxWeek && week > maxWeek) flags.push('課表該更新了');
  else if (maxWeek && week === maxWeek) flags.push('下週課表還沒排');
  const care = missedDays.length >= 2 || (maxFat != null && maxFat >= 8) || (fat != null && fat >= 7) || (slp != null && slp < 6.5) || painNotes.length > 0 || !last || (pastTrain >= 3 && done / pastTrain < 0.5);

  const pf = ctx.profiles[email];
  const report = {
    name: st.name || email, email: email, programId: pid, programTitle: prog.titleZh || pid, week: week, maxWeek: maxWeek,
    showDate: prog.showDate || '', showZh: prog.showZh || '', daysToShow: prog.showDate ? Math.ceil((ms_(prog.showDate) - ms_(today)) / 864e5) : null,
    days: days, done: done, full: full, train: train.length, km: r1_(km), w7: r1_(w7), wPrev: r1_(wPrev), fat: r1_(fat), maxFat: maxFat, slp: r1_(slp),
    due: days.filter(function (x) { return x.train && (x.date < today || x.c); }).length, weekOver: sun <= today,
    missedDays: missedDays, painNotes: painNotes, prs: prs, last: last, flags: flags, care: care,
    swaps: wk.filter(function (c) { return c.planDay !== dow_(c.date); }).length,
    profile: pf ? { pbHalf: pf.pbHalf || '', pbFull: pf.pbFull || '', injuries: pf.injuries || '', goal: pf.goal || '' } : null,
    feedback: ctx.feedback[email + '|' + mon] || null
  };
  report.draft = draftFeedback_(report, mon, today);
  report.variants = draftVariants_(report, mon, today);
  report.summary = claudeSummary_(report, st, mon);
  return report;
}

/** 照 Solo 的口吻組一段回饋草稿（規則版；之後可換成 AI）。 */
function draftFeedback_(r, mon, today) {
  const L = [], first = String(r.name).replace(/（.*?）|\(.*?\)/g, '');
  const sunPassed = addDays_(mon, 6) <= today;
  const due = r.weekOver ? r.train : Math.max(r.due, r.done), ratio = due ? r.done / due : 1;
  const cnt = (r.weekOver ? '這週 ' : '這週到目前 ') + due + ' 天完成 ' + r.done + ' 天';
  const wdNames = function (arr) { return arr.map(function (d) { return '週' + WDZ_[d - 1]; }).join('、'); };

  // 開場
  if (!r.last || r.done === 0) L.push(first + '，這週都沒看到你的回報，還好嗎？是太忙還是身體不舒服？練了沒回報也跟我說一聲，我才知道怎麼幫你調。');
  else if (r.weekOver && r.full >= r.train && r.train) L.push(first + '，這週課表全部完成，很穩 👍');
  else if (!r.weekOver && ratio >= 1) L.push(first + '，' + cnt + '，進度都有跟上 👍');
  else if (ratio >= 0.7) L.push(first + '，' + cnt + '，整體很不錯。');
  else if (ratio >= 0.4) L.push(first + '，' + cnt + '，有幾天沒練到，沒關係，我們一起把節奏抓回來。');
  else L.push(first + '，' + cnt + '，是不是最近比較忙或比較累？跟我說一下狀況，課表可以一起調。');

  // 關心
  if (r.painNotes.length) {
    const t = r.painNotes[0].text.replace(/\s+/g, ' ');
    L.push('你' + md_(r.painNotes[0].date) + '提到「' + (t.length > 24 ? t.slice(0, 24) + '…' : t) + '」，現在還好嗎？如果還會痛，那個動作先降重量或先跳過，跟我說位置，我幫你換動作。');
  }
  if (r.maxFat != null && r.maxFat >= 8) L.push('這週疲勞最高到 ' + r.maxFat + ' 分，身體在跟你講話，下週我會把強度稍微收一點，睡眠和吃飯顧好。');
  else if (r.fat != null && r.fat >= 7) L.push('這週疲勞平均 ' + r.fat + '，偏高，下週輕鬆跑記得真的放輕鬆，不要跑快。');
  if (r.slp != null && r.slp < 6.5) L.push('睡眠平均只有 ' + r.slp + ' 小時，恢復會跟不上，能早點睡就早點睡，這比多練一堂還重要。');
  if (r.last && r.missedDays.length >= 2 && r.done > 0) L.push(wdNames(r.missedDays) + '沒看到回報，如果有練只是忘了填，記得補一下；沒練的話也沒關係，跟我說原因就好。');

  // 鼓勵
  r.prs.slice(0, 2).forEach(function (p) { L.push(p.name + '從 ' + p.from + ' kg 進步到 ' + p.to + ' kg，讚 💪'); });
  if (r.km >= 20 && r.done) L.push('這週跑了 ' + r.km + ' km，量有跟上。');
  if (r.swaps) L.push('有自己對調課表很好，這樣安排很彈性，照這樣做就對了。');
  if (r.w7 != null && r.wPrev != null && Math.abs(r.w7 - r.wPrev) >= 0.3) L.push('7 天平均體重 ' + r.wPrev + ' → ' + r.w7 + ' kg。');

  // 結尾
  if (r.daysToShow != null && r.daysToShow > 0 && r.daysToShow <= 60) L.push('距離' + (r.showZh || '比賽') + '還有 ' + r.daysToShow + ' 天，下週繼續照課表，有問題隨時問我！');
  else L.push(sunPassed ? '下週繼續照課表，有問題隨時問我！' : '這週剩下的課照表練，有問題隨時問我！');
  return L.join('\n');
}

/** 其他版本的回饋草稿（簡短、鼓勵、重點提醒、關心詢問）。 */
function draftVariants_(r, mon, today) {
  const first = String(r.name).replace(/（.*?）|\(.*?\)/g, '');
  const due = r.weekOver ? r.train : Math.max(r.due, r.done);
  const cnt = (r.weekOver ? '這週 ' : '這週到目前 ') + due + ' 天完成 ' + r.done + ' 天';
  const none = !r.last || r.done === 0;
  const notes = [];
  r.days.forEach(function (x) { if (x.c && x.c.notes) { const t = String(x.c.notes).replace(/^【做週.的課】\s*/, '').replace(/\s+/g, ' ').trim(); if (t) notes.push({ d: x.d, text: t.length > 24 ? t.slice(0, 24) + '…' : t }); } });
  const lastNote = notes.length ? notes[notes.length - 1] : null;
  const wd = function (d) { return '週' + WDZ_[d - 1]; };
  const upcoming = r.days.filter(function (x) { return x.date > today && x.train; });
  const nextHard = upcoming.find(function (x) { return /節奏|間歇|模擬|肌力|Tempo/i.test(x.title); });
  const nextLong = upcoming.find(function (x) { return /輕鬆跑/.test(x.title); });
  const end = r.daysToShow != null && r.daysToShow > 0 && r.daysToShow <= 60 ? '距離' + (r.showZh || '比賽') + '還有 ' + r.daysToShow + ' 天，加油！' : '加油，有問題隨時問我！';

  // 簡短
  let shortT;
  if (none) shortT = first + '，這週還沒看到你的回報，練了記得填一下，有狀況也跟我說 🙏';
  else {
    let key = '';
    if (r.painNotes.length) key = '你提到身體有不舒服，還會痛就先降重量，跟我說位置。';
    else if (r.maxFat != null && r.maxFat >= 8) key = '疲勞有點高，這幾天睡飽一點。';
    else if (r.missedDays.length) key = wd(r.missedDays[0]) + '記得補回報。';
    else if (r.prs.length) key = r.prs[0].name + '進步到 ' + r.prs[0].to + ' kg，讚 💪';
    shortT = first + '，' + cnt + '，' + (key || '節奏很好，照課表繼續 👍');
  }

  // 鼓勵
  const E = [];
  if (none) E.push(first + '，這週先不用有壓力，能練就練，練完花一分鐘回報就好，我們一步一步來 💪');
  else {
    E.push(first + '，' + cnt + '，願意排時間練就已經贏一半了 👏');
    r.prs.slice(0, 2).forEach(function (p) { E.push(p.name + '從 ' + p.from + ' kg 到 ' + p.to + ' kg，這就是有在累積的證明。'); });
    if (r.km >= 10) E.push('這週已經跑了 ' + r.km + ' km，量有慢慢堆起來。');
    if (r.swaps) E.push('時間卡住會自己換課，這個彈性很重要，長期能練下去比哪天練什麼更關鍵。');
    if (r.fat != null && r.fat <= 5) E.push('疲勞控制得不錯，代表身體有跟上。');
    E.push(end);
  }

  // 重點提醒（條列）
  const P = [first + '，這週幾個重點：'];
  if (none) P.push('・練完當天記得回報，沒練也可以填「休息」');
  if (r.missedDays.length) P.push('・' + r.missedDays.map(wd).join('、') + '還沒回報，有練記得補');
  if (r.painNotes.length) P.push('・有不舒服的動作先降重量或跳過，跟我說哪裡');
  if (r.maxFat != null && r.maxFat >= 8 || r.fat != null && r.fat >= 7) P.push('・疲勞偏高，輕鬆跑真的放慢（自覺 3–5 分），能多睡就多睡');
  if (r.slp != null && r.slp < 6.5) P.push('・睡眠平均 ' + r.slp + ' 小時，恢復會跟不上，先把睡眠顧好');
  if (nextHard) P.push('・' + wd(nextHard.d) + '「' + nextHard.title + '」是這週的重點課，前一天早點休息');
  if (nextLong && nextLong !== nextHard) P.push('・' + wd(nextLong.d) + '「' + nextLong.title + '」用感覺跑，可以邊跑邊講話的強度');
  if (P.length === 1) P.push('・照課表繼續，每次練完記得回報');
  P.push(end);

  // 關心詢問
  const Q = [first + '，想問你幾件事，方便我調整課表：'];
  if (lastNote) Q.push('・你' + wd(lastNote.d) + '寫「' + lastNote.text + '」，現在感覺怎麼樣？');
  if (r.swaps) Q.push('・這週有換課，是時間不好排嗎？如果某幾天固定不方便，我可以直接把課表調過去。');
  if (r.missedDays.length) Q.push('・' + r.missedDays.map(wd).join('、') + '是有練沒填，還是那天沒辦法練？');
  if (r.maxFat != null && r.maxFat >= 7) Q.push('・疲勞到 ' + r.maxFat + ' 分那天，是工作累還是練完累？');
  if (r.slp != null && r.slp < 7) Q.push('・最近睡得比較少，是工作關係嗎？');
  if (Q.length === 1) Q.push('・這週強度感覺怎麼樣？太輕、剛好、還是太重？', '・有沒有哪個動作做起來怪怪的，或不確定動作對不對？');
  Q.push('回我一下就好，謝謝 🙏');

  return [
    { key: 'short', label: '簡短', text: shortT },
    { key: 'cheer', label: '鼓勵', text: E.join('\n') },
    { key: 'points', label: '重點提醒', text: P.join('\n') },
    { key: 'ask', label: '關心詢問', text: Q.join('\n') }
  ];
}

const CLAUDE_PROMPT_ = [
  '請你當我的助理教練，幫我寫這週要給學員的回饋。',
  '',
  '我是 Solo（Solo大乾哥），跑步、HYROX、健身教練。回饋會直接發給學員，請用我的口吻：繁體中文、像 LINE 聊天的口語，親切但專業，不說教，150～250 字，最多 1～2 個 emoji。',
  '',
  '回饋的寫法：',
  '1. 先具體肯定他做到的事（引用資料裡的數字或他寫的心得）。',
  '2. 挑 1～2 個最需要注意的地方，說明為什麼（例如換課、疲勞、睡眠、重量、配速、心得裡提到的身體感受）。',
  '3. 給這週剩下幾天或下週的具體建議：哪一天、做什麼、強度怎麼抓。',
  '4. 有傷病史或提到不舒服時，提醒安全做法，不要做醫療診斷。',
  '5. 最後一句鼓勵。',
  '',
  '規則：只用下面資料裡有的數字，不要編造。資料看不出來的事，不要寫進回饋，改成在最後另外列「想問學員的問題」。',
  '',
  '回饋下面，請再用 3 點以內告訴我（教練）：從這週資料看，課表或重量有沒有要調整的地方，理由是什麼。',
  '',
  '—— 以下是這週的資料 ——'
].join('\n');

function claudeSummary_(r, st, mon) {
  const L = [CLAUDE_PROMPT_];
  const td = today_();
  if (td >= mon && td <= addDays_(mon, 6)) L.push('今天是 ' + md_(td) + '（週' + WDZ_[dow_(td) - 1] + '），這週還沒結束，今天之後的課還沒到。');
  L.push('【' + r.name + '｜' + r.programTitle + '｜第 ' + r.week + ' 週（' + md_(mon) + '–' + md_(addDays_(mon, 6)) + '）' + (r.showDate ? '｜' + (r.showZh || '比賽') + ' ' + r.showDate + '，還有 ' + r.daysToShow + ' 天' : '') + '】');
  if (st.notes) L.push('備註：' + st.notes);
  if (r.profile) L.push('學員資料：半馬 ' + (r.profile.pbHalf || '—') + '、全馬 ' + (r.profile.pbFull || '—') + '、傷病 ' + (r.profile.injuries || '—') + '、目標 ' + (r.profile.goal || '—'));
  const dueTxt = !r.weekOver && r.due < r.train ? '（到今天該練 ' + r.due + ' 天）' : '';
  const doneDays = {}; r.days.forEach(function (x) { if (x.c && (x.c.status === 'done' || x.c.status === 'partial')) doneDays[x.c.swapTo || x.d] = 1; });
  const swapLines = r.days.filter(function (x) { return x.c && x.c.swapTo; }).map(function (x) {
    const own = r.days[x.d - 1];
    return '週' + WDZ_[x.d - 1] + '做了週' + WDZ_[x.c.swapTo - 1] + '的課' + (own.train && !doneDays[x.d] ? '，週' + WDZ_[x.d - 1] + '原本的「' + own.title + '」這週還沒看到做' : '');
  });
  L.push('本週：' + r.train + ' 天完成 ' + r.done + ' 天' + dueTxt + '，跑量 ' + r.km + ' km，7 天平均體重 ' + (r.w7 == null ? '—' : r.w7) + ' kg，平均疲勞 ' + (r.fat == null ? '—' : r.fat) + '，平均睡眠 ' + (r.slp == null ? '—' : r.slp));
  if (swapLines.length) L.push('換課：' + swapLines.join('；'));
  L.push('');
  r.days.forEach(function (x) {
    const c = x.c, st2 = c ? (c.runStatus || c.liftStatus ? '跑步' + (PART_ZH[c.runStatus] || '—') + '・重訓' + (PART_ZH[c.liftStatus] || '—') : STATUS_ZH[c.status] || '已回報') : ({ missed: '未回報', future: '—', today: '今天', off: '休息日' })[x.state];
    L.push('週' + WDZ_[x.d - 1] + ' ' + md_(x.date) + '｜' + x.title + (x.plan.length ? '（' + x.plan.map(function (p) { return p.name + ' ' + p.sets; }).join('、') + '）' : '') + '｜' + st2 +
      (c && c.swapTo ? '｜做週' + WDZ_[c.swapTo - 1] + '的課' : '') + (c && c.weight != null ? '｜體重 ' + c.weight : '') + (c && c.fatigue != null ? '｜疲勞 ' + c.fatigue : '') +
      (c && c.sleep != null ? '｜睡眠 ' + c.sleep : '') + (c && c.runKm ? '｜跑步 ' + c.runKm + ' km' + (c.runTime ? '、' + c.runTime : '') + (c.runPace ? ' @' + c.runPace : '') : '') + (c && c.liftsText ? '｜動作 ' + c.liftsText : '') + (c && c.notes ? '｜心得：' + c.notes : ''));
  });
  return L.join('\n');
}

function coachWeek_(monIn) {
  const today = today_();
  const mon = /^\d{4}-\d{2}-\d{2}$/.test(String(monIn || '')) ? monday_(String(monIn)) : monday_(today);
  const ctx = loadCtx_();
  const reports = ctx.students.map(function (st) { return weekReport_(st, mon, today, ctx); });
  reports.sort(function (a, b) { return (b.care - a.care) || (a.name < b.name ? -1 : 1); });
  return { week: mon, today: today, reports: reports };
}

function coachFeedback_(p) {
  const email = String(p.email || '').trim().toLowerCase(), week = String(p.week || '');
  if (!email || !/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new Error('bad_feedback');
  if (!table_('Students').rows.some(function (s) { return String(s.email).trim().toLowerCase() === email; })) throw new Error('no_student');
  const text = text_(p.text, 3000), publish = !!p.publish;
  let notify = false;
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const t = table_('Feedback');
    const ex = t.rows.find(function (r) { return String(r.email).trim().toLowerCase() === email && String(r.week) === week; });
    const wasPub = ex && (ex.publish === true || String(ex.publish).toUpperCase() === 'TRUE');
    notify = publish && text && (!wasPub || String(ex.textZh) !== text);
    const rec = { email: email, week: week, textZh: text, textEn: '', publish: publish };
    const row = ex ? ex._row : Math.max(1, t.rows.filter(function (r) { return String(r.email).trim(); }).reduce(function (m, r) { return Math.max(m, r._row); }, 1)) + 1;
    t.head.forEach(function (k, j) {
      if (!k || rec[k] === undefined) return;
      const cell = t.sh.getRange(row, j + 1);
      if (k === 'publish') cell.setValue(publish); else { cell.setNumberFormat('@'); cell.setValue(String(rec[k])); }
    });
  } finally { lock.releaseLock(); }
  let mailed = false, mailError = '';
  if (notify) { try { sendFeedbackMail_(email, text); mailed = true; } catch (e) { mailError = String(e && e.message || e); } }
  return { saved: true, publish: publish, mailed: mailed, mailError: mailError };
}
