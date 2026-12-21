/* 体験版：サーバーとの通信を、書き出し済みのデータでの応答に置き換える。
   入力内容はどこにも送信・保存しない（保存するのは「どの枠が埋まったか」だけ。タブを閉じると消える） */
(function () {
  'use strict';
  var D = window.TAIKEN, SKEY = 'taiken-booked';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymdJst(addDays) {
    var d = new Date(Date.now() + 9 * 3600e3 + (addDays || 0) * 86400e3);
    return parseInt('' + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()), 10);
  }
  // 動作確認用：?plus=30 を付けると、30日後に開いたときの表示になる
  var plus = parseInt((/[?&]plus=(\d{1,3})/.exec(location.search) || [0, 0])[1], 10);
  var last = D.lastDay, today = ymdJst(plus), tomorrow = ymdJst(plus + 1);
  // データの範囲より前・後に開いた場合も、画面が空にならないようにする
  if (tomorrow < D.firstDay || today >= last) { today = D.firstDay - 1; tomorrow = D.firstDay; }

  function load() { try { return JSON.parse(sessionStorage.getItem(SKEY)) || {}; } catch (e) { return {}; } }
  function save(v) { try { sessionStorage.setItem(SKEY, JSON.stringify(v)); } catch (e) {} }
  window.taikenReset = function () { save({}); location.href = location.pathname; };

  function minutes(s) { return parseInt(s.hour, 10) * 60 + parseInt(s.min, 10); }

  // 予約が入った枠を、本物のサーバーと同じ規則で埋める（開始時刻から所要時間ぶんの残数を1つ減らす）
  function apply(cal) {
    var booked = load()[D.accountKey] || [];
    if (Array.isArray(cal.bookedServices)) cal.bookedServices = {};
    booked.forEach(function (b) {
      var list = cal.schedule[b.ymd]; if (!list) return;
      list.forEach(function (s) {
        var m = minutes(s);
        if (m >= b.start && m < b.start + b.time) s.remainder = String(Math.max(0, parseInt(s.remainder, 10) - 1));
        if (m === b.start) s.bookingCount = String(parseInt(s.bookingCount, 10) + 1);
      });
      var hm = '' + Math.floor(b.start / 60) + pad(b.start % 60), day = cal.bookedServices[b.ymd] = cal.bookedServices[b.ymd] || {};
      var svc = day[hm] = day[hm] || {}, e = svc[b.course] = svc[b.course] || { count: 0, maximumDurationTime: b.time, durationTimes: [] };
      e.count++; e.durationTimes.push(b.time);
    });
    return cal;
  }
  function calendar(year, month) {
    var src = D.months[parseInt(year, 10) + '-' + parseInt(month, 10)];
    if (!src) return null;
    var cal = JSON.parse(JSON.stringify(src));
    cal.date.today = today; cal.date.maxDeadlineDay = tomorrow; cal.schedule_start_day = tomorrow;
    cal.date.timestamp = String(Math.floor(Date.now() / 1000));
    Object.keys(cal.schedule).forEach(function (k) { if (parseInt(k, 10) < tomorrow) cal.schedule[k] = []; });
    return apply(cal);
  }
  function findSlot(cal, key) {
    for (var k in cal.schedule) for (var i = 0; i < cal.schedule[k].length; i++) if (cal.schedule[k][i].key == key) return cal.schedule[k][i];
    return null;
  }
  function book(p) {
    var cal = calendar(p.year, p.month), slot = cal && findSlot(cal, p.timeKey);
    var course = reservation_info.courseList.filter(function (c) { return c.key == p.courseKey; })[0];
    if (!slot || !course) return { status: 'error', message: '見本のデータが見つかりませんでした。ページを開き直してください。' };
    var start = minutes(slot), time = parseInt(course.time, 10);
    var full = cal.schedule[slot.ymd].some(function (s) { var m = minutes(s); return m >= start && m < start + time && (parseInt(s.remainder, 10) < 1 || s.stop === 'true'); });
    if (full) return { status: 'error', message: 'スケジュール内の残りの枠に問題があります。' };
    var all = load(); (all[D.accountKey] = all[D.accountKey] || []).push({ ymd: slot.ymd, start: start, time: time, course: course.key }); save(all);
    var r = calendar(p.year, p.month);
    r.status = 'success'; r.automaticApprove = false; r.userInformationValues = []; r.applicantCount = 1; r.lastID = 1; r.sendVisitor = null; r.sendControl = true; r.selectedOptions = [];
    r.services = JSON.parse(p.selectedCourseList); r.response_user = { user_id: null, user_login: null };
    return r;
  }

  // プラグイン本体の通信部品（XMLHttp.js）の代わり
  window.Booking_App_XMLHttp = function (url, data, webApp, callback) {
    var res;
    if (data.mode === 'booking_package_getReservationData') res = calendar(data.year, data.month) || calendar(String(last).slice(0, 4), String(last).slice(4, 6));
    else if (data.mode === 'sendBooking') res = book(data);
    else res = { status: 'error', message: 'この操作は見本では動きません。' };
    setTimeout(function () { callback(res); }, 250);
  };

  reservation_info.year = String(today).slice(0, 4); reservation_info.month = String(parseInt(String(today).slice(4, 6), 10)); reservation_info.day = String(parseInt(String(today).slice(6), 10));
  reservation_info.today = String(today);
  // 「◯月のカレンダーを開く」は、過ぎた月を指さないように進める（室内のお席の時期＝4月まで）
  var fuyu = document.getElementById('fuyu'), w = ymdJst(plus + 10), wm = Math.floor(w / 100) % 100, wy = Math.floor(w / 10000);
  if (fuyu && wy === 2027 && wm >= 2 && wm <= 4) { fuyu.href = 'index.html?m=2027-0' + wm + '#yoyaku-calendar'; fuyu.textContent = wm + '月のカレンダーを開く'; }
  var q = /[?&]m=(\d{4})-(\d{1,2})/.exec(location.search);
  if (q && D.months[q[1] + '-' + parseInt(q[2], 10)]) { reservation_info.year = q[1]; reservation_info.month = String(parseInt(q[2], 10)); reservation_info.day = '1'; }
})();
