/* =========================================================
   CLASS DENT — الحجوزات والمدخلات اليومية
   تطبيق مستقل (نسخة جديدة) — البيانات محفوظة على الجهاز
   ========================================================= */
(function () {
  'use strict';

  var STORE_KEY = 'cd_bookings_v1';
  var SESSION_KEY = 'cd_session_v1';
  var APP_VERSION = '1.0.0';

  var DEFAULT_SERVICES = ['كشف', 'كشف أول مرة', 'حشو', 'حشو عصب', 'تنظيف أسنان', 'خلع', 'خلع جراحي', 'تركيبات ثابتة', 'تركيب متحرك', 'تقويم', 'زراعة', 'تبييض'];
  var DEFAULT_PAYMENTS = ['كاش', 'Visa', 'InstaPay', 'تحويل بنكي', 'فودافون كاش'];
  var DEFAULT_CLINIC_PHONE = '01009267472';
  var DEFAULT_ADDRESS = 'شارع الملك فيصل - محطة المساحة - أعلى مستشفى الجابري';

  var STATUS_LABEL = { booked: 'محجوز', attended: 'حضر', noshow: 'لم يحضر', cancelled: 'ملغي' };
  var WEEKDAYS = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  /* ---------------- state ---------------- */
  var state = null;
  var session = null;
  var ui = { tab: 'today', bookingFilter: 'today', search: '', entriesDate: null };

  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function defaultState() {
    var t = new Date().toISOString();
    return {
      version: 1,
      settings: {
        clinicName: 'CLASS DENT',
        clinicPhone: DEFAULT_CLINIC_PHONE,
        address: DEFAULT_ADDRESS,
        services: DEFAULT_SERVICES.slice(),
        doctors: [],
        paymentMethods: DEFAULT_PAYMENTS.slice(),
        employees: [
          { id: 'emp-reception', name: 'الاستقبال', role: 'staff', salt: '', hash: '', active: true, createdAt: t },
          { id: 'emp-manager', name: 'الإدارة', role: 'manager', salt: '', hash: '', active: true, createdAt: t }
        ],
        demo: false
      },
      bookings: [],
      entries: []
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) { state = defaultState(); save(); return; }
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.settings || !Array.isArray(parsed.bookings) || !Array.isArray(parsed.entries)) {
        state = defaultState(); save(); return;
      }
      state = parsed;
      // ضمان وجود الحقول الأساسية بعد أي تحديث
      state.settings.services = state.settings.services || DEFAULT_SERVICES.slice();
      state.settings.doctors = state.settings.doctors || [];
      state.settings.paymentMethods = state.settings.paymentMethods || DEFAULT_PAYMENTS.slice();
      state.settings.employees = state.settings.employees || [];
    } catch (e) {
      state = defaultState();
      save();
    }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('تعذر الحفظ على الجهاز: ' + e.message, true); }
  }

  function loadSession() {
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { session = null; }
    if (session && !findEmployee(session.employeeId)) session = null;
  }
  function saveSession() {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }

  function findEmployee(id) {
    for (var i = 0; i < state.settings.employees.length; i++) {
      if (state.settings.employees[i].id === id) return state.settings.employees[i];
    }
    return null;
  }
  function currentEmployee() { return session ? findEmployee(session.employeeId) : null; }
  function isManager() { var e = currentEmployee(); return !!(e && e.role === 'manager'); }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO(d) {
    var x = d || new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    var p = String(iso).split('-');
    if (p.length !== 3) return iso;
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function dmyFromISO(iso) {
    if (!iso) return '';
    var p = String(iso).split('-');
    if (p.length !== 3) return '';
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function isoFromDMY(str) {
    if (!str) return null;
    var m = String(str).replace(/[^0-9]/g, '');
    if (m.length !== 8) return null;
    var d = Number(m.slice(0, 2)), mo = Number(m.slice(2, 4)), y = Number(m.slice(4, 8));
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return y + '-' + pad2(mo) + '-' + pad2(d);
  }
  function maskDateInput(el) {
    if (!el || el._masked) return;
    el._masked = true;
    el.addEventListener('input', function () {
      var d = el.value.replace(/[^0-9]/g, '').slice(0, 8);
      var out = d.slice(0, 2);
      if (d.length > 2) out += '/' + d.slice(2, 4);
      if (d.length > 4) out += '/' + d.slice(4, 8);
      el.value = out;
    });
  }
  function weekdayOf(iso) {
    var p = String(iso).split('-');
    if (p.length !== 3) return '';
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return WEEKDAYS[d.getDay()] || '';
  }
  function addDaysISO(iso, n) {
    var p = iso.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    d.setDate(d.getDate() + n);
    return todayISO(d);
  }
  function fmtTime(t) {
    if (!t) return '';
    var p = String(t).split(':');
    if (p.length < 2) return t;
    var h = Number(p[0]), m = p[1];
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + m + ' ' + suffix;
  }
  function money(n) {
    var v = Number(n || 0);
    return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' جنيه';
  }
  function nowTime() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

  function toast(msg, isError) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' err' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }

  function djb2(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return 'x' + h.toString(16);
  }
  function makeSalt() {
    var a = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function hashPassword(password, salt) {
    var raw = salt + '::' + password;
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      });
    }
    return Promise.resolve(djb2(raw));
  }

  /* ---------------- login ---------------- */
  var loginSel = { employeeId: null, mode: 'password' };

  function renderLogin() {
    var body = document.getElementById('loginBody');
    var employees = state.settings.employees.filter(function (e) { return e.active; });

    if (!employees.length) {
      body.innerHTML = '<p class="empty">لا توجد حسابات. أعد تحميل التطبيق أو استرجع نسخة احتياطية.</p>';
      return;
    }
    if (!loginSel.employeeId) {
      loginSel.employeeId = employees[0].id;
    }
    var emp = findEmployee(loginSel.employeeId) || employees[0];
    var needsSetup = !emp.hash;

    var chips = employees.map(function (e) {
      var sel = e.id === loginSel.employeeId ? ' selected' : '';
      return '<button type="button" class="acc-chip' + sel + '" data-login-emp="' + esc(e.id) + '">' +
        '<span>' + esc(e.name) + '</span>' +
        '<small>' + (e.role === 'manager' ? 'إدارة' : 'موظفة') + '</small>' +
        '</button>';
    }).join('');

    var formHtml = needsSetup
      ? '<div class="field"><label>تعيين كلمة مرور للحساب (٤ خانات على الأقل) *</label>' +
        '<input type="password" id="loginPass" autocomplete="new-password" placeholder="كلمة مرور جديدة..."></div>' +
        '<div class="field"><label>تأكيد كلمة المرور *</label>' +
        '<input type="password" id="loginPass2" autocomplete="new-password" placeholder="أعد إدخال كلمة المرور..."></div>' +
        '<button class="btn" id="loginSubmit">حفظ كلمة المرور والدخول</button>'
      : '<div class="field"><label>كلمة مرور الحساب *</label>' +
        '<input type="password" id="loginPass" autocomplete="current-password" placeholder="أدخل كلمة المرور..."></div>' +
        '<button class="btn" id="loginSubmit">دخول</button>';

    body.innerHTML =
      '<div class="field"><label>اختر الحساب *</label><div class="chip-accounts">' + chips + '</div></div>' +
      formHtml +
      '<p class="hint">' + (needsSetup
        ? 'أول مرة للحساب: حدد كلمة مرور خاصة بك لحماية بيانات العيادة.'
        : 'كلمة المرور تُستخدم لتوثيق كل حجز أو مدخل باسمك.') + '</p>';

    Array.prototype.forEach.call(body.querySelectorAll('[data-login-emp]'), function (b) {
      b.addEventListener('click', function () {
        loginSel.employeeId = b.getAttribute('data-login-emp');
        renderLogin();
      });
    });

    var submit = document.getElementById('loginSubmit');
    submit.addEventListener('click', function () { doLogin(emp, needsSetup); });
    var pass = document.getElementById('loginPass');
    pass.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doLogin(emp, needsSetup); } });
  }

  function doLogin(emp, needsSetup) {
    var p1 = (document.getElementById('loginPass') || {}).value || '';
    var p2El = document.getElementById('loginPass2');
    if (!p1 || p1.length < 4) { toast('كلمة المرور ٤ خانات على الأقل', true); return; }
    if (needsSetup) {
      var p2 = (p2El || {}).value || '';
      if (p1 !== p2) { toast('كلمتا المرور غير متطابقتين', true); return; }
      var salt = makeSalt();
      hashPassword(p1, salt).then(function (h) {
        emp.salt = salt; emp.hash = h; save();
        startSession(emp);
      });
    } else {
      hashPassword(p1, emp.salt).then(function (h) {
        if (h !== emp.hash) { toast('كلمة المرور غير صحيحة', true); return; }
        startSession(emp);
      });
    }
  }

  function startSession(emp) {
    session = { employeeId: emp.id, at: Date.now() };
    saveSession();
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.remove('hidden');
    ui.tab = 'today';
    renderApp();
  }

  function lock() {
    session = null; saveSession();
    loginSel = { employeeId: null, mode: 'password' };
    document.getElementById('appScreen').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    renderLogin();
  }

  /* ---------------- app shell ---------------- */
  function renderApp() {
    var emp = currentEmployee();
    document.getElementById('userName').textContent = emp ? emp.name : '—';
    document.getElementById('userRole').textContent = emp && emp.role === 'manager' ? 'إدارة' : 'موظفة';
    Array.prototype.forEach.call(document.querySelectorAll('#tabbar button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === ui.tab);
    });
    var view = document.getElementById('view');
    if (ui.tab === 'today') view.innerHTML = viewToday();
    else if (ui.tab === 'bookings') view.innerHTML = viewBookings();
    else if (ui.tab === 'entries') view.innerHTML = viewEntries();
    else view.innerHTML = viewSettings();
    bindView();
    window.scrollTo(0, 0);
  }

  /* ---------------- today ---------------- */
  function todaysBookings() {
    var t = todayISO();
    return state.bookings.filter(function (b) { return b.date === t; })
      .sort(function (a, b) { return (a.time || '99:99').localeCompare(b.time || '99:99'); });
  }
  function entriesOn(iso) {
    return state.entries.filter(function (e) { return e.date === iso; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }
  function totals(list) {
    var inc = 0, exp = 0;
    list.forEach(function (e) { if (e.type === 'income') inc += Number(e.amount || 0); else exp += Number(e.amount || 0); });
    return { income: inc, expense: exp, net: inc - exp };
  }

  function viewToday() {
    var t = todayISO();
    var bks = todaysBookings();
    var ents = entriesOn(t);
    var tt = totals(ents);
    var attended = bks.filter(function (b) { return b.status === 'attended'; }).length;
    var waiting = bks.filter(function (b) { return b.status === 'booked'; }).length;

    var html = '';
    if (state.settings.demo) {
      html += '<div class="demo-banner"><span>دي بيانات تجريبية للتجربة — امسحها قبل الاستخدام الحقيقي.</span>' +
        '<button data-act="clear-demo">مسح</button></div>';
    }

    html += '<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
      '<div><div class="item-name">' + weekdayOf(t) + ' ' + fmtDate(t) + '</div>' +
      '<div class="item-sub">' + esc(currentEmployee() ? currentEmployee().name : '') + '</div></div>' +
      '<div style="display:flex;gap:8px">' +
      '<button class="btn small" data-act="new-booking">+ حجز</button>' +
      '<button class="btn small" data-act="new-entry" data-entry-type="income">+ تحصيل</button>' +
      '</div></div>';

    html += '<div class="stats">' +
      stat('حجوزات النهاردة', String(bks.length)) +
      stat('حضر', String(attended), 'ok') +
      stat('متوقع', String(waiting), 'gold') +
      stat('تحصيلات النهاردة', money(tt.income), 'ok') +
      stat('مصروفات النهاردة', money(tt.expense), 'danger') +
      stat('الصافي', money(tt.net), tt.net >= 0 ? 'gold' : 'danger') +
      '</div>';

    html += '<div class="section-title"><h3>حجوزات النهاردة</h3><span class="muted">' + bks.length + '</span></div>';
    html += bks.length ? '<div class="list">' + bks.map(bookingItem).join('') + '</div>'
      : '<div class="empty">لا يوجد حجوزات النهاردة</div>';

    html += '<div class="section-title"><h3>مدخلات النهاردة</h3><span class="muted">' + ents.length + '</span></div>';
    html += ents.length ? '<div class="list">' + ents.map(entryItem).join('') + '</div>'
      : '<div class="empty">لا يوجد تحصيل أو مصروف مسجل النهاردة</div>';

    return html;
  }
  function stat(k, v, cls) {
    return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v ' + (cls || '') + '">' + esc(v) + '</div></div>';
  }

  function bookingItem(b) {
    var actions = '';
    if (b.status === 'booked') {
      actions += '<button class="btn small" data-act="status" data-id="' + esc(b.id) + '" data-status="attended">حضر</button>';
      actions += '<button class="btn small" data-act="status" data-id="' + esc(b.id) + '" data-status="noshow">لم يحضر</button>';
    } else {
      actions += '<button class="btn small" data-act="status" data-id="' + esc(b.id) + '" data-status="booked">إرجاع لمحجوز</button>';
    }
    if (b.status !== 'cancelled') {
      actions += '<button class="btn small" data-act="status" data-id="' + esc(b.id) + '" data-status="cancelled">إلغاء</button>';
    }
    actions += '<button class="btn small" data-act="edit-booking" data-id="' + esc(b.id) + '">تعديل</button>';
    if (b.phone) actions += '<button class="btn small" data-act="wa" data-id="' + esc(b.id) + '">واتساب</button>';
    if (isManager()) actions += '<button class="btn small bad" data-act="del-booking" data-id="' + esc(b.id) + '">حذف</button>';

    return '<div class="item">' +
      '<div class="item-top"><div><div class="item-name">' + esc(b.patientName) + '</div>' +
      '<div class="item-sub">' + esc(b.service || 'بدون خدمة محددة') + (b.doctor ? ' — د. ' + esc(b.doctor) : '') + '</div></div>' +
      '<span class="pill ' + esc(b.status) + '">' + esc(STATUS_LABEL[b.status] || b.status) + '</span></div>' +
      '<div class="item-meta">' +
      '<span>' + fmtDate(b.date) + (b.time ? ' — ' + fmtTime(b.time) : '') + '</span>' +
      '<span>' + (b.kind === 'followup' ? 'متابعة' : 'جديد') + '</span>' +
      (b.phone ? '<span dir="ltr">' + esc(b.phone) + '</span>' : '') +
      '<span>سجّله: ' + esc(b.createdByName || '—') + '</span>' +
      '</div>' +
      (b.notes ? '<div class="item-sub" style="margin-top:6px">' + esc(b.notes) + '</div>' : '') +
      '<div class="item-actions">' + actions + '</div>' +
      '</div>';
  }

  function entryItem(e) {
    var isIncome = e.type === 'income';
    var del = isManager() ? '<button class="btn small bad" data-act="del-entry" data-id="' + esc(e.id) + '">حذف</button>' : '';
    return '<div class="item">' +
      '<div class="item-top"><div><div class="item-name">' + esc(e.label || (isIncome ? 'تحصيل' : 'مصروف')) + '</div>' +
      '<div class="item-sub">' + (isIncome ? (e.method ? esc(e.method) : '') : '') + (e.note ? (e.method ? ' — ' : '') + esc(e.note) : '') + '</div></div>' +
      '<div style="text-align:left"><span class="pill ' + (isIncome ? 'income' : 'expense') + '">' + (isIncome ? 'تحصيل' : 'مصروف') + '</span>' +
      '<div class="item-name" style="margin-top:6px">' + money(e.amount) + '</div></div></div>' +
      '<div class="item-meta"><span>' + fmtDate(e.date) + ' — ' + fmtTime(e.time || '') + '</span>' +
      '<span>سجّلته: ' + esc(e.createdByName || '—') + '</span>' +
      (e.patientName ? '<span>' + esc(e.patientName) + '</span>' : '') + '</div>' +
      (del ? '<div class="item-actions">' + del + '</div>' : '') +
      '</div>';
  }

  /* ---------------- bookings ---------------- */
  function viewBookings() {
    var t = todayISO();
    var seg = [
      ['today', 'النهاردة'],
      ['upcoming', 'القادمة'],
      ['all', 'كل الحجوزات']
    ].map(function (s) {
      return '<button class="' + (ui.bookingFilter === s[0] ? 'active' : '') + '" data-act="bfilter" data-filter="' + s[0] + '">' + s[1] + '</button>';
    }).join('');

    var list = state.bookings.slice();
    if (ui.bookingFilter === 'today') list = list.filter(function (b) { return b.date === t; });
    else if (ui.bookingFilter === 'upcoming') list = list.filter(function (b) { return b.date > t; });

    if (ui.search) {
      var q = ui.search.trim().toLowerCase();
      list = list.filter(function (b) {
        return (b.patientName || '').toLowerCase().indexOf(q) >= 0 ||
          (b.phone || '').indexOf(q) >= 0 ||
          (b.service || '').toLowerCase().indexOf(q) >= 0 ||
          (b.doctor || '').toLowerCase().indexOf(q) >= 0;
      });
    }
    list.sort(function (a, b) {
      var d = (a.date || '').localeCompare(b.date || '');
      if (d !== 0) return d;
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    });

    var html = '<div class="seg">' + seg + '</div>' +
      '<div class="searchbar"><input type="search" id="bkSearch" placeholder="ابحث بالاسم أو التليفون أو الخدمة..." value="' + esc(ui.search) + '"></div>' +
      '<div class="card" style="display:flex;justify-content:space-between;align-items:center">' +
      '<span class="muted">' + list.length + ' حجز</span>' +
      '<button class="btn small" data-act="new-booking">+ حجز جديد</button></div>';

    html += list.length ? '<div class="list">' + list.map(bookingItem).join('') + '</div>'
      : '<div class="empty">لا يوجد حجوزات في هذا العرض</div>';
    return html;
  }

  /* ---------------- entries ---------------- */
  function viewEntries() {
    var d = ui.entriesDate || todayISO();
    var list = entriesOn(d);
    var tt = totals(list);
    var html = '<div class="card">' +
      '<div class="card-head"><h2>مدخلات يوم ' + fmtDate(d) + '</h2>' +
      '<span class="muted">' + weekdayOf(d) + '</span></div>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
      '<button class="btn small secondary" data-act="edate" data-dir="-1">◀ اليوم السابق</button>' +
      '<input id="entriesDate" inputmode="numeric" placeholder="DD/MM/YYYY" value="' + esc(dmyFromISO(d)) + '" style="flex:1;background:#0e0e10;border:1px solid var(--line);border-radius:10px;color:var(--text);padding:9px 10px;text-align:center">' +
      '<button class="btn small secondary" data-act="edate" data-dir="1">التالي ▶</button>' +
      '</div>' +
      '<div class="stats" style="margin-top:12px">' +
      stat('تحصيلات', money(tt.income), 'ok') +
      stat('مصروفات', money(tt.expense), 'danger') +
      stat('الصافي', money(tt.net), tt.net >= 0 ? 'gold' : 'danger') +
      '</div>' +
      '<div style="display:flex;gap:8px">' +
      '<button class="btn small" data-act="new-entry" data-entry-type="income">+ تحصيل</button>' +
      '<button class="btn small secondary" data-act="new-entry" data-entry-type="expense">+ مصروف</button>' +
      '</div></div>';

    html += '<div class="section-title"><h3>المدخلات</h3><span class="muted">' + list.length + '</span></div>';
    html += list.length ? '<div class="list">' + list.map(entryItem).join('') + '</div>'
      : '<div class="empty">لا يوجد مدخلات في هذا اليوم</div>';
    return html;
  }

  /* ---------------- settings ---------------- */
  function viewSettings() {
    var emp = currentEmployee();
    var s = state.settings;
    var html = '';

    html += '<div class="card"><div class="card-head"><h2>حسابي</h2></div>' +
      '<div class="item-sub">' + esc(emp.name) + ' — ' + (emp.role === 'manager' ? 'إدارة' : 'موظفة') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px">' +
      '<button class="btn small secondary" data-act="change-my-pass">تغيير كلمة مروري</button>' +
      '<button class="btn small secondary" data-act="lock">قفل التطبيق</button>' +
      '</div></div>';

    if (isManager()) {
      var rows = s.employees.map(function (e) {
        return '<div class="item" style="margin-bottom:8px">' +
          '<div class="item-top"><div><div class="item-name">' + esc(e.name) + '</div>' +
          '<div class="item-sub">' + (e.role === 'manager' ? 'إدارة' : 'موظفة') + (e.active ? '' : ' — موقوفة') + (e.hash ? '' : ' — بدون كلمة مرور') + '</div></div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button class="btn small" data-act="reset-emp-pass" data-id="' + esc(e.id) + '">كلمة مرور</button>' +
          '<button class="btn small secondary" data-act="toggle-emp" data-id="' + esc(e.id) + '">' + (e.active ? 'إيقاف' : 'تفعيل') + '</button>' +
          (e.id !== emp.id ? '<button class="btn small bad" data-act="del-emp" data-id="' + esc(e.id) + '">حذف</button>' : '') +
          '</div></div></div>';
      }).join('');
      html += '<div class="card"><div class="card-head"><h2>الحسابات</h2>' +
        '<button class="btn small" data-act="add-emp">+ حساب</button></div>' + rows + '</div>';

      html += '<div class="card"><div class="card-head"><h2>الخدمات</h2>' +
        '<button class="btn small" data-act="add-service">+ خدمة</button></div>' +
        '<div class="item-meta" style="gap:6px">' +
        s.services.map(function (sv) {
          return '<span class="pill">' + esc(sv) + ' <button data-act="del-service" data-name="' + esc(sv) + '" style="background:none;border:none;color:#ffb4b4;font-size:.9rem;padding:0 2px">×</button></span>';
        }).join('') + '</div></div>';

      html += '<div class="card"><div class="card-head"><h2>الدكاترة</h2>' +
        '<button class="btn small" data-act="add-doctor">+ دكتور</button></div>' +
        (s.doctors.length ? '<div class="item-meta" style="gap:6px">' + s.doctors.map(function (d) {
          return '<span class="pill">' + esc(d) + ' <button data-act="del-doctor" data-name="' + esc(d) + '" style="background:none;border:none;color:#ffb4b4;font-size:.9rem;padding:0 2px">×</button></span>';
        }).join('') + '</div>' : '<div class="item-sub">مفيش دكاترة مضافة — تقدر تضيفهم لو الحجز محتاج دكتور.</div>') + '</div>';

      html += '<div class="card"><div class="card-head"><h2>بيانات تجريبية</h2></div>' +
        '<div class="item-sub">للتجربة قبل الداتا الحقيقية.</div>' +
        '<div style="display:flex;gap:8px;margin-top:10px">' +
        '<button class="btn small" data-act="load-demo">تحميل بيانات تجريبية</button>' +
        '<button class="btn small bad" data-act="clear-demo">مسح كل البيانات التجريبية</button>' +
        '</div></div>';
    }

    html += '<div class="card"><div class="card-head"><h2>النسخ الاحتياطي</h2></div>' +
      '<div class="item-sub">البيانات محفوظة على هذا الجهاز فقط. خد نسخة احتياطية بانتظام.</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
      '<button class="btn small secondary" data-act="export">تصدير نسخة (JSON)</button>' +
      '<button class="btn small secondary" data-act="import">استرجاع من نسخة</button>' +
      '</div>' +
      '<div class="hint">عدد الحجوزات: ' + state.bookings.length + ' — عدد المدخلات: ' + state.entries.length + '</div>' +
      '<input type="file" id="importFile" accept="application/json,.json" class="hidden">' +
      '</div>';

    html += '<div class="card"><div class="card-head"><h2>عن التطبيق</h2></div>' +
      '<div class="item-sub">CLASS DENT — الحجوزات والمدخلات اليومية — إصدار ' + APP_VERSION + '</div>' +
      '<div class="hint">للتثبيت على الموبايل: من كروم اضغط ⋮ ← «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</div>' +
      '</div>';

    return html;
  }

  /* ---------------- bindings ---------------- */
  function bindView() {
    var view = document.getElementById('view');

    var search = document.getElementById('bkSearch');
    if (search) {
      search.addEventListener('input', function () {
        ui.search = search.value;
        var pos = search.selectionStart;
        renderApp();
        var again = document.getElementById('bkSearch');
        if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { } }
      });
    }
    var edate = document.getElementById('entriesDate');
    if (edate) {
      maskDateInput(edate);
      edate.addEventListener('change', function () {
        var iso = isoFromDMY(edate.value);
        if (!iso) { toast('التاريخ لازم يكون يوم/شهر/سنة', true); return; }
        ui.entriesDate = iso; renderApp();
      });
      edate.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); edate.blur(); }
      });
    }
    var imp = document.getElementById('importFile');
    if (imp) {
      imp.addEventListener('change', function () {
        var f = imp.files && imp.files[0];
        if (!f) return;
        var fr = new FileReader();
        fr.onload = function () { doImport(String(fr.result)); };
        fr.readAsText(f);
      });
    }
  }

  function onViewClick(ev) {
    var btn = ev.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    var id = btn.getAttribute('data-id');

    if (act === 'new-booking') return openBookingForm(null);
    if (act === 'edit-booking') return openBookingForm(findBooking(id));
    if (act === 'status') return setStatus(id, btn.getAttribute('data-status'));
    if (act === 'del-booking') return deleteBooking(id);
    if (act === 'wa') return openWhatsApp(id);
    if (act === 'new-entry') return openEntryForm(btn.getAttribute('data-entry-type') || 'income');
    if (act === 'del-entry') return deleteEntry(id);
    if (act === 'bfilter') { ui.bookingFilter = btn.getAttribute('data-filter'); return renderApp(); }
    if (act === 'edate') {
      var dir = Number(btn.getAttribute('data-dir')) || 1;
      ui.entriesDate = addDaysISO(ui.entriesDate || todayISO(), dir);
      return renderApp();
    }
    if (act === 'lock') return lock();
    if (act === 'change-my-pass') return openChangeMyPassword();
    if (act === 'add-emp') return openAddEmployee();
    if (act === 'reset-emp-pass') return openResetPassword(findEmployee(id));
    if (act === 'toggle-emp') return toggleEmployee(id);
    if (act === 'del-emp') return deleteEmployee(id);
    if (act === 'add-service') return addListItem('service');
    if (act === 'del-service') return removeListItem('service', btn.getAttribute('data-name'));
    if (act === 'add-doctor') return addListItem('doctor');
    if (act === 'del-doctor') return removeListItem('doctor', btn.getAttribute('data-name'));
    if (act === 'load-demo') return loadDemo();
    if (act === 'clear-demo') return clearDemo();
    if (act === 'export') return exportBackup();
    if (act === 'import') { var f = document.getElementById('importFile'); if (f) f.click(); return; }
  }

  /* ---------------- modal ---------------- */
  function openModal(title, sub, bodyHtml, onMount, actionsHtml) {
    var root = document.getElementById('modalRoot');
    root.innerHTML = '<div class="modal-back"><div class="modal">' +
      '<h3>' + esc(title) + '</h3>' +
      (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') +
      bodyHtml +
      '<div class="modal-actions">' + (actionsHtml || '') + '</div>' +
      '</div></div>';
    root.querySelector('.modal-back').addEventListener('click', function (e) {
      if (e.target.classList.contains('modal-back')) closeModal();
    });
    if (onMount) onMount(root);
    return root;
  }
  function closeModal() { document.getElementById('modalRoot').innerHTML = ''; }

  function findBooking(id) {
    for (var i = 0; i < state.bookings.length; i++) if (state.bookings[i].id === id) return state.bookings[i];
    return null;
  }

  /* ---------------- booking form ---------------- */
  function openBookingForm(b) {
    var editing = !!b;
    b = b || { id: '', patientName: '', phone: '', service: '', doctor: '', date: todayISO(), time: '', kind: 'new', notes: '', status: 'booked' };
    var services = state.settings.services.map(function (s) {
      return '<option value="' + esc(s) + '"' + (s === b.service ? ' selected' : '') + '>' + esc(s) + '</option>';
    }).join('');
    var doctors = state.settings.doctors.map(function (d) {
      return '<option value="' + esc(d) + '"' + (d === b.doctor ? ' selected' : '') + '>' + esc(d) + '</option>';
    }).join('');

    var body =
      '<div class="field"><label>اسم المريض *</label><input id="fName" value="' + esc(b.patientName) + '" placeholder="الاسم بالكامل..."></div>' +
      '<div class="row2">' +
      '<div class="field"><label>التليفون</label><input id="fPhone" dir="ltr" inputmode="tel" value="' + esc(b.phone) + '" placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label>نوع الحجز</label><select id="fKind">' +
      '<option value="new"' + (b.kind !== 'followup' ? ' selected' : '') + '>جديد</option>' +
      '<option value="followup"' + (b.kind === 'followup' ? ' selected' : '') + '>متابعة</option>' +
      '</select></div></div>' +
      '<div class="field"><label>الخدمة</label><select id="fService"><option value="">— بدون —</option>' + services + '</select></div>' +
      '<div class="field"><label>الدكتور (اختياري)</label>' +
      (state.settings.doctors.length
        ? '<select id="fDoctor"><option value="">— بدون —</option>' + doctors + '</select>'
        : '<input id="fDoctor" value="' + esc(b.doctor) + '" placeholder="اسم الدكتور...">') +
      '</div>' +
      '<div class="row2">' +
      '<div class="field"><label>التاريخ * (يوم/شهر/سنة)</label><input id="fDate" inputmode="numeric" placeholder="DD/MM/YYYY" value="' + esc(dmyFromISO(b.date)) + '">' +
      '<div style="display:flex;gap:6px;margin-top:8px">' +
      '<button type="button" class="btn small secondary" data-quick-date="0">النهاردة</button>' +
      '<button type="button" class="btn small secondary" data-quick-date="1">بكرة</button>' +
      '<button type="button" class="btn small secondary" data-quick-date="2">بعد بكرة</button>' +
      '</div></div>' +
      '<div class="field"><label>الساعة</label><input type="time" id="fTime" value="' + esc(b.time) + '"></div>' +
      '</div>' +
      '<div class="field"><label>ملاحظات</label><textarea id="fNotes" placeholder="أي تفاصيل مهمة...">' + esc(b.notes) + '</textarea></div>' +
      '<p class="hint">التاريخ بصيغة يوم/شهر/سنة — يظهر كده في كل الشاشات.</p>';

    var actions = '<button class="btn secondary" data-modal="cancel">إلغاء</button>' +
      '<button class="btn" id="saveBooking">' + (editing ? 'حفظ التعديل' : 'حفظ الحجز') + '</button>';

    openModal(editing ? 'تعديل حجز' : 'حجز جديد', 'الاسم والتاريخ مطلوبين', body, function (root) {
      var dEl = root.querySelector('#fDate');
      maskDateInput(dEl);
      Array.prototype.forEach.call(root.querySelectorAll('[data-quick-date]'), function (qb) {
        qb.addEventListener('click', function () {
          dEl.value = dmyFromISO(addDaysISO(todayISO(), Number(qb.getAttribute('data-quick-date'))));
        });
      });
      root.querySelector('[data-modal="cancel"]').addEventListener('click', closeModal);
      root.querySelector('#saveBooking').addEventListener('click', function () {
        var name = root.querySelector('#fName').value.trim();
        var date = isoFromDMY(root.querySelector('#fDate').value);
        if (!name) { toast('اكتب اسم المريض', true); return; }
        if (!date) { toast('التاريخ لازم يكون يوم/شهر/سنة — مثال 24/12/2026', true); return; }
        var rec = {
          id: b.id || uid('bk'),
          patientName: name,
          phone: root.querySelector('#fPhone').value.trim(),
          service: root.querySelector('#fService').value,
          doctor: root.querySelector('#fDoctor').value,
          date: date,
          time: root.querySelector('#fTime').value,
          kind: root.querySelector('#fKind').value,
          notes: root.querySelector('#fNotes').value.trim(),
          status: b.status || 'booked',
          createdBy: b.createdBy || (currentEmployee() || {}).id || '',
          createdByName: b.createdByName || (currentEmployee() || {}).name || '',
          createdAt: b.createdAt || Date.now(),
          updatedAt: Date.now()
        };
        if (editing) {
          for (var i = 0; i < state.bookings.length; i++) if (state.bookings[i].id === rec.id) state.bookings[i] = rec;
          toast('تم حفظ التعديل');
        } else {
          state.bookings.push(rec);
          toast('تم تسجيل الحجز');
        }
        save(); closeModal(); renderApp();
      });
    }, actions);
  }

  function setStatus(id, status) {
    var b = findBooking(id);
    if (!b) return;
    b.status = status;
    b.updatedAt = Date.now();
    save(); renderApp();
    toast('الحالة: ' + (STATUS_LABEL[status] || status));
  }

  function deleteBooking(id) {
    var b = findBooking(id);
    if (!b) return;
    if (!confirm('حذف حجز «' + b.patientName + '» نهائيًا؟')) return;
    state.bookings = state.bookings.filter(function (x) { return x.id !== id; });
    save(); renderApp(); toast('تم الحذف');
  }

  function openWhatsApp(id) {
    var b = findBooking(id);
    if (!b || !b.phone) { toast('مفيش رقم تليفون للحجز ده', true); return; }
    var digits = String(b.phone).replace(/[^\d]/g, '');
    if (digits.indexOf('00') === 0) digits = digits.slice(2);
    if (digits.indexOf('0') === 0) digits = '20' + digits.slice(1);
    var msg = 'أهلاً ' + b.patientName + '، بنأكد حجزك في ' + state.settings.clinicName +
      ' يوم ' + fmtDate(b.date) + (b.time ? ' الساعة ' + fmtTime(b.time) : '') +
      (b.service ? ' لـ' + b.service : '') + '.\n' +
      'العنوان: ' + state.settings.address + '\n' +
      'لو محتاج تغيّر الميعاد كلمنا على ' + state.settings.clinicPhone;
    window.open('https://wa.me/' + digits + '?text=' + encodeURIComponent(msg), '_blank');
  }

  /* ---------------- entry form ---------------- */
  function openEntryForm(type) {
    var isIncome = type === 'income';
    var methods = state.settings.paymentMethods.map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
    }).join('');

    var body =
      '<div class="field"><label>المبلغ (ج.م) *</label><input id="eAmount" inputmode="decimal" placeholder="0"></div>' +
      '<div class="field"><label>' + (isIncome ? 'الخدمة / البيان' : 'بند المصروف') + ' *</label>' +
      '<input id="eLabel" placeholder="' + (isIncome ? 'مثال: كشف، حشو، تقويم...' : 'مثال: مستلزمات، معمل، رواتب...') + '"></div>' +
      (isIncome ? '<div class="field"><label>طريقة الدفع</label><select id="eMethod">' + methods + '</select></div>' : '') +
      '<div class="field"><label>اسم المريض (اختياري)</label><input id="ePatient" placeholder="اسم المريض..."></div>' +
      '<div class="field"><label>التاريخ (يوم/شهر/سنة)</label><input id="eDate" inputmode="numeric" placeholder="DD/MM/YYYY" value="' + esc(dmyFromISO(ui.entriesDate || todayISO())) + '"></div>' +
      '<div class="field"><label>ملاحظات</label><input id="eNote" placeholder="ملاحظة قصيرة..."></div>';

    var actions = '<button class="btn secondary" data-modal="cancel">إلغاء</button>' +
      '<button class="btn" id="saveEntry">حفظ</button>';

    openModal(isIncome ? 'تحصيل جديد' : 'مصروف جديد', 'هيظهر لكل الحسابات على النظام', body, function (root) {
      maskDateInput(root.querySelector('#eDate'));
      root.querySelector('[data-modal="cancel"]').addEventListener('click', closeModal);
      root.querySelector('#saveEntry').addEventListener('click', function () {
        var amount = Number(String(root.querySelector('#eAmount').value).replace(/,/g, ''));
        var label = root.querySelector('#eLabel').value.trim();
        if (!amount || amount <= 0) { toast('اكتب مبلغ صحيح', true); return; }
        if (!label) { toast('اكتب البيان', true); return; }
        var emp = currentEmployee() || {};
        state.entries.push({
          id: uid('en'),
          type: isIncome ? 'income' : 'expense',
          amount: amount,
          label: label,
          method: isIncome ? root.querySelector('#eMethod').value : '',
          patientName: root.querySelector('#ePatient').value.trim(),
          date: isoFromDMY(root.querySelector('#eDate').value) || todayISO(),
          time: nowTime(),
          note: root.querySelector('#eNote').value.trim(),
          createdBy: emp.id || '',
          createdByName: emp.name || '',
          createdAt: Date.now()
        });
        save(); closeModal(); renderApp(); toast('تم التسجيل');
      });
    }, actions);
  }

  function deleteEntry(id) {
    if (!confirm('حذف هذا المدخل؟')) return;
    state.entries = state.entries.filter(function (x) { return x.id !== id; });
    save(); renderApp(); toast('تم الحذف');
  }

  /* ---------------- accounts ---------------- */
  function openChangeMyPassword() {
    var emp = currentEmployee();
    var body =
      '<div class="field"><label>كلمة المرور الحالية *</label><input type="password" id="pOld"></div>' +
      '<div class="field"><label>كلمة المرور الجديدة *</label><input type="password" id="pNew"></div>' +
      '<div class="field"><label>تأكيد كلمة المرور *</label><input type="password" id="pNew2"></div>';
    var actions = '<button class="btn secondary" data-modal="cancel">إلغاء</button><button class="btn" id="savePass">حفظ</button>';
    openModal('تغيير كلمة المرور', emp.name, body, function (root) {
      root.querySelector('[data-modal="cancel"]').addEventListener('click', closeModal);
      root.querySelector('#savePass').addEventListener('click', function () {
        var oldP = root.querySelector('#pOld').value;
        var np = root.querySelector('#pNew').value;
        var np2 = root.querySelector('#pNew2').value;
        if (np.length < 4) { toast('كلمة المرور ٤ خانات على الأقل', true); return; }
        if (np !== np2) { toast('كلمتا المرور غير متطابقتين', true); return; }
        hashPassword(oldP, emp.salt).then(function (h) {
          if (h !== emp.hash) { toast('كلمة المرور الحالية غير صحيحة', true); return; }
          var salt = makeSalt();
          hashPassword(np, salt).then(function (nh) {
            emp.salt = salt; emp.hash = nh; save();
            closeModal(); toast('تم تغيير كلمة المرور');
          });
        });
      });
    }, actions);
  }

  function openAddEmployee() {
    var body =
      '<div class="field"><label>اسم الموظفة *</label><input id="empName" placeholder="مثال: سارة"></div>' +
      '<div class="field"><label>الصلاحية</label><select id="empRole">' +
      '<option value="staff">موظفة (حجوزات ومدخلات)</option>' +
      '<option value="manager">إدارة (كل الصلاحيات)</option></select></div>' +
      '<div class="field"><label>كلمة المرور *</label><input type="password" id="empPass"></div>' +
      '<div class="field"><label>تأكيد كلمة المرور *</label><input type="password" id="empPass2"></div>';
    var actions = '<button class="btn secondary" data-modal="cancel">إلغاء</button><button class="btn" id="saveEmp">إضافة</button>';
    openModal('حساب موظفة جديد', 'كل حساب بيدخل بكلمة مروره ويظهر له كل الحجوزات ومدخلات اليوم', body, function (root) {
      root.querySelector('[data-modal="cancel"]').addEventListener('click', closeModal);
      root.querySelector('#saveEmp').addEventListener('click', function () {
        var name = root.querySelector('#empName').value.trim();
        var p1 = root.querySelector('#empPass').value;
        var p2 = root.querySelector('#empPass2').value;
        if (!name) { toast('اكتب الاسم', true); return; }
        if (p1.length < 4) { toast('كلمة المرور ٤ خانات على الأقل', true); return; }
        if (p1 !== p2) { toast('كلمتا المرور غير متطابقتين', true); return; }
        var salt = makeSalt();
        hashPassword(p1, salt).then(function (h) {
          state.settings.employees.push({
            id: uid('emp'), name: name, role: root.querySelector('#empRole').value,
            salt: salt, hash: h, active: true, createdAt: new Date().toISOString()
          });
          save(); closeModal(); renderApp(); toast('تم إضافة الحساب');
        });
      });
    }, actions);
  }

  function openResetPassword(emp) {
    if (!emp) return;
    var body = '<div class="field"><label>كلمة مرور جديدة لـ ' + esc(emp.name) + ' *</label><input type="password" id="rp1"></div>' +
      '<div class="field"><label>تأكيد كلمة المرور *</label><input type="password" id="rp2"></div>';
    var actions = '<button class="btn secondary" data-modal="cancel">إلغاء</button><button class="btn" id="saveRp">حفظ</button>';
    openModal('تعيين كلمة مرور', 'الحساب: ' + emp.name, body, function (root) {
      root.querySelector('[data-modal="cancel"]').addEventListener('click', closeModal);
      root.querySelector('#saveRp').addEventListener('click', function () {
        var p1 = root.querySelector('#rp1').value, p2 = root.querySelector('#rp2').value;
        if (p1.length < 4) { toast('٤ خانات على الأقل', true); return; }
        if (p1 !== p2) { toast('غير متطابقتين', true); return; }
        var salt = makeSalt();
        hashPassword(p1, salt).then(function (h) {
          emp.salt = salt; emp.hash = h; save(); closeModal(); renderApp(); toast('تم تعيين كلمة المرور');
        });
      });
    }, actions);
  }

  function toggleEmployee(id) {
    var e = findEmployee(id);
    if (!e) return;
    if (e.id === (currentEmployee() || {}).id) { toast('مش ممكن توقف حسابك', true); return; }
    e.active = !e.active;
    save(); renderApp();
  }

  function deleteEmployee(id) {
    var e = findEmployee(id);
    if (!e) return;
    if (e.id === (currentEmployee() || {}).id) { toast('مش ممكن تحذف حسابك', true); return; }
    if (!confirm('حذف حساب «' + e.name + '»؟')) return;
    state.settings.employees = state.settings.employees.filter(function (x) { return x.id !== id; });
    save(); renderApp(); toast('تم الحذف');
  }

  function addListItem(kind) {
    var label = kind === 'service' ? 'خدمة جديدة' : 'اسم الدكتور';
    var val = prompt(label);
    if (!val) return;
    val = val.trim();
    if (!val) return;
    var arr = kind === 'service' ? state.settings.services : state.settings.doctors;
    if (arr.indexOf(val) >= 0) { toast('موجود بالفعل', true); return; }
    arr.push(val);
    save(); renderApp();
  }
  function removeListItem(kind, name) {
    if (!confirm('حذف «' + name + '» من القائمة؟')) return;
    if (kind === 'service') state.settings.services = state.settings.services.filter(function (x) { return x !== name; });
    else state.settings.doctors = state.settings.doctors.filter(function (x) { return x !== name; });
    save(); renderApp();
  }

  /* ---------------- backup / demo ---------------- */
  function exportBackup() {
    var data = JSON.stringify({ app: 'class-dent-bookings', version: 1, exportedAt: new Date().toISOString(), state: state }, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'class-dent-bookings-' + todayISO() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('تم تصدير النسخة');
  }

  function doImport(text) {
    try {
      var parsed = JSON.parse(text);
      var incoming = parsed && parsed.state ? parsed.state : parsed;
      if (!incoming || !incoming.settings || !Array.isArray(incoming.bookings)) throw new Error('ملف غير صالح');
      if (!confirm('سيتم استبدال البيانات الحالية بالنسخة المستوردة. متأكد؟')) return;
      state = incoming;
      save(); renderApp(); toast('تم الاسترجاع');
    } catch (e) {
      toast('ملف غير صالح: ' + e.message, true);
    }
  }

  function loadDemo() {
    if (!confirm('إضافة بيانات تجريبية (حجوزات ومدخلات) للتجربة؟')) return;
    // إزالة أي بيانات تجريبية قديمة قبل الإضافة (منع التكرار)
    state.bookings = state.bookings.filter(function (b) { return !b.demo; });
    state.entries = state.entries.filter(function (e) { return !e.demo; });
    var t = todayISO();
    var emp = currentEmployee() || { id: 'demo', name: 'تجربة' };
    var demoBookings = [
      { patientName: 'مريم أحمد', phone: '01011112222', service: 'كشف', time: '15:30', kind: 'new' },
      { patientName: 'سيد محمد', phone: '01122223333', service: 'حشو', time: '16:00', kind: 'followup' },
      { patientName: 'نورهان علي', phone: '01233334444', service: 'تقويم', time: '17:15', kind: 'new' },
      { patientName: 'أحمد سمير', phone: '01044445555', service: 'خلع', time: '18:00', kind: 'new' }
    ];
    demoBookings.forEach(function (d, i) {
      state.bookings.push({
        id: uid('demo-bk'), patientName: d.patientName, phone: d.phone, service: d.service,
        doctor: '', date: t, time: d.time, kind: d.kind, notes: '', status: i === 0 ? 'attended' : 'booked',
        createdBy: emp.id, createdByName: emp.name, createdAt: Date.now() + i, updatedAt: Date.now(), demo: true
      });
    });
    state.bookings.push({
      id: uid('demo-bk'), patientName: 'هدى إبراهيم', phone: '01055556666', service: 'حشو عصب',
      doctor: '', date: addDaysISO(t, 1), time: '16:30', kind: 'new', notes: 'عايزة تتأكد قبل الميعاد',
      status: 'booked', createdBy: emp.id, createdByName: emp.name, createdAt: Date.now(), updatedAt: Date.now(), demo: true
    });
    state.entries.push({
      id: uid('demo-en'), type: 'income', amount: 950, label: 'تركيبات', method: 'كاش',
      patientName: 'مريم أحمد', date: t, time: '15:45', note: 'عرض التركيبات',
      createdBy: emp.id, createdByName: emp.name, createdAt: Date.now(), demo: true
    });
    state.entries.push({
      id: uid('demo-en'), type: 'income', amount: 150, label: 'كشف', method: 'InstaPay',
      patientName: 'سيد محمد', date: t, time: '16:05', note: '',
      createdBy: emp.id, createdByName: emp.name, createdAt: Date.now() + 1, demo: true
    });
    state.entries.push({
      id: uid('demo-en'), type: 'expense', amount: 400, label: 'معمل أسنان', method: '',
      patientName: '', date: t, time: '14:10', note: 'دفعة معمل',
      createdBy: emp.id, createdByName: emp.name, createdAt: Date.now() + 2, demo: true
    });
    state.settings.demo = true;
    save(); renderApp(); toast('تم تحميل بيانات تجريبية');
  }

  function clearDemo() {
    if (!confirm('مسح كل الحجوزات والمدخلات والبدء من جديد؟ (الحسابات هتفضل زي ما هي)')) return;
    state.bookings = [];
    state.entries = [];
    state.settings.demo = false;
    save(); renderApp(); toast('تم مسح البيانات');
  }

  /* ---------------- boot ---------------- */
  function boot() {
    load();
    loadSession();
    document.getElementById('tabbar').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tab]');
      if (!b) return;
      ui.tab = b.getAttribute('data-tab');
      renderApp();
    });
    document.getElementById('view').addEventListener('click', onViewClick);
    document.getElementById('btnLock').addEventListener('click', lock);

    if (session) {
      document.getElementById('loginScreen').classList.add('hidden');
      document.getElementById('appScreen').classList.remove('hidden');
      renderApp();
    } else {
      renderLogin();
    }

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
