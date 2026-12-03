(function () {
  "use strict";

  const app = document.getElementById("app");
  const toastRegion = document.getElementById("toast-region");
  const CACHE_TTL = 30000;
  const readCache = new Map();
  const inFlight = new Map();
  const demoParams = new URLSearchParams(location.search);
  const DEMO = demoParams.get("demo") === "1";
  const DEMO_ROLE = ["admin", "mentor", "member"].includes(demoParams.get("role")) ? demoParams.get("role") : "member";
  const DEMO_FROM_SHEETS = DEMO && DEMO_ROLE === "member" && demoParams.get("source") === "sheets";
  const DEMO_SHEETS_READ_ACTIONS = new Set([
    "member.dashboard", "member.courses", "member.courseDetail", "member.course",
    "member.certificates", "member.showcase", "library.list", "library.detail",
    "quiz.detail", "public.catalog", "public.courseDetail", "announcements.list"
  ]);
  const SESSION_KEY = "pkdh_session";
  const USER_KEY = "pkdh_user";
  const ROUTE_CACHE_PREFIX = "pkdh_route_cache:";
  const THEME_KEY = "pkdh_theme";
  const DEMO_VIDEO_URL = "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?rel=0";
  let currentTheme = localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  let googleIdentityInitialized = false;
  const DEMO_USER = { name: "Rina Setyawati", email: "rina@example.test", role: "member", status: "active" };
  let state = {
    user: DEMO ? Object.assign({}, DEMO_USER, { role: DEMO_ROLE }) : null,
    token: DEMO ? "demo-session" : sessionStorage.getItem(SESSION_KEY),
    googleClientId: "",
    route: "dashboard",
    result: null,
    busy: false,
    quizAnswers: {},
    quizResult: null,
    deferredInstallPrompt: null,
    sidebarOpen: false,
    mobileMenuOpen: false,
    dashboardRangeDays: 30,
    dashboardLevel: "",
    courseStatusFilter: "active"
  };

  function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.dataset.theme = theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = theme === "dark" ? "#17161d" : "#fcf8ff";
  }

  applyTheme(currentTheme);

  const demo = {
    courses: [
      { id: "c1", title: "Google Apps Script & Automasi Workflow Modern", level: "Menengah", mentor: "Tania Larasati", lessonCount: 4, description: "Bangun otomasi spreadsheet, trigger harian, dan workflow kerja yang efisien.", progress: 68, enrolled: true, color: "lilac" },
      { id: "c2", title: "Dasar Pemrograman Web & Automasi No-Code", level: "Pemula", mentor: "Danang Wicaksono", lessonCount: 4, description: "Mulai dari konsep web hingga membangun otomasi tanpa kode.", progress: 100, enrolled: true, color: "teal" },
      { id: "c3", title: "Arsitektur Enterprise & REST API Apps Script", level: "Tingkat Lanjut", mentor: "Tania Larasati", lessonCount: 4, description: "Rancang API yang aman, mudah dipelihara, dan siap berkembang.", progress: 25, enrolled: true, color: "peach" },
      { id: "c4", title: "Google Sheets Formula untuk Kerja Harian", level: "Pemula", mentor: "Rizky Pratama", lessonCount: 4, description: "Olah data lebih cepat dengan formula dan teknik spreadsheet praktis.", progress: 0, enrolled: false, color: "teal" }
    ],
    users: [
      { name: "Rina Setyawati", email: "rina@example.test", role: "member", status: "Aktif" },
      { name: "Budi Santoso", email: "budi@example.test", role: "member", status: "Aktif" },
      { name: "Siti Rahma", email: "siti@example.test", role: "member", status: "Aktif" },
      { name: "Dimas Pratama", email: "dimas@example.test", role: "member", status: "Aktif" },
      { name: "Maya Putri", email: "maya@example.test", role: "member", status: "Aktif" },
      { name: "Arif Nugraha", email: "arif@example.test", role: "member", status: "Menunggu" },
      { name: "Tania Larasati", email: "tania@example.test", role: "mentor", status: "Aktif" },
      { name: "Danang Wicaksono", email: "danang@example.test", role: "mentor", status: "Aktif" }
    ],
    library: [
      { id: "s1", type: "Prompt AI", category: "Prompt ChatGPT & Claude", level: "Pemula", title: "Prompt Perumusan SOP dari Notulen", description: "Ubah catatan rapat menjadi dokumen SOP yang terstruktur.", content: "Bertindaklah sebagai analis proses. Susun catatan rapat berikut menjadi SOP dengan tujuan, ruang lingkup, langkah kerja, penanggung jawab, dan indikator keberhasilan." },
      { id: "s2", type: "GAS Snippet", category: "GAS Code Snippet", level: "Menengah", title: "Batch Create Folder di Drive", description: "Contoh pemrosesan daftar folder dengan operasi batch.", content: "function createFolders(names) {\\n  const folder = DriveApp.getRootFolder();\\n  return names.map(name => folder.createFolder(name).getId());\\n}" },
      { id: "s3", type: "Sheets Formula", category: "Google Sheets Formula", level: "Tingkat Lanjut", title: "Formula QUERY Multi-Filter", description: "Gabungkan beberapa kriteria dalam satu formula QUERY.", content: "=QUERY(Data!A2:H, \"select A,B where C = 'Aktif' order by A\", 0)" }
    ],
    showcase: [
      { id: "w1", title: "Dashboard Inventaris UMKM", description: "Aplikasi pencatatan stok dan laporan penjualan harian untuk usaha kecil.", demoUrl: "https://example.com/inventaris", sourceUrl: "", author: "Budi Santoso", status: "published", submittedAt: "2026-11-18T08:00:00.000Z" },
      { id: "w2", title: "Landing Page Kelas Bahasa", description: "Halaman pendaftaran sederhana dengan jadwal kelas dan formulir minat.", demoUrl: "https://example.com/kelas-bahasa", sourceUrl: "https://github.com/example/kelas-bahasa", author: "Siti Rahma", status: "published", submittedAt: "2026-11-20T08:00:00.000Z" },
      { id: "w3", title: "Pencatat Kebiasaan Belajar", description: "Web app ringan untuk merencanakan sesi belajar dan memantau konsistensi.", demoUrl: "https://example.com/belajar", sourceUrl: "", author: "Tania Larasati", status: "pending", submittedAt: "2026-11-22T08:00:00.000Z", email: "tania@example.test" }
    ],
    announcements: [
      { id: "a1", title: "Selamat datang di ruang belajar", body: "Jelajahi kelas yang tersedia dan lanjutkan belajar dari progres terakhir Anda.", audience: "all", publishedAt: new Date().toISOString(), publishedBy: "admin@example.test" }
    ],
    lessons: [
      { id: "l1", title: "Pengantar Apps Script & Spreadsheet", duration: "12 menit", completed: true, videoUrl: DEMO_VIDEO_URL },
      { id: "l2", title: "Manipulasi Cell dan Batch Read", duration: "16 menit", completed: true, videoUrl: DEMO_VIDEO_URL },
      { id: "l3", title: "Integrasi Sheets API & Google Drive", duration: "18 menit", completed: false, videoUrl: DEMO_VIDEO_URL },
      { id: "l4", title: "Pengaturan Hak Akses dan Keamanan", duration: "21 menit", completed: false, videoUrl: DEMO_VIDEO_URL }
    ],
    quiz: {
      id: "q1",
      courseId: "c1",
      title: "Kuis Evaluasi Modul 3: Google Apps Script API",
      passingScore: 80,
      questions: [
        { id: "q1a", text: "Metode mana yang paling efisien untuk membaca data Google Sheets dalam jumlah besar?", options: ["Membaca sel satu per satu dalam loop", "Memuat rentang dengan getValues() sekali lalu memprosesnya di memori", "Membuat satu file per baris", "Menjalankan trigger untuk setiap baris"], correct: 1 },
        { id: "q1b", text: "Di mana token layanan eksternal harus disimpan?", options: ["Di frontend", "Di URL request", "Di Script Properties", "Di sheet publik"], correct: 2 },
        { id: "q1c", text: "Apa syarat yang tepat untuk menerbitkan sertifikat kelas?", options: ["Hanya membuka halaman kelas", "Semua video wajib selesai dan semua kuis wajib lulus", "Mengunduh PDF", "Mengikuti mentor"], correct: 1 }
      ]
    }
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function icon(name, extra) {
    return '<span class="material-symbols-outlined ' + (extra || "") + '" aria-hidden="true">' + esc(name) + "</span>";
  }

  function toast(message, type) {
    const node = document.createElement("div");
    node.className = "toast " + (type || "info");
    node.setAttribute("role", "status");
    node.textContent = message;
    toastRegion.appendChild(node);
    window.setTimeout(function () { node.remove(); }, 4200);
  }

  function apiError(message, code) {
    const error = new Error(message || "Permintaan tidak dapat diproses.");
    error.code = code || "API_ERROR";
    return error;
  }

  function clearReadCache() {
    routeCacheEpoch++;
    readCache.clear();
    const storageKey = routeCacheStorageKey();
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch (error) {
        console.warn("Cache halaman sesi gagal dihapus:", error);
      }
    }
  }

  function routeCacheStorageKey(user) {
    const account = user || state.user;
    if (!account || !account.email || !account.role) return "";
    return ROUTE_CACHE_PREFIX + encodeURIComponent(account.email.toLowerCase()) + ":" + account.role;
  }

  function persistRouteCache() {
    const storageKey = routeCacheStorageKey();
    if (!storageKey) return;
    const now = Date.now();
    let entries = Array.from(readCache.entries())
      .filter(function (entry) {
        return entry[0].indexOf("page:") === 0 &&
          entry[1] && now - entry[1].at >= 0 && now - entry[1].at < CACHE_TTL;
      })
      .sort(function (a, b) { return b[1].at - a[1].at; })
      .slice(0, 12);
    try {
      let serialized = JSON.stringify(entries);
      while (entries.length && serialized.length > 500000) {
        entries.pop();
        serialized = JSON.stringify(entries);
      }
      if (entries.length) sessionStorage.setItem(storageKey, serialized);
      else sessionStorage.removeItem(storageKey);
    } catch (error) {
      console.warn("Cache halaman sesi gagal disimpan:", error);
    }
  }

  function restoreRouteCache() {
    const storageKey = routeCacheStorageKey();
    if (!storageKey) return;
    try {
      const entries = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
      if (!Array.isArray(entries)) throw new Error("Format cache halaman tidak valid.");
      const now = Date.now();
      entries.forEach(function (entry) {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" ||
            entry[0].indexOf("page:") !== 0 || !entry[1] || typeof entry[1].at !== "number") return;
        const age = now - entry[1].at;
        if (age >= 0 && age < CACHE_TTL) readCache.set(entry[0], entry[1]);
      });
    } catch (error) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch (storageError) {
        console.warn("Cache halaman sesi tidak dapat dihapus:", storageError);
      }
      console.warn("Cache halaman sesi tidak dapat dipulihkan:", error);
    }
  }

  function saveSessionUser(user) {
    try {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (error) {
      console.warn("Informasi sesi pengguna gagal disimpan:", error);
    }
  }

  function readSessionUser() {
    try {
      const user = JSON.parse(sessionStorage.getItem(USER_KEY) || "null");
      if (!user || !user.email || !["admin", "mentor", "member"].includes(user.role) ||
          user.status && user.status !== "active") return null;
      return user;
    } catch (error) {
      console.warn("Informasi sesi pengguna tidak dapat dipulihkan:", error);
      return null;
    }
  }

  function parseResponse(text) {
    try { return JSON.parse(text); }
    catch (_) { throw apiError("Respons backend tidak valid. Periksa deployment Web App GAS.", "INVALID_JSON"); }
  }

  async function request(action, data, options) {
    options = options || {};
    data = data || {};
    if (DEMO && !DEMO_FROM_SHEETS) return demoRequest(action, data);
    if (DEMO_FROM_SHEETS && !DEMO_SHEETS_READ_ACTIONS.has(action)) {
      return Promise.reject(apiError("Pratinjau Member hanya-baca; perubahan tidak disimpan.", "READ_ONLY_PREVIEW"));
    }
    if (!GAS_URL || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(GAS_URL)) {
      throw apiError("URL backend belum dikonfigurasi. Isi GAS_URL di frontend/js/config.js.", "CONFIG");
    }
    const backendAction = DEMO_FROM_SHEETS ? "public.demoMemberRead" : action;
    const backendData = DEMO_FROM_SHEETS ? { action: action, data: data } : data;
    const isPublicGet = !DEMO_FROM_SHEETS && (action === "auth.config" || action === "public.catalog" || action === "public.courseDetail");
    const method = isPublicGet ? "GET" : "POST";
    const cacheKey = backendAction + ":" + JSON.stringify(backendData) + ":" + (state.user ? state.user.email : "public");
    const canCache = method === "GET" && !options.noCache;
    if (canCache) {
      const cached = readCache.get(cacheKey);
      if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);
    }
    const url = new URL(GAS_URL);
    const init = { method: method, redirect: "follow", credentials: "omit" };
    if (method === "GET") {
      url.searchParams.set("action", backendAction);
      Object.keys(backendData || {}).forEach(function (key) {
        if (backendData[key] != null) url.searchParams.set(key, String(backendData[key]));
      });
    } else {
      init.headers = { "Content-Type": "text/plain;charset=utf-8" };
      init.body = JSON.stringify({ action: backendAction, data: backendData, token: DEMO_FROM_SHEETS ? "" : (state.token || "") });
    }
    const controller = new AbortController();
    init.signal = controller.signal;
    const timeout = window.setTimeout(function () { controller.abort(); }, 25000);
    const task = fetch(url.toString(), init).then(async function (response) {
      const result = parseResponse(await response.text());
      if (!response.ok || !result || result.success !== true) {
        throw apiError(result && result.message ? result.message : "Backend menolak permintaan.", result && result.code);
      }
      const value = result.data !== undefined ? result.data : result;
      if (canCache) readCache.set(cacheKey, { at: Date.now(), value: value });
      return value;
    }).catch(function (error) {
      if (error.name === "AbortError") throw apiError("Permintaan melewati batas waktu. Coba lagi.", "TIMEOUT");
      throw error;
    }).finally(function () {
      window.clearTimeout(timeout);
      inFlight.delete(cacheKey);
    });
    if (canCache) inFlight.set(cacheKey, task);
    return task;
  }

  function demoRequest(action, data) {
    data = data || {};
    if (action === "auth.config") return Promise.resolve({ googleClientId: "demo" });
    if (action === "member.dashboard" || action === "admin.dashboard" || action === "mentor.dashboard" || action === "admin.reports") {
      const activities = [
        { name: "Rina Setyawati", course: "Google Apps Script & Automasi Workflow Modern", level: "Menengah", enrolledAt: new Date(Date.now() - 2 * 86400000).toISOString(), progress: 70, quiz: "Lulus (Skor 92)", certificate: "Belum terbit" },
        { name: "Budi Santoso", course: "Dasar Pemrograman Web & Automasi No-Code", level: "Pemula", enrolledAt: new Date(Date.now() - 7 * 86400000).toISOString(), progress: 100, quiz: "Lulus (Skor 95)", certificate: "Terbit" },
        { name: "Siti Rahma", course: "Google Sheets Formula untuk Kerja Harian", level: "Pemula", enrolledAt: new Date(Date.now() - 12 * 86400000).toISOString(), progress: 50, quiz: "Belum dikerjakan", certificate: "Belum terbit" },
        { name: "Dimas Pratama", course: "Google Apps Script & Automasi Workflow Modern", level: "Menengah", enrolledAt: new Date(Date.now() - 16 * 86400000).toISOString(), progress: 25, quiz: "Remedial (Skor 65)", certificate: "Belum terbit" },
        { name: "Maya Putri", course: "Arsitektur Enterprise & REST API Apps Script", level: "Tingkat Lanjut", enrolledAt: new Date(Date.now() - 24 * 86400000).toISOString(), progress: 33, quiz: "Belum dikerjakan", certificate: "Belum terbit" }
      ];
      const rangeDays = [7, 30, 90].indexOf(Number(data.rangeDays || 30)) >= 0 ? Number(data.rangeDays || 30) : 30;
      const rangeStart = Date.now() - rangeDays * 86400000;
      const selectedLevel = String(data.level || "");
      const filteredActivities = activities.filter(function (activity) {
        return new Date(activity.enrolledAt).getTime() >= rangeStart && (!selectedLevel || activity.level === selectedLevel);
      });
      return Promise.resolve({
        stats: {
          courses: demo.courses.length,
          quizAverage: 82,
          certificates: 3,
          prompts: demo.library.length,
          activeMembers: demo.users.filter(function (user) { return user.role === "member" && user.status === "Aktif"; }).length,
          completionRate: 60
        },
        courses: demo.courses.filter(function (course) { return course.enrolled; }),
        quizzes: [{ id: "q1", title: "Kuis Evaluasi Modul 3: Google Apps Script API", deadline: "3 hari lagi", questions: 15, passingScore: 80 }],
        activities: filteredActivities.slice(0, 30),
        activityCount: filteredActivities.length,
        activityLimit: 30,
        activityFilters: { rangeDays: rangeDays, level: selectedLevel }
      });
    }
    if (action === "public.catalog") return Promise.resolve({ courses: demo.courses });
    if (action === "member.showcase") {
      return Promise.resolve({
        items: demo.showcase.filter(function (item) { return item.status === "published"; }),
        submissions: demo.showcase.filter(function (item) { return item.email === (state.user && state.user.email); })
      });
    }
    if (action === "admin.showcase") return Promise.resolve({ items: demo.showcase });
    if (action === "member.showcase.submit") {
      demo.showcase.unshift({
        id: "w" + Date.now(),
        title: String(data.title || ""),
        description: String(data.description || ""),
        demoUrl: String(data.demoUrl || ""),
        sourceUrl: String(data.sourceUrl || ""),
        author: state.user.name,
        email: state.user.email,
        status: "pending",
        submittedAt: new Date().toISOString()
      });
      return Promise.resolve({ message: "Karya dikirim untuk ditinjau admin." });
    }
    if (action === "admin.showcase.review") {
      const item = demo.showcase.find(function (entry) { return entry.id === data.id; });
      if (!item || item.status !== "pending") return Promise.reject(apiError("Karya tidak ditemukan atau sudah ditinjau."));
      item.status = data.status;
      return Promise.resolve({ message: data.status === "published" ? "Karya disetujui dan tampil di Showcase." : "Karya ditolak." });
    }
    if (action === "admin.course.curriculum") {
      const course = demo.courses.find(function (item) { return item.id === data.courseId; }) || demo.courses[0];
      return Promise.resolve({
        course: course,
        modules: [{ id: "m1", title: "Integrasi Sheets API & Drive", required: true, sortOrder: 1, lessons: demo.lessons.map(function (lesson, index) {
          return { id: lesson.id, moduleId: "m1", title: lesson.title, videoUrl: lesson.videoUrl, duration: 12 + index, sortOrder: index + 1, required: true };
        }) }],
        materials: [{ id: "f1", lessonId: "l1", title: "Panduan Integrasi GAS.pdf", driveFileId: "demo-drive-file", fileName: "Panduan Integrasi GAS.pdf", size: "1.4 MB", required: true }]
      });
    }
    if (action === "public.courseDetail" || action === "member.courseDetail" || action === "member.course") {
      const course = demo.courses.find(function (item) { return item.id === (data.courseId || "c1"); }) || demo.courses[0];
      return Promise.resolve({ course: course, modules: [{ id: "m1", title: "Integrasi Sheets API & Drive", lessons: demo.lessons }], quizzes: [{ id: "q1", title: demo.quiz.title, passingScore: 80 }], materials: [{ id: "f1", name: "Panduan Integrasi GAS.pdf", size: "1.4 MB", url: "" }], videoUrl: "" });
    }
    if (action === "library.list") return Promise.resolve({ items: demo.library, categories: ["Semua", "Prompt ChatGPT & Claude", "Google Sheets Formula", "GAS Code Snippet"] });
    if (action === "quiz.detail") return Promise.resolve({ quiz: demo.quiz });
    if (action === "quiz.submit") {
      const correct = demo.quiz.questions.filter(function (question) { return Number(data.answers[question.id]) === question.correct; }).length;
      const score = Math.round(correct / demo.quiz.questions.length * 100);
      return Promise.resolve({ result: { score: score, passed: score >= demo.quiz.passingScore, correct: correct, total: demo.quiz.questions.length, passingScore: demo.quiz.passingScore } });
    }
    if (action === "member.certificates") return Promise.resolve({ certificates: [{ id: "cert1", courseTitle: "Dasar Pemrograman Web & Automasi No-Code", issuedAt: "24 Mei 2026", code: "PKDH-2026-001", url: "" }] });
    if (action === "announcements.list") {
      const role = state.user && state.user.role || "member";
      return Promise.resolve({
        announcements: demo.announcements.filter(function (item) {
          return item.audience === "all" || item.audience === role;
        })
      });
    }
    if (action === "announcements.save") {
      const title = String(data.title || "").trim();
      const body = String(data.body || "").trim();
      const audience = String(data.audience || "all");
      if (!title || title.length > 120 || !body || body.length > 3000 ||
          ["all", "member", "mentor"].indexOf(audience) === -1) {
        return Promise.reject(apiError("Periksa judul, isi, dan sasaran pengumuman.", "VALIDATION"));
      }
      demo.announcements.unshift({
        id: "a" + Date.now(),
        title: title,
        body: body,
        audience: audience,
        publishedAt: new Date().toISOString(),
        publishedBy: state.user.email
      });
      return Promise.resolve({ message: "Pengumuman diterbitkan dalam simulasi lokal." });
    }
    if (action === "admin.course.archive" || action === "admin.course.restore") {
      const course = demo.courses.find(function (item) { return item.id === data.courseId; });
      if (!course) return Promise.reject(apiError("Kelas tidak ditemukan.", "NOT_FOUND"));
      if (action === "admin.course.archive") {
        course.status = "Diarsipkan";
        return Promise.resolve({ message: "Kelas berhasil diarsipkan dalam simulasi lokal." });
      }
      course.status = "Draft";
      return Promise.resolve({ message: "Kelas dipulihkan sebagai Draft dalam simulasi lokal." });
    }
    if (action === "admin.courses") return Promise.resolve({ courses: demo.courses });
    if (action === "admin.quizzes") return Promise.resolve({ quizzes: [{ id: "q1", courseId: "c1", courseTitle: demo.courses[0].title, title: demo.quiz.title, passingScore: 80, questionCount: 3, status: "Aktif" }], courses: demo.courses });
    if (action === "admin.library") return Promise.resolve({ items: demo.library.map(function (item) { return Object.assign({}, item, { status: "Aktif" }); }) });
    if (action === "admin.users") return Promise.resolve({ users: demo.users });
    if (action === "notifications.settings") return Promise.resolve({ whatsappConfigured: false, whatsappEnabled: false, emailEnabled: false, events: [] });
    if (action === "crm.contacts") return Promise.resolve({ contacts: [], queue: [] });
    if (/^(member\.progress\.save|member\.enroll|auth\.logout|admin\.course\.save|admin\.module\.save|admin\.lesson\.save|admin\.material\.save|admin\.quiz\.save|admin\.user\.update|admin\.library\.save|library\.save|crm\.contact\.save|notifications\.settings\.save|notifications\.campaign\.create|notifications\.campaign\.stop)$/.test(action)) {
      return Promise.resolve({ message: "Tindakan ini hanya simulasi lokal; perubahan tidak disimpan." });
    }
    throw apiError("Aksi belum tersedia pada mode pratinjau.", "DEMO_ACTION");
  }

  function routeInfo() {
    const raw = location.hash.replace(/^#\/?/, "");
    const bits = raw.split("/").filter(Boolean);
    return { name: bits[0] || "dashboard", id: bits[1] || "", extra: bits[2] || "" };
  }

  function go(path) {
    const nextHash = "#/" + path.replace(/^#?\/?/, "");
    state.sidebarOpen = false;
    setMobileMenuOpen(false);
    if (location.hash === nextHash) render();
    else location.hash = nextHash;
  }

  function setMobileMenuOpen(open) {
    state.mobileMenuOpen = open;
    document.body.classList.toggle("mobile-menu-open", open);
    const panel = document.getElementById("mobile-menu-panel");
    const backdrop = document.querySelector(".mobile-menu-backdrop");
    const trigger = document.querySelector('[data-action="toggle-mobile-menu"]');
    if (panel) panel.classList.toggle("open", open);
    if (backdrop) backdrop.classList.toggle("open", open);
    if (trigger) {
      trigger.setAttribute("aria-expanded", String(open));
      if (open) {
        const closeButton = panel && panel.querySelector("[data-mobile-menu-close]");
        if (closeButton) closeButton.focus();
      } else {
        trigger.focus();
      }
    }
  }

  function getNav(role) {
    const base = [
      ["dashboard", "space_dashboard", "Beranda"],
      ["courses", "school", "Kelas Saya"],
      ["showcase", "web", "Showcase"],
      ["catalog", "grid_view", "Katalog Kelas"],
      ["library", "terminal", "Skill & Prompt"],
      ["certificates", "verified", "Sertifikat"],
      ["announcements", "campaign", "Notifikasi & Pengumuman"],
      ["profile", "account_circle", "Profil & Preferensi"],
      ["help", "help", "Pusat Bantuan"]
    ];
    if (role === "admin" || role === "mentor") {
      base.push(["reports", "insights", "Laporan & Progres"]);
      base.push(["manage-courses", "auto_stories", "Manajemen Kelas"]);
      base.push(["manage-quizzes", "quiz", "Manajemen Kuis"]);
      base.push(["manage-library", "library_books", "Manajemen Skill & Prompt"]);
    }
    if (role === "admin") {
      base.push(["manage-showcase", "fact_check", "Moderasi Showcase"]);
      base.push(["manage-users", "group", "Pengguna"]);
      base.push(["crm", "contacts", "CRM Kontak"]);
      base.push(["settings", "settings", "Pengaturan"]);
    }
    return base;
  }

  function sidebar(role) {
    const active = routeInfo().name;
    const links = getNav(role);
    const adminRoutes = ["reports", "manage-courses", "manage-quizzes", "manage-library", "manage-showcase", "manage-users", "crm"];
    const primary = links.filter(function (item) { return !adminRoutes.concat(["settings"]).includes(item[0]); });
    const admin = links.filter(function (item) { return adminRoutes.includes(item[0]); });
    const settings = links.find(function (item) { return item[0] === "settings"; });
    function renderLinks(items) {
      return items.map(function (item) {
        const selected = active === item[0] || (item[0] === "courses" && active === "learn");
        return '<button class="nav-item ' + (selected ? "active" : "") + '" data-route="' + item[0] + '">' + icon(item[1]) + "<span>" + esc(item[2]) + "</span></button>";
      }).join("");
    }
    return '<div class="mobile-overlay ' + (state.sidebarOpen ? "show" : "") + '" data-action="close-sidebar"></div>' +
      '<aside class="sidebar ' + (state.sidebarOpen ? "open" : "") + '"><div class="sidebar-top">' +
      '<div class="brand"><div class="brand-mark small">PK</div><span class="brand-name">PulangKerja</span></div>' +
      '<span class="nav-label">Menu Utama</span><nav class="nav-list">' + renderLinks(primary) + '</nav>' +
      (admin.length ? '<span class="nav-label">Instruktur & Admin</span><nav class="nav-list">' + renderLinks(admin) + "</nav>" : "") +
      '</div><div class="sidebar-bottom">' + (settings ? renderLinks([settings]) : "") +
      '<button class="nav-item" data-action="logout">' + icon("logout") + "<span>Keluar</span></button></div></aside>";
  }

  function topbar(user, role) {
    const name = user.name || user.nama || user.email || "Pengguna";
    const hasPageSearch = ["catalog", "courses", "library"].includes(routeInfo().name);
    const search = hasPageSearch ? "" : '<label class="searchbox">' + icon("search") + '<span class="sr-only">Cari kelas</span><input id="global-search" type="search" placeholder="Cari kelas..."></label>';
    const memberPreview = role === "admin"
      ? '<a class="btn btn-secondary btn-sm view-member-link" href="' + esc(memberPreviewUrl()) + '" target="_blank" rel="noopener noreferrer" aria-label="Pratinjau Member di tab baru, data contoh dibaca dari Sheets" title="Pratinjau Member dari Sheets, hanya-baca">' + icon("visibility") + '<span class="view-member-label">View Member</span></a>'
      : "";
    return '<header class="topbar"><div class="topbar-left"><button class="icon-button mobile-menu" data-action="toggle-sidebar" aria-label="Buka menu">' + icon("menu") + '</button>' + search + '</div>' +
      '<div class="topbar-actions"><span class="role-pill">' + esc(roleLabel(role)) + '</span>' + memberPreview + '<button class="icon-button theme-toggle" data-action="toggle-theme" aria-pressed="' + (currentTheme === "dark") + '" aria-label="' + (currentTheme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode malam") + '" title="' + (currentTheme === "dark" ? "Mode terang" : "Mode malam") + '">' + icon(currentTheme === "dark" ? "light_mode" : "dark_mode") + '</button><button class="icon-button notification-button" data-route="announcements" aria-label="Notifikasi & Pengumuman" title="Notifikasi & Pengumuman">' + icon("notifications") + '</button><button class="icon-button logout-button" data-action="logout" aria-label="Keluar" title="Keluar">' + icon("logout") + '</button><div class="user-chip"><div class="avatar">' + esc(initials(name)) + '</div><div class="user-meta"><strong>' + esc(name) + '</strong><small>' + esc(roleLabel(role)) + '</small></div></div></div></header>';
  }

  function memberPreviewUrl() {
    const url = new URL(location.href);
    url.searchParams.set("demo", "1");
    url.searchParams.set("role", "member");
    url.searchParams.set("source", "sheets");
    url.hash = "#/dashboard";
    return url.href;
  }

  function shell(content, user, role) {
    const allNav = getNav(role);
    const primaryIds = ["dashboard", "courses", "showcase", "catalog"];
    const mobileNav = allNav.filter(function (item) { return primaryIds.includes(item[0]); });
    const moreItems = allNav.filter(function (item) { return !primaryIds.includes(item[0]); });
    const moreActive = moreItems.some(function (item) { return routeInfo().name === item[0]; });
    return sidebar(role) + '<div class="main-shell">' + topbar(user, role) + '<main class="page-content page-enter">' + content + "</main></div>" +
      '<nav class="mobile-bottom-nav" aria-label="Navigasi utama">' + mobileNav.map(function (item) {
        return '<button class="' + (routeInfo().name === item[0] ? "active" : "") + '" data-route="' + item[0] + '">' + icon(item[1]) + "<span>" + esc(item[2]) + "</span></button>";
      }).join("") + '<button class="' + (state.mobileMenuOpen || moreActive ? "active" : "") + '" data-action="toggle-mobile-menu" aria-label="Menu lainnya" aria-controls="mobile-menu-panel" aria-expanded="' + state.mobileMenuOpen + '">' + icon("more_horiz") + "<span>Lainnya</span></button></nav>" +
      '<button class="mobile-menu-backdrop" data-action="close-mobile-menu" aria-label="Tutup menu lainnya" tabindex="-1"></button>' +
      '<nav class="mobile-menu-panel ' + (state.mobileMenuOpen ? "open" : "") + '" id="mobile-menu-panel" aria-label="Menu lainnya"><div class="mobile-menu-heading"><h2>Menu lainnya</h2><button class="icon-button" data-action="close-mobile-menu" data-mobile-menu-close aria-label="Tutup menu">' + icon("close") + '</button></div><div class="mobile-menu-grid">' +
      moreItems.map(function (item) {
        return '<button class="mobile-menu-link ' + (routeInfo().name === item[0] ? "active" : "") + '" data-route="' + item[0] + '">' + icon(item[1]) + "<span>" + esc(item[2]) + "</span></button>";
      }).join("") + '<button class="mobile-menu-link mobile-logout" data-action="logout">' + icon("logout") + "<span>Keluar</span></button></div></nav>";
  }

  function roleLabel(role) {
    return ({ admin: "Admin", mentor: "Mentor", member: "Member" })[role] || "Pengguna";
  }

  function initials(name) {
    return String(name || "PK").split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase();
  }

  function badge(text, variant) {
    return '<span class="badge ' + (variant ? "badge-" + variant : "") + '">' + esc(text) + "</span>";
  }

  function emptyState(title, message, action, label) {
    return '<div class="empty-state"><div class="empty-icon">' + icon("auto_awesome") + '</div><h3>' + esc(title) + '</h3><p>' + esc(message) + '</p>' +
      (action ? '<button class="btn btn-primary btn-sm" data-route="' + esc(action) + '">' + esc(label || "Jelajahi") + "</button>" : "") + "</div>";
  }

  function errorState(error, retry) {
    return '<div class="card"><div class="alert alert-error">' + icon("error") + '<div><strong>Data belum dapat dimuat</strong><br>' + esc(error.message || "Terjadi kesalahan.") + '</div></div>' +
      (retry ? '<button class="btn btn-secondary btn-sm" data-action="retry" style="margin-top:14px">Coba lagi</button>' : "") + "</div>";
  }

  function pageHeading(title, description, action) {
    return '<div class="page-heading"><div><p class="eyebrow">PulangKerja Digital Hub</p><h1>' + esc(title) + '</h1><p>' + esc(description || "") + '</p></div>' +
      (action || "") + "</div>";
  }

  function percent(value) {
    const numeric = Math.max(0, Math.min(100, Number(value) || 0));
    return Math.round(numeric);
  }

  function progressBar(value, label) {
    const p = percent(value);
    return '<div class="progress-meta"><span>' + esc(label || "Progres kelas") + '</span><strong>' + p + '%</strong></div><div class="progress-track" role="progressbar" aria-valuenow="' + p + '" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:' + p + '%"></div></div>';
  }

  function courseCard(course) {
    const color = ["teal", "peach"].includes(course.color) ? course.color : "";
    const prog = percent(course.progress);
    return '<article class="card card-hover course-card"><div class="course-thumb ' + color + '">' + icon("play_lesson") + '</div><div class="course-content">' +
      '<div class="chip-row">' + badge(course.level || "Pemula", "lilac") + (course.enrolled ? badge(prog === 100 ? "Selesai" : "Sedang berjalan", prog === 100 ? "success" : "info") : "") + '</div>' +
      '<h3 class="course-title">' + esc(course.title) + '</h3><p>' + esc(course.description || course.mentor || "Materi belajar terstruktur untuk meningkatkan keterampilan.") + '</p>' +
      (course.enrolled ? progressBar(prog, (course.lessonCount || 0) + " pelajaran") : '<div class="course-foot"><span class="caption">' + esc(course.lessonCount || 0) + ' pelajaran · ' + esc(course.mentor || "Mentor PulangKerja") + '</span></div>') +
      '<div class="course-foot" style="margin-top:12px"><span class="caption">' + esc(course.mentor || "Mentor PulangKerja") + '</span><button class="btn ' + (course.enrolled ? "btn-primary" : "btn-secondary") + ' btn-sm" data-course="' + esc(course.id) + '" data-action="' + (course.enrolled ? "open-course" : "enroll") + '">' + (course.enrolled ? (prog === 100 ? "Lihat Kelas" : "Lanjutkan") : "Lihat Kelas") + "</button></div></div></article>";
  }

  function metric(label, value, note, iconName, color) {
    return '<article class="metric-card ' + color + '"><div class="metric-label"><span>' + esc(label) + '</span><span class="metric-icon">' + icon(iconName) + '</span></div><div class="metric-value">' + esc(value) + '</div><div class="metric-note">' + esc(note) + "</div></article>";
  }

  function memberDashboard(data) {
    const courses = Array.isArray(data.courses) ? data.courses : [];
    const quizzes = Array.isArray(data.quizzes) ? data.quizzes : [];
    const stats = data.stats || {};
    const active = courses.find(function (course) { return Number(course.progress) < 100; }) || courses[0];
    const welcomeAction = active
      ? '<button class="btn btn-primary" data-action="open-course" data-course="' + esc(active.id) + '">' + icon("play_arrow") + "Lanjutkan Belajar</button>"
      : '<button class="btn btn-primary" data-route="catalog">' + icon("explore") + "Jelajahi Kelas</button>";
    const welcomeText = active
      ? "Lanjutkan belajar hari ini dan selangkah lebih dekat menuju sertifikat kompetensi."
      : "Pilih kelas pertama Anda dan mulai belajar dengan materi yang terarah.";
    return '<section class="welcome-banner"><div><p class="eyebrow">Ruang belajar Anda</p><h1>' + (active ? "Selamat datang kembali!" : "Selamat datang!") + '</h1><p>' + welcomeText + '</p></div>' + welcomeAction + "</section>" +
      '<section class="grid grid-4">' +
      metric("Kelas diikuti", stats.courses == null ? courses.length : stats.courses, "Kelas aktif Anda", "menu_book", "rose") +
      metric("Rata-rata kuis", stats.quizAverage == null ? "—" : stats.quizAverage + "%", "Hasil evaluasi", "military_tech", "mint") +
      metric("Sertifikat", stats.certificates == null ? "—" : stats.certificates, "Terbit dan terverifikasi", "verified_user", "peach") +
      metric("Koleksi skill", stats.prompts == null ? "—" : stats.prompts, "Skill dan prompt tersedia", "bookmark", "lilac") +
      "</section>" +
      '<div class="dashboard-grid" style="margin-top:18px"><section><div class="section-heading"><div><h2>Kelas yang sedang diikuti</h2><p>Lanjutkan dari progres terakhir Anda.</p></div><button class="btn btn-ghost btn-sm" data-route="courses">Lihat Semua ' + icon("arrow_forward") + "</button></div>" +
      (courses.length ? '<div class="stack">' + courses.map(courseCard).join("") + "</div>" : '<div class="card">' + emptyState("Belum ada kelas", "Jelajahi katalog dan pilih kelas yang ingin Anda ikuti.", "catalog", "Jelajahi Kelas") + "</div>") +
      '</section><aside class="stack"><section class="card"><div class="card-head"><div><h2>Kuis mendatang</h2><p class="caption">Evaluasi kelas Anda</p></div>' + icon("quiz") + "</div>" +
      (quizzes.length ? quizzes.slice(0, 3).map(function (quiz) {
        return '<div class="file-card" style="margin-bottom:10px"><div class="file-meta"><strong>' + esc(quiz.title) + '</strong><span class="caption">Nilai minimum ' + esc(quiz.passingScore || 80) + ' · ' + esc(quiz.deadline || "Belum dikerjakan") + '</span></div><button class="btn btn-primary btn-sm" data-action="open-quiz" data-quiz="' + esc(quiz.id) + '">Mulai</button></div>';
      }).join("") : emptyState("Tidak ada kuis tertunda", "Kuis wajib akan muncul di sini.", null)) +
      '</section><section class="card"><div class="card-head"><div><h2>Skill & Prompt</h2><p class="caption">Salin materi siap pakai</p></div>' + icon("terminal") + "</div><button class=\"btn btn-secondary btn-block\" data-route=\"library\">Buka Perpustakaan</button></section></aside></div>";
  }

  function courseListPage(data, heading) {
    const cards = courseResultsMarkup(data);
    return pageHeading(heading || "Katalog Kelas", "Temukan kelas yang sesuai dengan tingkat dan tujuan belajar Anda.") +
      '<div class="filters"><label class="searchbox">' + icon("search") + '<span class="sr-only">Cari kelas</span><input id="course-search" type="search" placeholder="Cari kelas atau materi..." value="' + esc(state.search || "") + '"></label>' +
      '<select id="level-filter" aria-label="Filter tingkat"><option value="" ' + (!state.level ? "selected" : "") + '>Semua Tingkat</option><option ' + (state.level === "Pemula" ? "selected" : "") + '>Pemula</option><option ' + (state.level === "Menengah" ? "selected" : "") + '>Menengah</option><option ' + (state.level === "Tingkat Lanjut" ? "selected" : "") + '>Tingkat Lanjut</option></select></div>' + '<div class="course-results">' + cards + "</div>";
  }

  function courseResultsMarkup(data) {
    const courses = Array.isArray(data.courses) ? data.courses : [];
    const query = String(state.search || "").toLowerCase();
    const filtered = courses.filter(function (course) {
      return (!state.level || course.level === state.level) &&
        (!query || [course.title, course.description, course.level, course.mentor].join(" ").toLowerCase().includes(query));
    });
    return filtered.length ? '<div class="grid grid-2">' + filtered.map(courseCard).join("") + "</div>" : '<div class="card">' + emptyState("Kelas tidak ditemukan", "Coba ubah kata kunci atau filter tingkat.", null) + "</div>";
  }

  function courseDetailPage(data, info) {
    const course = data.course || {};
    const modules = Array.isArray(data.modules) ? data.modules : [];
    const lessons = modules.reduce(function (all, module) { return all.concat(module.lessons || []); }, []);
    const progress = data.progress && data.progress.percent != null ? data.progress.percent : course.progress || 0;
    return '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="courses">' + icon("arrow_back") + "Kembali ke kelas</button><p class=\"eyebrow\" style=\"margin-top:12px\">" + esc(course.level || "Kelas") + '</p><h1>' + esc(course.title || "Detail Kelas") + '</h1><p>' + esc(course.description || "") + '</p><p class="caption">Mentor: ' + esc(course.mentor || "Tim PulangKerja") + " · " + lessons.length + " pelajaran</p></div>" +
      '<button class="btn btn-primary" data-action="' + (course.enrolled ? "continue-course" : "enroll") + '" data-course="' + esc(course.id || info.id) + '">' + (course.enrolled ? "Lanjutkan Belajar" : "Ikuti Kelas") + "</button></div>" +
      '<div class="dashboard-grid"><section class="card"><div class="card-head"><div><h2>Silabus kelas</h2><p class="caption">Materi dan urutan pembelajaran</p></div>' + badge(progress + "% selesai", "lilac") + "</div>" + progressBar(progress) +
      (modules.length ? modules.map(function (module) {
        return '<div style="margin-top:18px"><h3>' + esc(module.title) + '</h3><div class="lesson-list">' + (module.lessons || []).map(function (lesson) {
          return '<button class="lesson-row" data-action="open-lesson" data-course="' + esc(course.id || info.id) + '" data-lesson="' + esc(lesson.id) + '">' + icon(lesson.completed ? "check_circle" : "play_circle") + '<span class="lesson-name">' + esc(lesson.title) + '</span><span class="caption">' + esc(lesson.duration || "") + "</span></button>";
        }).join("") + "</div></div>";
      }).join("") : emptyState("Silabus belum tersedia", "Mentor belum menambahkan pelajaran untuk kelas ini.", null)) +
      '</section><aside class="stack"><section class="card"><div class="card-head"><h2>Materi unduhan</h2>' + icon("folder_open") + "</div>" +
      ((data.materials || []).length ? data.materials.map(function (file) {
        return '<div class="file-card" style="margin-bottom:9px"><div class="file-meta"><strong>' + esc(file.name || file.title) + '</strong><span class="caption">' + esc(file.size || "PDF") + '</span></div><button class="btn btn-secondary btn-sm" data-file-url="' + esc(file.url || "") + '" data-action="download-file">Unduh</button></div>';
      }).join("") : emptyState("Belum ada materi PDF", "Materi unduhan akan muncul di sini.", null)) +
      '</section><section class="card"><h3>Persyaratan sertifikat</h3><p class="caption">Selesaikan semua video wajib dan lulus setiap kuis wajib.</p>' + badge("Progres " + percent(progress) + "%", "info") + "</section></aside></div>";
  }

  function learningPage(data, info) {
    const course = data.course || {};
    const module = (data.modules || [])[0] || {};
    const lessons = module.lessons || [];
    const quiz = (data.quizzes || [])[0] || null;
    const currentLesson = lessons.find(function (lesson) { return lesson.id === info.extra; }) || lessons[0] || {};
    const videoUrl = data.videoUrl || currentLesson.videoUrl || "";
    const video = videoUrl ? '<iframe src="' + esc(videoUrl) + '" title="' + esc(currentLesson.title || "Video pelajaran") + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>' : '<div><button class="video-play" aria-label="Video belum tersedia">' + icon("play_arrow") + '</button><p style="margin:12px 0 0">Tautan video belum ditambahkan</p></div>';
    return '<div class="page-heading"><div><p class="eyebrow">Kelas Saya / ' + esc(course.title || "Pembelajaran") + '</p><h1>' + esc(currentLesson.title || "Ruang Belajar") + '</h1><p>' + esc(module.title || "") + '</p></div>' + badge("Wajib diselesaikan", "pending") + "</div>" +
      '<div class="lesson-layout"><section class="stack"><div class="video-frame">' + video + '</div><div class="card"><div class="card-head"><h2>' + esc(currentLesson.title || "Pelajaran") + '</h2>' + badge(currentLesson.duration || "Video", "lilac") + "</div>" +
      '<div class="progress-meta"><span>Progres kelas</span><strong>' + percent((data.progress || {}).percent || course.progress) + "%</strong></div><div class=\"progress-track\"><div class=\"progress-fill\" style=\"width:" + percent((data.progress || {}).percent || course.progress) + '%"></div></div>' +
      '<div class="form-actions"><button class="btn btn-secondary" data-action="prev-lesson">Sebelumnya</button><button class="btn btn-primary" data-action="complete-lesson" data-course="' + esc(course.id || info.id) + '" data-lesson="' + esc(currentLesson.id || "") + '">' + icon("task_alt") + "Tandai Selesai & Lanjut</button></div></div>" +
      '<section class="card"><div class="card-head"><h2>Materi & Unduhan PDF</h2>' + icon("download") + "</div>" +
      ((data.materials || []).length ? data.materials.map(function (file) { return '<div class="file-card" style="margin-bottom:9px"><div class="file-meta"><strong>' + esc(file.name || file.title) + '</strong><span class="caption">' + esc(file.size || "PDF") + '</span></div><button class="btn btn-secondary btn-sm" data-file-url="' + esc(file.url || "") + '" data-action="download-file">Unduh PDF</button></div>'; }).join("") : emptyState("Belum ada PDF", "Mentor belum menambahkan materi unduhan.", null)) +
      "</section></section><aside class=\"stack\"><section class=\"card\"><div class=\"card-head\"><div><h2>Silabus Modul</h2><p class=\"caption\">" + lessons.length + " pelajaran</p></div>" + icon("list_alt") + "</div><div class=\"lesson-list\">" +
      (lessons.length ? lessons.map(function (lesson) {
        return '<button class="lesson-row ' + (lesson.id === currentLesson.id ? "active" : "") + '" data-action="open-lesson" data-course="' + esc(course.id || info.id) + '" data-lesson="' + esc(lesson.id) + '">' + icon(lesson.completed ? "check_circle" : "play_circle") + '<span class="lesson-name">' + esc(lesson.title) + '</span><span class="caption">' + esc(lesson.duration || "") + "</span></button>";
      }).join("") : emptyState("Belum ada pelajaran", "Silabus belum tersedia.", null)) + "</div></section>" +
      '<section class="card"><div class="card-head"><h3>Kuis Modul</h3>' + icon("quiz") + "</div>" +
      (quiz ? '<p class="caption">' + esc(quiz.title) + " · Nilai minimum " + esc(quiz.passingScore || 80) + '</p><button class="btn btn-primary btn-block" data-action="open-quiz" data-quiz="' + esc(quiz.id) + '">Buka Kuis</button>' : '<p class="caption">Kuis wajib akan muncul di sini setelah diterbitkan mentor.</p>') + "</section></aside></div>";
  }

  function libraryPage(data) {
    const items = Array.isArray(data.items) ? data.items : [];
    const categories = Array.isArray(data.categories) ? data.categories : ["Semua"];
    const activeCategory = state.category || "Semua";
    return pageHeading("Kumpulan Skill & Prompt Digital", "Jelajahi dan salin formula, script, serta prompt yang membantu pekerjaan sehari-hari.") +
      '<div class="filters"><label class="searchbox">' + icon("search") + '<span class="sr-only">Cari skill dan prompt</span><input id="library-search" type="search" placeholder="Cari prompt, formula Sheets, kode..." value="' + esc(state.search || "") + '"></label></div>' +
      '<div class="filters chip-row">' + categories.map(function (category) {
        return '<button class="chip ' + (category === activeCategory ? "active" : "") + '" data-category="' + esc(category) + '">' + esc(category) + "</button>";
      }).join("") + "</div><div class=\"library-results\">" + libraryResultsMarkup(items, activeCategory) + "</div>";
  }

  function libraryResultsMarkup(items, activeCategory) {
    const filtered = items.filter(function (item) {
      const matchesCategory = activeCategory === "Semua" || item.category === activeCategory;
      const q = String(state.search || "").toLowerCase();
      const matchesSearch = !q || [item.title, item.description, item.content, item.category].join(" ").toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
    return filtered.length ? '<div class="grid grid-3">' + filtered.map(function (item) {
        return '<article class="card card-hover skill-card"><div class="card-head"><div>' + badge(item.type || "Skill", item.type === "Prompt AI" ? "coral" : "success") + '</div><span class="caption">' + esc(item.level || "") + '</span></div><h3>' + esc(item.title) + '</h3><p class="muted">' + esc(item.description || "") + '</p><div class="snippet">' + esc(item.content || "") + '</div><div class="skill-card-footer"><span class="caption">' + esc(item.category || "") + '</span><button class="btn btn-primary btn-sm" data-copy="' + esc(item.id) + '">' + icon("content_copy") + "Salin</button></div></article>";
      }).join("") + "</div>" : '<div class="card">' + emptyState("Tidak ada hasil", "Coba kata kunci atau kategori lain.", null) + "</div>";
  }

  function showcaseStatus(status) {
    return {
      pending: { label: "Menunggu tinjauan", variant: "pending" },
      published: { label: "Tayang", variant: "success" },
      rejected: { label: "Belum disetujui", variant: "error" }
    }[status] || { label: status || "Status tidak diketahui", variant: "" };
  }

  function showcaseCard(item, reviewMode) {
    const status = showcaseStatus(item.status);
    const submittedAt = item.submittedAt && !Number.isNaN(new Date(item.submittedAt).getTime())
      ? new Date(item.submittedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })
      : "";
    const author = reviewMode && item.email ? item.author + " · " + item.email : item.author;
    const reviewActions = reviewMode && item.status === "pending"
      ? '<div class="showcase-review-actions"><button class="btn btn-primary btn-sm" data-action="review-showcase" data-id="' + esc(item.id) + '" data-status="published">Setujui</button><button class="btn btn-secondary btn-sm" data-action="review-showcase" data-id="' + esc(item.id) + '" data-status="rejected">Tolak</button></div>'
      : "";
    return '<article class="card showcase-card"><div class="showcase-card-heading"><span class="showcase-mark">' + icon("web") + '</span>' +
      '<div class="showcase-card-meta">' + badge("Karya member", "lilac") + (reviewMode ? badge(status.label, status.variant) : "") + '</div></div>' +
      '<h2>' + esc(item.title) + '</h2><p class="muted showcase-description">' + esc(item.description) + '</p>' +
      '<p class="showcase-author">' + icon("person") + '<span>' + esc(author) + (submittedAt ? " · " + esc(submittedAt) : "") + '</span></p>' +
      '<div class="showcase-links"><a class="btn btn-primary btn-sm" href="' + esc(item.demoUrl) + '" target="_blank" rel="noopener noreferrer">' + icon("open_in_new") + 'Lihat demo</a>' +
      (item.sourceUrl ? '<a class="btn btn-secondary btn-sm" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + icon("code") + 'Kode sumber</a>' : "") +
      "</div>" + reviewActions + "</article>";
  }

  function showcasePage(data) {
    const items = Array.isArray(data.items) ? data.items : [];
    const submissions = Array.isArray(data.submissions) ? data.submissions : [];
    const action = state.user.role === "member"
      ? '<button class="btn btn-primary" data-action="new-showcase">' + icon("add") + "Bagikan karya</button>"
      : "";
    const submissionMarkup = submissions.length
      ? '<section class="card showcase-submissions"><div class="section-heading"><div><h2>Status kiriman saya</h2><p>Lihat hasil tinjauan karya yang Anda kirim.</p></div></div><div class="showcase-submission-list">' +
        submissions.map(function (item) {
          const status = showcaseStatus(item.status);
          return '<div class="showcase-submission-row"><strong>' + esc(item.title) + '</strong>' + badge(status.label, status.variant) + '</div>';
        }).join("") + "</div></section>"
      : "";
    return pageHeading("Showcase Karya", "Jelajahi proyek web buatan komunitas dan bagikan karya yang sudah siap dicoba.", action) +
      submissionMarkup +
      '<section class="showcase-section"><div class="section-heading"><div><h2>Karya komunitas</h2><p>Demo yang sudah ditinjau dan dibagikan oleh member.</p></div></div>' +
      (items.length ? '<div class="showcase-grid">' + items.map(function (item) { return showcaseCard(item, false); }).join("") + "</div>"
        : '<div class="card">' + emptyState("Belum ada karya tayang", "Karya akan tampil di sini setelah disetujui admin.", null) +
          (state.user.role === "member" ? '<button class="btn btn-primary" data-action="new-showcase">Bagikan karya pertama</button>' : "") + "</div>") +
      "</section>";
  }

  function showcaseManagementPage(data) {
    const items = Array.isArray(data.items) ? data.items : [];
    const pending = items.filter(function (item) { return item.status === "pending"; }).length;
    return pageHeading("Moderasi Showcase", "Tinjau tautan demo sebelum karya dibagikan ke member.", badge(pending + " menunggu", pending ? "pending" : "success")) +
      (items.length ? '<div class="showcase-grid">' + items.map(function (item) { return showcaseCard(item, true); }).join("") + "</div>"
        : '<div class="card">' + emptyState("Belum ada kiriman", "Karya yang dikirim member akan muncul di sini.", null) + "</div>");
  }

  function quizPage(data, info) {
    const quiz = data.quiz || {};
    state.quizCourseId = quiz.courseId || state.quizCourseId || "";
    if (state.quizResult) return quizResultPage(state.quizResult);
    const questions = quiz.questions || [];
    if (!questions.length) return '<div class="card">' + emptyState("Kuis belum tersedia", "Mentor belum menambahkan pertanyaan untuk kuis ini.", "learn", "Kembali Belajar") + "</div>";
    return pageHeading(quiz.title || "Kuis Evaluasi", "Pilih jawaban terbaik untuk setiap pertanyaan. Jawaban Anda tidak dikirim sampai kuis diselesaikan.") +
      '<div class="dashboard-grid"><section class="stack">' + questions.map(function (question, index) {
        const selected = state.quizAnswers[question.id];
        return '<article class="card" data-question-card="' + index + '"><div class="card-head"><div>' + badge("Soal " + (index + 1) + " dari " + questions.length, "lilac") + '</div><span class="caption">' + esc(question.points || 1) + " poin</span></div><h2>" + esc(question.text || question.prompt) + "</h2>" +
          (question.snippet ? '<pre class="snippet">' + esc(question.snippet) + "</pre>" : "") +
          '<div class="stack" style="margin-top:16px">' + (question.options || []).map(function (option, optionIndex) {
            const label = typeof option === "string" ? option : option.text;
            return '<label class="quiz-option ' + (Number(selected) === optionIndex ? "selected" : "") + '"><input type="radio" name="' + esc(question.id) + '" value="' + optionIndex + '" data-question="' + esc(question.id) + '" ' + (Number(selected) === optionIndex ? "checked" : "") + '><span><strong>' + String.fromCharCode(65 + optionIndex) + ".</strong> " + esc(label) + "</span></label>";
          }).join("") + "</div></article>";
      }).join("") + '<div class="form-actions"><button class="btn btn-primary" data-action="submit-quiz" data-quiz="' + esc(quiz.id || info.id) + '">' + icon("task_alt") + "Selesaikan & Kirim Jawaban</button></div></section>" +
      '<aside class="stack"><section class="card"><div class="card-head"><h2>Palet Nomor Soal</h2>' + icon("apps") + "</div><div class=\"quiz-nav\">" + questions.map(function (question, index) {
        return '<button class="' + (state.quizAnswers[question.id] != null ? "answered" : "") + '" data-question-index="' + index + '">' + (index + 1) + "</button>";
      }).join("") + "</div><p class=\"caption\" style=\"margin-top:14px\">Nilai minimum lulus: " + esc(quiz.passingScore || 80) + "</p></section></aside></div>";
  }

  function quizResultPage(result) {
    const passed = !!result.passed;
    return '<section class="card"><div class="page-heading"><div><p class="eyebrow">Hasil evaluasi kuis</p><h1>' + (passed ? "Selamat, Anda lulus!" : "Kuis belum lulus") + '</h1><p>' + (passed ? "Persyaratan kuis ini sudah terpenuhi." : "Pelajari kembali materi lalu coba lagi jika percobaan ulang tersedia.") + '</p></div>' + badge(passed ? "Lulus" : "Perlu mengulang", passed ? "success" : "error") + '</div><div class="grid grid-3">' +
      '<div class="metric-card lilac"><div class="metric-label">Nilai akhir</div><div class="metric-value">' + esc(result.score) + '<span class="caption">/100</span></div><div class="metric-note">Minimum lulus ' + esc(result.passingScore || 80) + '</div></div>' +
      '<div class="metric-card mint"><div class="metric-label">Jawaban benar</div><div class="metric-value">' + esc(result.correct) + '<span class="caption">/' + esc(result.total) + '</span></div><div class="metric-note">Jawaban tersimpan</div></div>' +
      '<div class="metric-card peach"><div class="metric-label">Progres kelas</div><div class="metric-value">' + (passed ? "Kuis selesai" : "Belum selesai") + "</div>" + badge(passed ? "Syarat terpenuhi" : "Coba lagi", passed ? "success" : "pending") + "</div></div>" +
      '<div class="form-actions"><button class="btn btn-secondary" data-action="back-to-course">' + icon("arrow_back") + "Kembali ke Materi</button>" + (!passed ? '<button class="btn btn-primary" data-action="retry-quiz">Coba Lagi</button>' : "") + "</div></section>";
  }

  function adjacentLesson(step) {
    const info = routeInfo();
    const modules = state.result && state.result.modules || [];
    const lessons = [];
    modules.forEach(function (module) { (module.lessons || []).forEach(function (lesson) { lessons.push(lesson); }); });
    const currentIndex = lessons.findIndex(function (lesson) { return String(lesson.id) === String(info.extra); });
    const next = lessons[currentIndex + step];
    return next || null;
  }

  function certificatesPage(data) {
    const certs = Array.isArray(data.certificates) ? data.certificates : [];
    return pageHeading("Sertifikat Saya", "Sertifikat kelas yang sudah Anda selesaikan.") +
      (certs.length ? '<div class="grid grid-2">' + certs.map(function (cert) {
        return '<article class="card certificate"><div class="empty-icon" style="margin:0 auto 14px">' + icon("workspace_premium") + '</div>' + badge("Terverifikasi", "success") + '<h2 style="margin-top:12px">' + esc(cert.courseTitle || cert.course || "Sertifikat Kelas") + '</h2><p class="muted">Diterbitkan ' + esc(cert.issuedAt || cert.issuedDate || "") + '</p><p class="caption">ID: ' + esc(cert.code || cert.id || "") + '</p><button class="btn btn-primary" data-action="download-certificate" data-url="' + esc(cert.url || "") + '">' + icon("download") + "Unduh Sertifikat</button></article>";
      }).join("") + "</div>" : '<div class="card">' + emptyState("Belum ada sertifikat", "Selesaikan video wajib dan lulus kuis untuk membuka sertifikat.", "courses", "Lihat Kelas Saya") + "</div>");
  }

  function adminDashboard(data) {
    const stats = data.stats || {};
    const activities = Array.isArray(data.activities) ? data.activities : [];
    const activityCount = Number(data.activityCount == null ? activities.length : data.activityCount);
    const activityLimit = Number(data.activityLimit || 30);
    const rangeDays = [7, 30, 90].indexOf(Number(state.dashboardRangeDays)) >= 0 ? Number(state.dashboardRangeDays) : 30;
    return pageHeading("Dashboard Pengelola & Analitik Pembelajaran", "Pantau progres kelas, kuis, dan sertifikat.", '<div class="heading-actions"><button class="btn btn-secondary" data-action="export-report">' + icon("download") + 'Ekspor Laporan</button><button class="btn btn-primary" data-route="manage-courses">' + icon("add") + 'Tambah Kelas</button></div>') +
      '<section class="grid grid-4">' +
      metric("Peserta aktif", stats.activeMembers == null ? "—" : stats.activeMembers, "Semua kelas", "group", "rose") +
      metric("Katalog kurikulum", stats.courses == null ? "—" : stats.courses + " kelas", "Kelas terpublikasi", "auto_stories", "mint") +
      metric("Tingkat penyelesaian", stats.completionRate == null ? "—" : stats.completionRate + "%", "Semua enrollment", "task_alt", "peach") +
      metric("Sertifikat terbit", stats.certificates == null ? "—" : stats.certificates, "Semua kelas", "workspace_premium", "lilac") +
      "</section><div class=\"dashboard-grid\" style=\"margin-top:18px\"><section class=\"card\"><div class=\"card-head\"><div><h2>Aktivitas Progres Peserta</h2><p class=\"caption\">Filter hanya memengaruhi aktivitas di bawah, bukan ringkasan total.</p></div>" + icon("insights") + "</div>" +
      '<div class="filters dashboard-filters"><label class="field"><span>Periode pendaftaran</span><select id="report-range" aria-label="Filter periode pendaftaran"><option value="7" ' + (rangeDays === 7 ? "selected" : "") + '>7 hari</option><option value="30" ' + (rangeDays === 30 ? "selected" : "") + '>30 hari</option><option value="90" ' + (rangeDays === 90 ? "selected" : "") + '>90 hari</option></select></label><label class="field"><span>Tingkat kelas</span><select id="report-level" aria-label="Filter tingkat kelas"><option value="" ' + (!state.dashboardLevel ? "selected" : "") + '>Semua tingkat</option><option value="Pemula" ' + (state.dashboardLevel === "Pemula" ? "selected" : "") + '>Pemula</option><option value="Menengah" ' + (state.dashboardLevel === "Menengah" ? "selected" : "") + '>Menengah</option><option value="Tingkat Lanjut" ' + (state.dashboardLevel === "Tingkat Lanjut" ? "selected" : "") + '>Tingkat lanjut</option></select></label><span class="caption dashboard-result-count">' + esc(activityCount) + ' pendaftaran · ' + (activities.length < activityCount ? 'menampilkan maks. ' + esc(activityLimit) : 'semua ditampilkan') + '</span></div>' +
      (activities.length ? '<div class="table-wrap"><table><thead><tr><th>Nama Member</th><th>Kelas</th><th>Tingkat</th><th>Tanggal Daftar</th><th>Progres</th><th>Status Kuis</th><th>Sertifikat</th></tr></thead><tbody>' + activities.map(function (row) {
        return "<tr><td>" + esc(row.name) + "</td><td>" + esc(row.course) + "</td><td>" + esc(row.level || "—") + "</td><td>" + esc(formatReportDate(row.enrolledAt)) + "</td><td>" + percent(row.progress) + "%</td><td>" + esc(row.quiz) + "</td><td>" + esc(row.certificate) + "</td></tr>";
      }).join("") + "</tbody></table></div>" : emptyState("Tidak ada pendaftaran pada filter ini", "Coba pilih periode atau tingkat kelas yang berbeda.", null)) +
      '</section><aside class="stack"><section class="card"><div class="card-head"><div><h2>Penyelesaian kelas</h2><p class="caption">Peserta yang menuntaskan persyaratan</p></div></div><div style="padding:8px 0">' + progressBar(stats.completionRate, "Tingkat penyelesaian") + '</div></section><section class="card"><h3>Akses cepat</h3><div class="stack"><button class="btn btn-secondary btn-block" data-route="manage-users">Kelola Pengguna</button><button class="btn btn-secondary btn-block" data-route="crm">Buka CRM Kontak</button></div></section></aside></div>';
  }

  function formatReportDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function reportCsvCell(value) {
    let text = String(value == null ? "" : value);
    if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function exportDashboardReport() {
    const data = state.result || {};
    const stats = data.stats || {};
    const activities = Array.isArray(data.activities) ? data.activities : [];
    const rows = [
      ["Laporan Dashboard Pembelajaran"],
      ["Dibuat pada", new Date().toISOString()],
      ["Filter periode pendaftaran", Number(state.dashboardRangeDays) + " hari"],
      ["Filter tingkat kelas", state.dashboardLevel || "Semua tingkat"],
      ["Ringkasan total (tidak mengikuti filter aktivitas)"],
      ["Peserta aktif", stats.activeMembers == null ? "" : stats.activeMembers],
      ["Kelas terpublikasi", stats.courses == null ? "" : stats.courses],
      ["Tingkat penyelesaian (%)", stats.completionRate == null ? "" : stats.completionRate],
      ["Sertifikat terbit", stats.certificates == null ? "" : stats.certificates],
      ["Jumlah pendaftaran sesuai filter", data.activityCount == null ? activities.length : data.activityCount],
      [""],
      ["Aktivitas pendaftaran (maksimal 30 baris)"],
      ["Nama Member", "Kelas", "Tingkat", "Tanggal Daftar", "Progres (%)", "Status Kuis", "Sertifikat"]
    ];
    activities.forEach(function (activity) {
      rows.push([
        activity.name, activity.course, activity.level, activity.enrolledAt,
        percent(activity.progress), activity.quiz, activity.certificate
      ]);
    });
    const csv = "\uFEFF" + rows.map(function (row) { return row.map(reportCsvCell).join(","); }).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "laporan-pembelajaran-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function reloadDashboardReport(previous) {
    const info = routeInfo();
    const routeKey = location.hash;
    previous = previous || dashboardFilters();
    const filters = dashboardFilters();
    app.querySelectorAll("#report-range, #report-level").forEach(function (select) { select.disabled = true; });
    try {
      const data = await fetchDashboardReport(info, filters);
      if (location.hash !== routeKey) return;
      state.result = data || {};
      readCache.set(pageCacheKey(info, routeKey), { at: Date.now(), value: state.result });
      persistRouteCache();
      app.innerHTML = shell(renderPage(info, state.result), state.user, state.user.role);
      bindPageInputs();
    } catch (error) {
      state.dashboardRangeDays = previous.rangeDays;
      state.dashboardLevel = previous.level;
      if (location.hash === routeKey) {
        app.innerHTML = shell(renderPage(info, state.result || {}), state.user, state.user.role);
        bindPageInputs();
        toast(error.message, "error");
      }
    }
  }

  function managementPage(data, kind) {
    if (kind === "manage-courses") {
      const courses = Array.isArray(data.courses) ? data.courses : [];
      const archivedCourses = courses.filter(function (course) { return course.status === "Diarsipkan"; });
      const activeCourses = courses.filter(function (course) { return course.status !== "Diarsipkan"; });
      const isAdmin = state.user.role === "admin";
      const showingArchived = isAdmin && state.courseStatusFilter === "archived";
      const visibleCourses = isAdmin ? (showingArchived ? archivedCourses : activeCourses) : activeCourses;
      const filters = isAdmin
        ? '<div class="filter-tabs" role="group" aria-label="Filter status kelas"><button type="button" class="filter-tab ' + (!showingArchived ? "active" : "") + '" data-course-filter="active" aria-pressed="' + !showingArchived + '">Kelas Aktif & Draft <span>' + activeCourses.length + '</span></button><button type="button" class="filter-tab ' + (showingArchived ? "active" : "") + '" data-course-filter="archived" aria-pressed="' + showingArchived + '">Diarsipkan <span>' + archivedCourses.length + '</span></button></div>'
        : "";
      const emptyContent = showingArchived
        ? emptyState("Arsip masih kosong", "Kelas yang diarsipkan akan muncul di sini dan dapat dipulihkan sebagai Draft.", null)
        : emptyState("Belum ada kelas", "Buat kelas pertama untuk mulai menyusun kurikulum.", null);
      return pageHeading("Manajemen Kelas", "Kelola katalog, tingkat, mentor, dan publikasi kelas. Arsipkan kelas untuk menyembunyikannya dari member tanpa menghapus riwayat.", '<button class="btn btn-primary" data-action="new-course">' + icon("add") + 'Tambah Kelas</button>') +
        filters +
        (visibleCourses.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Nama Kelas</th><th>Tingkat</th><th>Mentor</th><th>Pelajaran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + visibleCourses.map(function (course) {
          const archived = course.status === "Diarsipkan";
          const archiveAction = isAdmin
            ? archived
              ? '<button class="btn btn-secondary btn-sm" data-action="restore-course" data-course="' + esc(course.id) + '" aria-label="Pulihkan ' + esc(course.title) + '">' + icon("unarchive") + 'Pulihkan</button>'
              : '<button class="btn btn-ghost btn-sm" data-action="archive-course" data-course="' + esc(course.id) + '" aria-label="Arsipkan ' + esc(course.title) + '">' + icon("archive") + 'Arsipkan</button>'
            : "";
          return "<tr><td><strong>" + esc(course.title) + "</strong></td><td>" + esc(course.level) + "</td><td>" + esc(course.mentor || "—") + "</td><td>" + esc(course.lessonCount || 0) + "</td><td>" + badge(course.status || "Draft", course.status === "Aktif" ? "success" : "") + '</td><td><div class="heading-actions"><button class="btn btn-secondary btn-sm" data-action="edit-course" data-course="' + esc(course.id) + '">Edit</button><button class="btn btn-secondary btn-sm" data-action="edit-curriculum" data-course="' + esc(course.id) + '">Kurikulum</button>' + archiveAction + '</div></td></tr>';
        }).join("") + "</tbody></table></div></div>" : '<div class="card">' + emptyContent + "</div>");
    }
    const users = Array.isArray(data.users) ? data.users : [];
    return pageHeading("Pengguna & Persetujuan", "Atur peran, status akun, dan akses kelas.") +
      (users.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Pengguna</th><th>Email</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + users.map(function (user) {
        return "<tr><td><strong>" + esc(user.name || user.nama) + "</strong></td><td>" + esc(user.email) + "</td><td>" + esc(user.role) + "</td><td>" + badge(user.status || "Menunggu", user.status === "Aktif" ? "success" : "pending") + '</td><td><button class="btn btn-secondary btn-sm" data-action="approve-user" data-email="' + esc(user.email) + '">Aktifkan</button></td></tr>';
      }).join("") + "</tbody></table></div></div>" : '<div class="card">' + emptyState("Belum ada pengguna", "Pengguna yang mendaftar akan tampil di sini.", null) + "</div>");
  }

  function quizManagementPage(data) {
    const quizzes = Array.isArray(data.quizzes) ? data.quizzes : [];
    return pageHeading("Manajemen Kuis", "Atur evaluasi, nilai minimum, dan pertanyaan untuk kelas.", '<button class="btn btn-primary" data-action="new-quiz">' + icon("add") + "Buat Kuis</button>") +
      (quizzes.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Nama Kuis</th><th>Kelas</th><th>Nilai Lulus</th><th>Soal</th><th>Status</th></tr></thead><tbody>' + quizzes.map(function (quiz) {
        return "<tr><td><strong>" + esc(quiz.title) + "</strong></td><td>" + esc(quiz.courseTitle || quiz.courseId) + "</td><td>" + esc(quiz.passingScore) + "</td><td>" + esc(quiz.questionCount || 0) + "</td><td>" + badge(quiz.status || "Draft", quiz.status === "Aktif" ? "success" : "") + "</td></tr>";
      }).join("") + "</tbody></table></div></div>" : '<div class="card">' + emptyState("Belum ada kuis", "Buat kuis dan hubungkan dengan kelas.", null) + "</div>");
  }

  function libraryManagementPage(data) {
    const items = Array.isArray(data.items) ? data.items : [];
    return pageHeading("Manajemen Skill & Prompt", "Kelola koleksi yang dapat dicari dan disalin member.", '<button class="btn btn-primary" data-action="new-library-item">' + icon("add") + "Tambah Item</button>") +
      (items.length ? '<div class="grid grid-3">' + items.map(function (item) {
        return '<article class="card skill-card"><div class="card-head">' + badge(item.type || "Skill", "lilac") + badge(item.status || "Draft", item.status === "Aktif" ? "success" : "") + '</div><h3>' + esc(item.title) + '</h3><p class="muted">' + esc(item.description || "") + '</p><div class="snippet">' + esc(item.content || "") + "</div></article>";
      }).join("") + "</div>" : '<div class="card">' + emptyState("Koleksi masih kosong", "Tambahkan skill atau prompt pertama.", null) + "</div>");
  }

  function curriculumManagementPage(data) {
    const course = data.course || {};
    const modules = Array.isArray(data.modules) ? data.modules : [];
    const materials = Array.isArray(data.materials) ? data.materials : [];
    const content = pageHeading("Kurikulum Kelas", "Atur modul, video YouTube, dan materi PDF untuk " + (course.title || "kelas ini") + ".", '<button class="btn btn-primary" data-action="new-module">' + icon("add") + 'Tambah Modul</button>') +
      '<div class="page-heading" style="margin-top:-10px"><div><p class="caption">Status kelas: ' + esc(course.status || "Draft") + ' · ' + (course.lessonCount || 0) + ' pelajaran</p></div><button class="btn btn-ghost btn-sm" data-route="manage-courses">' + icon("arrow_back") + 'Kembali ke kelas</button></div>' +
      (modules.length ? '<div class="stack">' + modules.map(function (module) {
        const lessonRows = (module.lessons || []).map(function (lesson) {
          const lessonMaterials = materials.filter(function (material) { return String(material.lessonId) === String(lesson.id); });
          const materialMarkup = lessonMaterials.length ? lessonMaterials.map(function (material) {
            return '<div>' + esc(material.title || material.fileName) + ' <button class="btn btn-ghost btn-sm" data-action="edit-material" data-lesson="' + esc(lesson.id) + '" data-material="' + esc(material.id) + '">Edit PDF</button></div>';
          }).join("") : "—";
          return '<tr><td><strong>' + esc(lesson.sortOrder) + ". " + esc(lesson.title) + '</strong><br><span class="caption">' + esc(lesson.duration) + " menit · " + (lesson.required ? "Wajib" : "Opsional") + '</span></td><td>' + (lesson.videoUrl ? "YouTube tersedia" : "Belum ada") + '</td><td>' + materialMarkup + '</td><td><div class="heading-actions"><button class="btn btn-secondary btn-sm" data-action="edit-lesson" data-module="' + esc(module.id) + '" data-lesson="' + esc(lesson.id) + '">Edit</button><button class="btn btn-secondary btn-sm" data-action="new-material" data-lesson="' + esc(lesson.id) + '">' + icon("upload_file") + 'Tambah PDF</button></div></td></tr>';
        }).join("");
        const lessonMarkup = lessonRows ? '<div class="table-wrap"><table><thead><tr><th>Pelajaran</th><th>Video</th><th>Materi PDF</th><th>Aksi</th></tr></thead><tbody>' + lessonRows + "</tbody></table></div>" :
          '<div class="empty-state"><p>Modul ini belum memiliki pelajaran.</p><button class="btn btn-secondary btn-sm" data-action="new-lesson" data-module="' + esc(module.id) + '">' + icon("add") + 'Tambah Pelajaran</button></div>';
        return '<section class="card"><div class="card-head"><div><p class="eyebrow">Modul ' + esc(module.sortOrder || "") + '</p><h2>' + esc(module.title) + '</h2><p class="caption">' + (module.required ? "Modul wajib" : "Modul opsional") + '</p></div><div class="heading-actions"><button class="btn btn-secondary btn-sm" data-action="edit-module" data-module="' + esc(module.id) + '">' + icon("edit") + 'Edit Modul</button><button class="btn btn-primary btn-sm" data-action="new-lesson" data-module="' + esc(module.id) + '">' + icon("add") + 'Tambah Pelajaran</button></div></div>' + lessonMarkup + "</section>";
      }).join("") + "</div>" : '<div class="card">' + emptyState("Belum ada modul", "Tambahkan modul pertama untuk menyusun silabus kelas.", null) + "</div>");
    return content;
  }

  function crmPage(data) {
    const contacts = Array.isArray(data.contacts) ? data.contacts : [];
    const campaigns = Array.isArray(data.campaigns) ? data.campaigns : [];
    const queueCount = Array.isArray(data.queue) ? data.queue.length : Number(data.queue) || 0;
    const whatsappConfigured = !!data.whatsappConfigured;
    const whatsappEnabled = !!data.whatsappEnabled;
    const actions = '<div class="heading-actions"><button class="btn btn-secondary" data-action="new-campaign" ' + (!whatsappEnabled ? "disabled" : "") + '>' + icon("campaign") + 'Buat Kampanye</button><button class="btn btn-primary" data-action="new-contact">' + icon("add") + 'Tambah Kontak</button></div>';
    return pageHeading("CRM Kontak & Notifikasi", "Kelola kontak, opt-out, status antrean, dan preferensi kanal.", actions) +
      '<div class="alert alert-info" style="margin-bottom:16px">' + icon("info") + "<span>" + (whatsappConfigured ? (whatsappEnabled ? "Pengiriman WhatsApp aktif melalui antrean terjadwal." : "Token tersedia, tetapi pengiriman WhatsApp sedang nonaktif.") : "Pengiriman WhatsApp nonaktif sampai token Fonnte dikonfigurasi melalui Script Properties.") + " Jangan memasukkan token pada halaman ini.</span></div>" +
      '<div class="grid grid-3" style="margin-bottom:16px">' + metric("Kontak", contacts.length, "Data CRM", "contacts", "lilac") + metric("Antrean", queueCount, "Menunggu proses", "schedule", "peach") + metric("WhatsApp", whatsappEnabled ? "Aktif" : "Nonaktif", whatsappConfigured ? (whatsappEnabled ? "Antrean terjadwal" : "Token tersedia") : "Menunggu konfigurasi", "chat", "rose") + "</div>" +
      (contacts.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>No. WA</th><th>Segmen</th><th>Promosi</th></tr></thead><tbody>' + contacts.map(function (contact) {
        const optedOut = String(contact.optOut || contact.OptOut || "").toUpperCase() === "YA";
        return "<tr><td>" + esc(contact.name || contact.Nama) + "</td><td>" + esc(contact.email || contact.Email) + "</td><td>" + esc(contact.phone || contact.NoWA) + "</td><td>" + esc(contact.segment || contact.Segmen) + "</td><td>" + (optedOut ? "Opt-out" : "Diizinkan") + ' <button class="btn btn-secondary btn-sm" data-action="toggle-opt-out" data-id="' + esc(contact.id) + '" data-opt-out="' + optedOut + '">' + (optedOut ? "Aktifkan" : "Opt-out") + "</button></td></tr>";
      }).join("") + "</tbody></table></div></div>" : '<div class="card">' + emptyState("Belum ada kontak CRM", "Kontak akan tersinkron dari pengguna yang terdaftar.", null) + "</div>") +
      (campaigns.length ? '<section class="card" style="margin-top:16px"><div class="card-head"><div><h2>Kampanye WhatsApp</h2><p class="caption">Status pengiriman dari antrean</p></div></div><div class="table-wrap"><table><thead><tr><th>Kampanye</th><th>Status</th><th>Terkirim</th><th>Gagal</th><th>Aksi</th></tr></thead><tbody>' + campaigns.map(function (campaign) {
        return "<tr><td>" + esc(campaign.title) + "</td><td>" + badge(campaign.status, campaign.status === "Berjalan" ? "pending" : campaign.status === "Selesai" ? "success" : "") + "</td><td>" + esc(campaign.sent) + " / " + esc(campaign.total) + "</td><td>" + esc(campaign.failed) + '</td><td>' + (campaign.status === "Berjalan" ? '<button class="btn btn-secondary btn-sm" data-action="stop-campaign" data-campaign="' + esc(campaign.id) + '">Hentikan</button>' : "—") + "</td></tr>";
      }).join("") + "</tbody></table></div></section>" : "");
  }

  function settingsPage(data) {
    const enabled = !!(data && data.whatsappEnabled);
    const emailEnabled = !!(data && data.emailEnabled);
    return pageHeading("Pengaturan Notifikasi", "Kelola kanal pengiriman notifikasi aplikasi.") +
      '<form class="card" id="notification-settings-form"><div class="card-head"><div><h2>Preferensi Notifikasi</h2><p class="caption">Token Fonnte hanya disimpan di Script Properties dan tidak ditampilkan.</p></div></div>' +
      '<label class="quiz-option"><input type="checkbox" name="emailEnabled" ' + (emailEnabled ? "checked" : "") + '><span><strong>Email</strong><br><span class="caption">Kirim notifikasi transaksi melalui Gmail.</span></span></label>' +
      '<label class="quiz-option" style="margin-top:10px"><input type="checkbox" name="whatsappEnabled" ' + (enabled ? "checked" : "") + ' ' + (!(data && data.whatsappConfigured) ? "disabled" : "") + '><span><strong>WhatsApp</strong><br><span class="caption">' + ((data && data.whatsappConfigured) ? "Fonnte terkonfigurasi." : "Nonaktif sampai pemilik mengatur token Fonnte di Script Properties.") + '</span></span></label>' +
      '<div class="form-actions"><button class="btn btn-secondary" type="button" data-action="refresh-settings">Muat Ulang</button><button class="btn btn-primary" type="submit">Simpan Preferensi</button></div></form>';
  }

  function announcementsPage(data) {
    const announcements = Array.isArray(data.announcements) ? data.announcements : [];
    const isAdmin = state.user.role === "admin";
    function audienceLabel(audience) {
      return audience === "member" ? "Member" : audience === "mentor" ? "Mentor" : "Semua pengguna";
    }
    function publishedDate(value) {
      const date = new Date(value);
      return isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
    }
    const announcementList = announcements.length
      ? '<div class="announcement-list">' + announcements.map(function (item) {
        return '<article class="card announcement-card"><div class="card-head"><div><p class="eyebrow">' + esc(audienceLabel(item.audience)) + '</p><h2>' + esc(item.title) + '</h2></div><span class="caption">' + esc(publishedDate(item.publishedAt)) + '</span></div><p class="announcement-body">' + esc(item.body) + '</p></article>';
      }).join("") + "</div>"
      : '<div class="card">' + emptyState("Belum ada pengumuman", "Pengumuman penting dari pengelola akan tampil di sini.", null) + "</div>";
    const form = isAdmin
      ? '<aside class="card"><div class="card-head"><div><h2>Buat pengumuman</h2><p class="caption">Pengumuman langsung diterbitkan dan tersimpan di database.</p></div>' + icon("campaign") + '</div><form id="announcement-form"><div class="field"><label for="announcement-title">Judul</label><input id="announcement-title" name="title" required maxlength="120"></div><div class="field" style="margin-top:14px"><label for="announcement-body">Isi pengumuman</label><textarea id="announcement-body" name="body" required maxlength="3000" rows="5"></textarea><span class="caption">Maksimal 3.000 karakter.</span></div><div class="field" style="margin-top:14px"><label for="announcement-audience">Tampilkan kepada</label><select id="announcement-audience" name="audience"><option value="all">Semua pengguna</option><option value="member">Member</option><option value="mentor">Mentor</option></select></div><div class="form-actions"><button class="btn btn-primary" type="submit">' + icon("send") + "Terbitkan</button></div></form></aside>"
      : "";
    const content = isAdmin
      ? '<div class="dashboard-grid"><section><div class="section-heading"><div><h2>Pengumuman terbaru</h2><p>Pengumuman yang sesuai dengan peran Anda.</p></div></div>' + announcementList + '</section>' + form + "</div>"
      : announcementList;
    return pageHeading("Notifikasi & Pengumuman", "Baca informasi penting dari pengelola portal.") + content;
  }

  function profilePage() {
    const user = state.user || {};
    const isDark = currentTheme === "dark";
    const role = roleLabel(user.role);
    return pageHeading("Profil & Preferensi", "Informasi akun dan preferensi tampilan portal.") +
      '<div class="grid grid-2"><section class="card"><div class="card-head"><div><h2>Informasi akun</h2><p class="caption">Identitas mengikuti akun Google yang digunakan untuk masuk.</p></div>' + icon("account_circle") + '</div><dl class="profile-details"><div><dt>Nama</dt><dd>' + esc(user.name || user.nama || "—") + '</dd></div><div><dt>Email</dt><dd>' + esc(user.email || "—") + '</dd></div><div><dt>Peran</dt><dd>' + esc(role) + '</dd></div></dl></section>' +
      '<section class="card"><div class="card-head"><div><h2>Preferensi tampilan</h2><p class="caption">Pilihan tema tersimpan di perangkat ini.</p></div>' + icon("contrast") + '</div><div class="preference-row"><div><strong class="preference-theme-label">Tema ' + (isDark ? "gelap" : "terang") + '</strong><p class="caption">Ubah tampilan portal sesuai kenyamanan Anda.</p></div><button type="button" class="btn btn-secondary preference-theme-button" data-action="toggle-theme" aria-pressed="' + isDark + '">' + icon(isDark ? "light_mode" : "dark_mode") + (isDark ? "Gunakan tema terang" : "Gunakan tema gelap") + '</button></div></section></div>';
  }

  function helpPage() {
    const faqs = [
      ["Saya tidak bisa masuk. Apa yang harus dilakukan?", "Pastikan Anda masuk dengan akun Google yang benar. Akun baru perlu disetujui admin sebelum dapat mengakses kelas."],
      ["Di mana saya melanjutkan kelas?", "Buka menu Kelas Saya atau gunakan tombol Lanjutkan Belajar di Beranda untuk kembali ke progres terakhir."],
      ["Bagaimana cara mendapatkan sertifikat?", "Selesaikan persyaratan kelas dan kuis yang diwajibkan. Sertifikat yang sudah terbit dapat dilihat di menu Sertifikat."],
      ["Bagaimana jika materi atau kuis tidak terbuka?", "Coba muat ulang halaman dan pastikan koneksi internet stabil. Jika masalah berlanjut, hubungi admin portal melalui saluran resmi."],
      ["Bagaimana cara membagikan karya?", "Kirim karya melalui menu Showcase. Karya akan tampil setelah ditinjau admin."]
    ];
    return pageHeading("Pusat Bantuan", "Jawaban singkat untuk pertanyaan umum penggunaan portal.") +
      '<section class="card faq-list" aria-label="Pertanyaan yang sering diajukan">' + faqs.map(function (item) {
        return "<details><summary>" + esc(item[0]) + "</summary><p>" + esc(item[1]) + "</p></details>";
      }).join("") + "</section>";
  }

  function guestPage() {
    const current = routeInfo().name;
    if (current === "catalog") {
      return '<div class="auth-layout"><section class="auth-aside"><div><div class="brand"><div class="brand-mark small">PK</div><span class="brand-name" style="color:#fff">PulangKerja</span></div><div style="margin-top:58px"><p class="eyebrow" style="color:#dddcff">Belajar setelah pulang kerja</p><h1>Bangun keterampilan, satu pelajaran dalam satu waktu.</h1><p>Jelajahi kelas video terstruktur, materi praktis, kuis, dan sertifikat kompetensi.</p></div></div><span class="caption" style="color:rgba(255,255,255,.72)">PulangKerja Digital Hub</span></section><main class="auth-main"><section style="width:min(100%,720px)">' +
        pageHeading("Katalog Kelas", "Pilih kelas sesuai tingkat dan tujuan belajar.") +
        '<div id="guest-courses" class="grid grid-2"><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div></div><button class="btn btn-primary" style="margin-top:16px" data-route="login">Masuk untuk Belajar</button></section></main></div>';
    }
    return '<div class="auth-layout auth-layout-login"><main class="auth-main"><section class="auth-card auth-card-login" aria-labelledby="login-title">' +
      '<div class="auth-login-hero"><div class="auth-login-brand"><div class="brand-mark small">PK</div><span>PulangKerja Digital Hub</span></div><p class="eyebrow auth-login-kicker">Belajar setelah pulang kerja</p><div class="auth-login-highlights" aria-label="Fitur pembelajaran"><span>Materi terarah</span><span>Kuis interaktif</span><span>Sertifikat kelas</span></div></div>' +
      '<div class="auth-login-form"><p class="eyebrow">Selamat datang kembali</p><h2 id="login-title">Masuk ke ruang belajar</h2><p class="muted">Lanjutkan kelas, pantau progres, dan raih sertifikat Anda.</p>' +
      (state.configError ? '<div class="alert alert-error" style="margin:16px 0">' + icon("warning") + '<div><strong>Backend belum terhubung</strong><p style="margin:5px 0 0">' + esc(state.configError) + '</p></div></div><p class="caption">URL backend akan diisi pada <code>frontend/js/config.js</code> setelah Web App GAS tersedia.</p>' : "") +
      '<div id="google-signin" class="google-signin-slot"></div><button class="google-button" id="google-login" ' + (!state.googleClientId || !googleIdentityInitialized ? "disabled" : "") + '>' + icon("login") + ' Lanjutkan dengan Google</button><p class="caption login-approval-note">Akun baru perlu persetujuan admin sebelum dapat mengakses kelas.</p><p class="caption login-catalog-link">Ingin melihat kelas lebih dulu? <button class="btn btn-ghost btn-sm" data-route="catalog">Jelajahi katalog</button></p></div></section></main></div>';
  }

  function dashboardFilters() {
    return { rangeDays: state.dashboardRangeDays, level: state.dashboardLevel };
  }

  function fetchDashboardReport(info, filters) {
    const action = info.name === "reports"
      ? "admin.reports"
      : state.user.role === "mentor" ? "mentor.dashboard" : "admin.dashboard";
    return DEMO ? demoRequest(action, filters) : request(action, filters, { noCache: true });
  }

  function pageCacheKey(info, routeKey) {
    const userKey = state.user.email || state.user.id || "";
    const context = ["dashboard", "reports"].includes(info.name) ? JSON.stringify(dashboardFilters()) : "";
    return "page:" + userKey + ":" + state.user.role + ":" + routeKey + ":" + context;
  }

  async function fetchForRoute(info) {
    if (DEMO) {
      const readDemo = DEMO_FROM_SHEETS
        ? function (action, data) { return request(action, data, { noCache: true }); }
        : demoRequest;
      if (info.name === "dashboard") {
        const action = state.user.role === "admin" ? "admin.dashboard" : state.user.role === "mentor" ? "mentor.dashboard" : "member.dashboard";
        return readDemo(action, dashboardFilters());
      }
      if (info.name === "reports") return readDemo("admin.reports", dashboardFilters());
      if (info.name === "catalog") return readDemo("public.catalog", {});
      if (info.name === "courses") return readDemo(DEMO_FROM_SHEETS ? "member.courses" : "public.catalog", {});
      if (info.name === "course") return readDemo("member.courseDetail", { courseId: info.id });
      if (info.name === "learn") return readDemo("member.course", { courseId: info.id });
      if (info.name === "library") return readDemo("library.list", {});
      if (info.name === "quiz") return readDemo("quiz.detail", { quizId: info.id });
      if (info.name === "certificates") return readDemo("member.certificates", {});
      if (info.name === "manage-courses") return demoRequest("admin.courses", {});
      if (info.name === "manage-curriculum") return demoRequest("admin.course.curriculum", { courseId: info.id });
      if (info.name === "manage-quizzes") return demoRequest("admin.quizzes", {});
      if (info.name === "manage-library") return demoRequest("admin.library", {});
      if (info.name === "manage-users") return demoRequest("admin.users", {});
      if (info.name === "showcase") return readDemo("member.showcase", {});
      if (info.name === "manage-showcase") return demoRequest("admin.showcase", {});
      if (info.name === "crm") return demoRequest("crm.contacts", {});
      if (info.name === "settings") return demoRequest("notifications.settings", {});
      if (info.name === "announcements") return readDemo("announcements.list", {});
      return {};
    }
    if (info.name === "dashboard") {
      if (state.user.role === "member") return request("member.dashboard", {}, { noCache: true });
      return fetchDashboardReport(info, dashboardFilters());
    }
    if (info.name === "reports") return fetchDashboardReport(info, dashboardFilters());
    if (info.name === "catalog" || info.name === "courses") return request(info.name === "courses" ? "member.courses" : "public.catalog", {}, { noCache: true });
    if (info.name === "course") return request(state.token ? "member.courseDetail" : "public.courseDetail", { courseId: info.id }, { noCache: true });
    if (info.name === "learn") return request("member.course", { courseId: info.id }, { noCache: true });
    if (info.name === "library") return request("library.list", {}, { noCache: true });
    if (info.name === "quiz") return request("quiz.detail", { quizId: info.id }, { noCache: true });
    if (info.name === "certificates") return request("member.certificates", {}, { noCache: true });
    if (info.name === "manage-courses") return request("admin.courses", {}, { noCache: true });
    if (info.name === "manage-curriculum") return request("admin.course.curriculum", { courseId: info.id }, { noCache: true });
    if (info.name === "manage-quizzes") return request("admin.quizzes", {}, { noCache: true });
    if (info.name === "manage-library") return request("admin.library", {}, { noCache: true });
    if (info.name === "manage-users") return request("admin.users", {}, { noCache: true });
    if (info.name === "showcase") return request("member.showcase", {}, { noCache: true });
    if (info.name === "manage-showcase") return request("admin.showcase", {}, { noCache: true });
    if (info.name === "crm") return request("crm.contacts", {}, { noCache: true });
    if (info.name === "settings") return request("notifications.settings", {}, { noCache: true });
    if (info.name === "announcements") return request("announcements.list", {}, { noCache: true });
    return {};
  }

  function loadRouteData(info, routeKey) {
    const cacheKey = pageCacheKey(info, routeKey);
    const cached = readCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL) return Promise.resolve(cached.value || {});
    const epoch = routeCacheEpoch;
    const requestKey = epoch + ":" + cacheKey;
    if (routeInFlight.has(requestKey)) return routeInFlight.get(requestKey);
    const task = fetchForRoute(info).then(function (data) {
      const value = data || {};
      if (epoch === routeCacheEpoch) {
        readCache.set(cacheKey, { at: Date.now(), value: value });
        persistRouteCache();
      }
      return value;
    }).finally(function () {
      routeInFlight.delete(requestKey);
    });
    routeInFlight.set(requestKey, task);
    return task;
  }

  function prefetchRoute(route) {
    if (!state.user || !route) return Promise.resolve();
    const path = String(route).replace(/^#?\/?/, "");
    const routeKey = "#/" + path;
    if (routeKey === location.hash) return Promise.resolve();
    const bits = path.split("/").filter(Boolean);
    const info = { name: bits[0] || "dashboard", id: bits[1] || "", extra: bits[2] || "" };
    const cacheKey = pageCacheKey(info, routeKey);
    const cached = readCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL) return Promise.resolve(cached.value);
    return loadRouteData(info, routeKey);
  }

  function scheduleRolePrefetch() {
    if (rolePrefetchStarted || !state.user || DEMO) return;
    rolePrefetchStarted = true;
    const routes = state.user.role === "member"
      ? ["courses", "showcase", "catalog", "library", "announcements"]
      : state.user.role === "mentor"
        ? ["reports", "manage-courses", "manage-quizzes", "manage-library", "announcements"]
        : ["reports", "manage-courses", "manage-users", "manage-showcase", "announcements"];
    const start = function () {
      (async function () {
        for (const route of routes) {
          try { await prefetchRoute(route); }
          catch (error) { console.warn("Prefetch menu dilewati:", route, error.message); }
        }
      })();
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 1800 });
    else window.setTimeout(start, 900);
  }

  function renderPage(info, data) {
    if (info.name === "dashboard") return state.user.role === "member" ? memberDashboard(data) : adminDashboard(data);
    if (info.name === "catalog" || info.name === "courses") return courseListPage(data, info.name === "courses" ? "Kelas Saya" : "Katalog Kelas");
    if (info.name === "course") return courseDetailPage(data, info);
    if (info.name === "learn") return learningPage(data, info);
    if (info.name === "library") return libraryPage(data);
    if (info.name === "showcase") return showcasePage(data);
    if (info.name === "quiz") return quizPage(data, info);
    if (info.name === "certificates") return certificatesPage(data);
    if (info.name === "manage-courses" || info.name === "manage-users") return managementPage(data, info.name);
    if (info.name === "manage-showcase") return showcaseManagementPage(data);
    if (info.name === "manage-curriculum") return curriculumManagementPage(data);
    if (info.name === "manage-quizzes") return quizManagementPage(data);
    if (info.name === "manage-library") return libraryManagementPage(data);
    if (info.name === "reports") return adminDashboard(data);
    if (info.name === "crm") return crmPage(data);
    if (info.name === "settings") return settingsPage(data);
    if (info.name === "announcements") return announcementsPage(data);
    if (info.name === "profile") return profilePage();
    if (info.name === "help") return helpPage();
    return '<div class="card">' + emptyState("Halaman tidak ditemukan", "Gunakan navigasi untuk kembali ke portal.", "dashboard", "Ke Beranda") + "</div>";
  }

  async function render() {
    const info = routeInfo();
    const routeKey = location.hash;
    state.route = info.name;
    app.classList.remove("is-refreshing");
    if (DEMO) {
      const banner = DEMO_FROM_SHEETS
        ? "Mode pratinjau Member — data contoh dibaca dari Sheets; hanya-baca"
        : "Mode pratinjau — data contoh, tidak tersimpan";
      document.body.insertAdjacentHTML("beforeend", document.querySelector(".demo-banner") ? "" : '<div class="demo-banner">' + esc(banner) + "</div>");
    }
    if (!state.user) {
      app.innerHTML = guestPage();
      if (info.name === "catalog") loadGuestCatalog();
      return;
    }
    if (["manage-courses", "manage-curriculum", "manage-quizzes", "manage-library"].includes(info.name) && !["admin", "mentor"].includes(state.user.role)) return go("dashboard");
    if (info.name === "manage-showcase" && state.user.role !== "admin") return go("dashboard");
    if (["manage-users", "crm", "settings"].includes(info.name) && state.user.role !== "admin") return go("dashboard");
    const cacheKey = pageCacheKey(info, routeKey);
    const cachedPage = readCache.get(cacheKey);
    const hasCachedPage = Boolean(cachedPage);
    if (hasCachedPage) {
      state.result = cachedPage.value || {};
      app.innerHTML = shell(renderPage(info, state.result), state.user, state.user.role);
      bindPageInputs();
      if (Date.now() - cachedPage.at < CACHE_TTL) return;
      app.classList.add("is-refreshing");
    } else {
      app.innerHTML = shell('<div class="grid grid-2"><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div></div>', state.user, state.user.role);
    }
    try {
      const data = await fetchForRoute(info);
      if (location.hash !== routeKey) return;
      state.result = data || {};
      if (DEMO_FROM_SHEETS && info.name === "dashboard" && state.result.user) {
        state.user = Object.assign({}, state.user, state.result.user);
      }
      readCache.set(cacheKey, { at: Date.now(), value: state.result });
      app.classList.remove("is-refreshing");
      app.innerHTML = shell(renderPage(info, state.result), state.user, state.user.role);
      bindPageInputs();
    } catch (error) {
      if (location.hash !== routeKey) return;
      app.classList.remove("is-refreshing");
      if (hasCachedPage) {
        toast("Data belum diperbarui: " + error.message, "warning");
        return;
      }
      app.innerHTML = shell(errorState(error, true), state.user, state.user.role);
    }
  }

  async function loadGuestCatalog() {
    const host = document.getElementById("guest-courses");
    if (!host) return;
    try {
      const data = await request("public.catalog", {}, { noCache: true });
      host.innerHTML = (data.courses || []).length ? data.courses.map(courseCard).join("") : emptyState("Kelas belum tersedia", "Silakan kembali lagi nanti.", null);
    } catch (error) {
      host.innerHTML = '<div class="alert alert-error">' + esc(error.message) + "</div>";
    }
  }

  function bindPageInputs() {
    const search = document.getElementById("library-search") || document.getElementById("course-search");
    if (search) search.addEventListener("input", function () {
      state.search = search.value;
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(function () {
        const results = document.querySelector(".library-results");
        if (results) results.innerHTML = libraryResultsMarkup((state.result && state.result.items) || [], state.category || "Semua");
        const courseResults = document.querySelector(".course-results");
        if (courseResults) courseResults.innerHTML = courseResultsMarkup(state.result || {});
      }, 120);
    });
    const settingsForm = document.getElementById("notification-settings-form");
    if (settingsForm) settingsForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = settingsForm.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await request("notifications.settings.save", {
          emailEnabled: settingsForm.elements.emailEnabled.checked,
          whatsappEnabled: settingsForm.elements.whatsappEnabled.checked
        }, { noCache: true });
        readCache.clear();
        toast("Preferensi notifikasi berhasil disimpan.", "success");
        render();
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
    const announcementForm = document.getElementById("announcement-form");
    if (announcementForm) announcementForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = announcementForm.querySelector('[type="submit"]');
      const values = new FormData(announcementForm);
      button.disabled = true;
      try {
        const result = await request("announcements.save", {
          title: String(values.get("title") || "").trim(),
          body: String(values.get("body") || "").trim(),
          audience: String(values.get("audience") || "all")
        }, { noCache: true });
        clearReadCache();
        toast(result.message || "Pengumuman berhasil diterbitkan.", "success");
        go("announcements");
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
      }
    });
    const globalSearch = document.getElementById("global-search");
    if (globalSearch) globalSearch.addEventListener("input", function () {
      state.search = globalSearch.value;
      window.clearTimeout(state.globalSearchTimer);
      state.globalSearchTimer = window.setTimeout(function () {
        if (routeInfo().name === "library") {
          const results = document.querySelector(".library-results");
          if (results) results.innerHTML = libraryResultsMarkup((state.result && state.result.items) || [], state.category || "Semua");
        } else {
          go("catalog");
        }
      }, 220);
    });
  }

  function initGoogleButton() {
    const button = document.getElementById("google-login");
    if (!button || !state.googleClientId) return;
    const googleId = window.google && window.google.accounts && window.google.accounts.id;
    if (!googleId) {
      button.disabled = true;
      return;
    }
    if (!googleIdentityInitialized) {
      googleId.initialize({
        client_id: state.googleClientId,
        callback: handleGoogleCredential,
        auto_select: false,
        cancel_on_tap_outside: true
      });
      googleIdentityInitialized = true;
    }
    button.disabled = false;
  }

  function startGoogleSignIn() {
    const googleId = window.google && window.google.accounts && window.google.accounts.id;
    if (!googleIdentityInitialized || !googleId) {
      toast("Layanan Google Sign-In belum termuat. Periksa koneksi lalu muat ulang.", "error");
      return;
    }
    googleId.prompt();
  }

  async function handleGoogleCredential(response) {
    if (!response || !response.credential) {
      toast("Google tidak mengembalikan token identitas.", "error");
      return;
    }
    try {
      const result = await request("auth.googleSignIn", { idToken: response.credential }, { noCache: true });
      if (result.status === "pending" || result.user && result.user.status === "pending") {
        state.pendingUser = result.user || {};
        app.innerHTML = '<main class="auth-main"><section class="auth-card"><div class="empty-icon">' + icon("hourglass_top") + '</div><h2>Akun menunggu persetujuan</h2><p class="muted">Admin akan meninjau permintaan akses Anda. Anda belum dapat membuka materi sampai akun diaktifkan.</p><button class="btn btn-secondary" data-action="signout-google">Keluar</button></section></main>';
        return;
      }
      if (!result.token || !result.user) throw apiError("Backend tidak mengembalikan sesi pengguna yang valid.");
      state.token = result.token;
      state.user = result.user;
      sessionStorage.setItem(SESSION_KEY, result.token);
      saveSessionUser(state.user);
      clearReadCache();
      history.replaceState(null, "", location.pathname + location.search + "#/dashboard");
      toast("Berhasil masuk.", "success");
      render();
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function boot() {
    let verifySessionInBackground = false;
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch(function (error) {
        console.error("Service worker gagal didaftarkan:", error);
      });
    }
    window.addEventListener("beforeinstallprompt", function (event) {
      event.preventDefault();
      state.deferredInstallPrompt = event;
    });
    if (!DEMO && GAS_URL) {
      state.googleClientId = GOOGLE_CLIENT_ID || "";
      try {
        if (state.token) {
          const cachedUser = readSessionUser();
          if (cachedUser) {
            state.user = cachedUser;
            restoreRouteCache();
            verifySessionInBackground = true;
          } else {
            const auth = await request("auth.me", {}, { noCache: true });
            state.user = auth.user || auth;
            if (state.user.status && state.user.status !== "active") {
              sessionStorage.removeItem(SESSION_KEY);
              sessionStorage.removeItem(USER_KEY);
              state.token = null;
              state.user = null;
            } else {
              saveSessionUser(state.user);
              restoreRouteCache();
            }
          }
        }
        if (state.googleClientId && !window.google) {
          const script = document.createElement("script");
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true;
          script.defer = true;
          script.onload = initGoogleButton;
          script.onerror = function () { state.configError = "Google Sign-In gagal dimuat."; render(); };
          document.head.appendChild(script);
        }
      } catch (error) {
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(USER_KEY);
        state.token = null;
        state.user = null;
        state.configError = error.message;
      }
    } else if (!DEMO) {
      state.configError = "Backend belum dikonfigurasi.";
    }
    window.addEventListener("hashchange", render);
    render();
    initGoogleButton();
    if (verifySessionInBackground && state.token) {
      const token = state.token;
      request("auth.me", {}, { noCache: true }).then(function (auth) {
        if (state.token !== token) return;
        const verifiedUser = auth.user || auth;
        if (!verifiedUser.email || verifiedUser.status && verifiedUser.status !== "active") {
          sessionStorage.removeItem(SESSION_KEY);
          sessionStorage.removeItem(USER_KEY);
          clearReadCache();
          state.token = null;
          state.user = null;
          render();
          return;
        }
        const previousUser = state.user;
        state.user = verifiedUser;
        saveSessionUser(verifiedUser);
        if (previousUser.email !== verifiedUser.email || previousUser.role !== verifiedUser.role) {
          const previousCacheKey = routeCacheStorageKey(previousUser);
          if (previousCacheKey && previousCacheKey !== routeCacheStorageKey(verifiedUser)) {
            try {
              sessionStorage.removeItem(previousCacheKey);
            } catch (storageError) {
              console.warn("Cache halaman sesi sebelumnya gagal dihapus:", storageError);
            }
          }
          clearReadCache();
          render();
        } else if (previousUser.name !== verifiedUser.name || previousUser.status !== verifiedUser.status) {
          render();
        }
      }).catch(function (error) {
        if (state.token !== token) return;
        if (error.code === "UNAUTHENTICATED" || error.code === "ACCOUNT_INACTIVE" || error.code === "FORBIDDEN") {
          sessionStorage.removeItem(SESSION_KEY);
          sessionStorage.removeItem(USER_KEY);
          clearReadCache();
          state.token = null;
          state.user = null;
          render();
          return;
        }
        console.warn("Sesi ditampilkan dari cache; verifikasi tertunda:", error.message);
        toast("Koneksi lambat; sesi akan diverifikasi kembali saat koneksi pulih.", "warning");
      });
    }
  }

  async function handleAction(target) {
    const action = target.dataset.action;
    const courseId = target.dataset.course || routeInfo().id;
    if (action === "toggle-theme") {
      const nextTheme = currentTheme === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      document.querySelectorAll('[data-action="toggle-theme"]').forEach(function (button) {
        const label = nextTheme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode malam";
        const text = button.classList.contains("preference-theme-button")
          ? (nextTheme === "dark" ? "Gunakan tema terang" : "Gunakan tema gelap")
          : "";
        button.innerHTML = icon(nextTheme === "dark" ? "light_mode" : "dark_mode") + text;
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-pressed", String(nextTheme === "dark"));
        button.title = label;
      });
      document.querySelectorAll(".preference-theme-label").forEach(function (label) {
        label.textContent = "Tema " + (nextTheme === "dark" ? "gelap" : "terang");
      });
      try {
        localStorage.setItem(THEME_KEY, nextTheme);
      } catch (error) {
        console.error("Preferensi tema gagal disimpan:", error);
        toast("Tema berubah, tetapi preferensi tidak dapat disimpan di perangkat ini.", "warning");
      }
      return;
    }
    if (action === "toggle-sidebar" || action === "close-sidebar") {
      state.sidebarOpen = action === "toggle-sidebar" ? !state.sidebarOpen : false;
      const sidebarElement = document.querySelector(".sidebar");
      const overlay = document.querySelector(".mobile-overlay");
      if (sidebarElement) sidebarElement.classList.toggle("open", state.sidebarOpen);
      if (overlay) overlay.classList.toggle("show", state.sidebarOpen);
      return;
    }
    if (action === "toggle-mobile-menu" || action === "close-mobile-menu") {
      setMobileMenuOpen(action === "toggle-mobile-menu" ? !state.mobileMenuOpen : false);
      return;
    }
    if (action === "retry") { readCache.clear(); render(); return; }
    if (action === "logout" || action === "signout-google") {
      const logoutRequest = !DEMO && state.token ? request("auth.logout", {}, { noCache: true }) : null;
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(USER_KEY);
      clearReadCache();
      state.user = null;
      state.token = null;
      state.pendingUser = null;
      state.quizAnswers = {};
      state.quizResult = null;
      go("login");
      render();
      if (logoutRequest) logoutRequest.catch(function (error) { console.error("Logout backend gagal:", error.message); });
      return;
    }
    if (action === "open-course") { go("course/" + encodeURIComponent(courseId || "c1")); return; }
    if (action === "continue-course") {
      const modules = state.result && state.result.modules || [];
      const lessons = [];
      modules.forEach(function (module) { (module.lessons || []).forEach(function (lesson) { lessons.push(lesson); }); });
      const lesson = lessons.find(function (item) { return !item.completed; }) || lessons[0];
      if (!lesson) return toast("Belum ada pelajaran pada kelas ini.", "warning");
      go("learn/" + encodeURIComponent(courseId || state.result.course.id) + "/" + encodeURIComponent(lesson.id));
      return;
    }
    if (action === "enroll") {
      if (!state.user) return go("login");
      try {
        const result = await request("member.enroll", { courseId: courseId }, { noCache: true });
        toast(result.message || "Pendaftaran kelas berhasil.", "success");
        go("course/" + encodeURIComponent(courseId));
      } catch (error) { toast(error.message, "error"); }
      return;
    }
    if (action === "open-lesson") { go("learn/" + encodeURIComponent(target.dataset.course || routeInfo().id) + "/" + encodeURIComponent(target.dataset.lesson)); return; }
    if (action === "open-quiz") { state.quizResult = null; state.quizAnswers = {}; go("quiz/" + encodeURIComponent(target.dataset.quiz || "q1")); return; }
    if (action === "back-to-course") {
      if (state.quizCourseId) go("learn/" + encodeURIComponent(state.quizCourseId));
      else go("courses");
      return;
    }
    if (action === "prev-lesson") {
      const lesson = adjacentLesson(-1);
      if (lesson) go("learn/" + encodeURIComponent(courseId) + "/" + encodeURIComponent(lesson.id));
      else toast("Ini adalah pelajaran pertama pada modul.", "info");
      return;
    }
    if (action === "complete-lesson") {
      if (!target.dataset.lesson) return toast("ID pelajaran tidak tersedia.", "error");
      try {
        await request("member.progress.save", { courseId: courseId, lessonId: target.dataset.lesson, completed: true }, { noCache: true });
        readCache.clear();
        toast("Progres pelajaran tersimpan.", "success");
        const next = adjacentLesson(1);
        if (next) go("learn/" + encodeURIComponent(courseId) + "/" + encodeURIComponent(next.id));
        else go("course/" + encodeURIComponent(courseId));
      } catch (error) { toast(error.message, "error"); }
      return;
    }
    if (action === "download-file" || action === "download-certificate") {
      const url = target.dataset.fileUrl || target.dataset.url;
      if (!url) return toast("Tautan berkas belum tersedia.", "warning");
      try { const parsed = new URL(url); if (parsed.protocol !== "https:") throw new Error(); window.open(parsed.href, "_blank", "noopener,noreferrer"); }
      catch (_) { toast("Tautan berkas tidak valid.", "error"); }
      return;
    }
    if (action === "submit-quiz") {
      const info = routeInfo();
      const quiz = state.result && state.result.quiz;
      const questions = quiz && quiz.questions || [];
      if (questions.some(function (question) { return state.quizAnswers[question.id] == null; })) {
        return toast("Jawab semua pertanyaan sebelum mengirim kuis.", "warning");
      }
      target.disabled = true;
      try {
        const result = await request("quiz.submit", { quizId: target.dataset.quiz || info.id, answers: state.quizAnswers }, { noCache: true });
        state.quizResult = result.result || result;
        readCache.clear();
        render();
      } catch (error) { toast(error.message, "error"); target.disabled = false; }
      return;
    }
    if (action === "retry-quiz") { state.quizResult = null; state.quizAnswers = {}; render(); return; }
    if (action === "approve-user") {
      try {
        await request("admin.user.update", { email: target.dataset.email, status: "active" }, { noCache: true });
        toast("Akun berhasil diaktifkan.", "success");
        readCache.clear();
        render();
      } catch (error) { toast(error.message, "error"); }
      return;
    }
    if (action === "new-showcase") { showShowcaseForm(); return; }
    if (action === "review-showcase") {
      const status = target.dataset.status;
      if (status === "rejected" && !window.confirm("Tolak karya ini? Karya tidak akan tampil untuk member.")) return;
      target.disabled = true;
      try {
        const result = await request("admin.showcase.review", { id: target.dataset.id, status: status }, { noCache: true });
        readCache.clear();
        toast(result.message || "Status karya diperbarui.", "success");
        render();
      } catch (error) { toast(error.message, "error"); target.disabled = false; }
      return;
    }
    if (action === "new-course") { showCourseForm(); return; }
    if (action === "edit-course") { showCourseForm(target.dataset.course); return; }
    if (action === "archive-course") {
      if (state.user.role !== "admin") return toast("Hanya admin yang dapat mengarsipkan kelas.", "error");
      const course = (state.result.courses || []).find(function (item) { return item.id === target.dataset.course; });
      if (!course) return toast("Kelas tidak ditemukan. Muat ulang daftar kelas lalu coba lagi.", "error");
      if (!window.confirm('Arsipkan kelas "' + course.title + '"? Kelas tidak akan muncul di katalog member, tetapi enrollment, progres, kuis, dan sertifikat tetap disimpan. Kelas dapat dipulihkan dari tab Diarsipkan sebagai Draft.')) return;
      target.disabled = true;
      try {
        const result = await request("admin.course.archive", { courseId: course.id }, { noCache: true });
        clearReadCache();
        toast(result.message || "Kelas berhasil diarsipkan.", "success");
        render();
      } catch (error) {
        toast(error.message, "error");
        target.disabled = false;
      }
      return;
    }
    if (action === "restore-course") {
      if (state.user.role !== "admin") return toast("Hanya admin yang dapat memulihkan kelas.", "error");
      const course = (state.result.courses || []).find(function (item) { return item.id === target.dataset.course; });
      if (!course) return toast("Kelas tidak ditemukan. Muat ulang daftar kelas lalu coba lagi.", "error");
      target.disabled = true;
      try {
        const result = await request("admin.course.restore", { courseId: course.id }, { noCache: true });
        clearReadCache();
        toast(result.message || "Kelas dipulihkan sebagai Draft.", "success");
        render();
      } catch (error) {
        toast(error.message, "error");
        target.disabled = false;
      }
      return;
    }
    if (action === "edit-curriculum") { go("manage-curriculum/" + encodeURIComponent(target.dataset.course)); return; }
    if (action === "new-module") { showModuleForm(courseId); return; }
    if (action === "edit-module") { showModuleForm(courseId, target.dataset.module); return; }
    if (action === "new-lesson") { showLessonForm(courseId, target.dataset.module); return; }
    if (action === "edit-lesson") { showLessonForm(courseId, target.dataset.module, target.dataset.lesson); return; }
    if (action === "new-material") { showMaterialForm(courseId, target.dataset.lesson); return; }
    if (action === "edit-material") { showMaterialForm(courseId, target.dataset.lesson, target.dataset.material); return; }
    if (action === "new-quiz") { showQuizForm(); return; }
    if (action === "new-library-item") { showLibraryForm(); return; }
    if (action === "new-contact") { showContactForm(); return; }
    if (action === "new-campaign") { showCampaignForm(); return; }
    if (action === "toggle-opt-out") {
      try {
        await request("crm.contact.optOut", { id: target.dataset.id, optOut: target.dataset.optOut !== "true" }, { noCache: true });
        readCache.clear();
        toast("Preferensi promosi kontak diperbarui.", "success");
        render();
      } catch (error) { toast(error.message, "error"); }
      return;
    }
    if (action === "stop-campaign") {
      try {
        await request("notifications.campaign.stop", { campaignId: target.dataset.campaign }, { noCache: true });
        readCache.clear();
        toast("Antrean kampanye yang belum dikirim dihentikan.", "success");
        render();
      } catch (error) { toast(error.message, "error"); }
      return;
    }
    if (action === "refresh-settings") { readCache.clear(); render(); return; }
    if (action === "export-report") return exportDashboardReport();
    if (target.dataset.copy) {
      const item = (state.result.items || []).find(function (entry) { return entry.id === target.dataset.copy; });
      if (!item) return toast("Isi item tidak ditemukan.", "error");
      try { await navigator.clipboard.writeText(item.content || ""); toast("Berhasil disalin ke clipboard.", "success"); }
      catch (_) { toast("Clipboard tidak tersedia. Salin teks dari detail item.", "error"); }
    }
  }

  function showShowcaseForm() {
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="showcase">' + icon("arrow_back") + 'Kembali ke Showcase</button><p class="eyebrow" style="margin-top:12px">Showcase komunitas</p><h1>Bagikan karya web</h1><p>Karya baru akan tampil setelah ditinjau admin. Pastikan tautan demo dapat dibuka publik.</p></div></div>' +
      '<form class="card" id="showcase-form"><div class="form-grid"><div class="field wide"><label for="showcase-title">Nama karya</label><input id="showcase-title" name="title" required maxlength="120" placeholder="Contoh: Dashboard inventaris UMKM"></div>' +
      '<div class="field wide"><label for="showcase-description">Ceritakan karya Anda</label><textarea id="showcase-description" name="description" required maxlength="1000" placeholder="Jelaskan masalah yang dibantu dan fitur utama karya ini."></textarea></div>' +
      '<div class="field wide"><label for="showcase-demo-url">Tautan demo web</label><input id="showcase-demo-url" name="demoUrl" type="url" required maxlength="2048" placeholder="https://contohanda.com"><span class="caption">Gunakan HTTPS dan pastikan pengunjung dapat mengakses demo.</span></div>' +
      '<div class="field wide"><label for="showcase-source-url">Tautan kode sumber <span class="muted">(opsional)</span></label><input id="showcase-source-url" name="sourceUrl" type="url" maxlength="2048" placeholder="https://github.com/anda/proyek"></div></div>' +
      '<div class="form-actions"><button class="btn btn-secondary" type="button" data-route="showcase">Batal</button><button class="btn btn-primary" type="submit">' + icon("send") + "Kirim untuk ditinjau</button></div></form>";
    app.innerHTML = shell(content, state.user, state.user.role);
    const form = app.querySelector("#showcase-form");
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const values = new FormData(form);
      const demoUrl = String(values.get("demoUrl") || "").trim();
      const sourceUrl = String(values.get("sourceUrl") || "").trim();
      function isSecureUrl(value) {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" && parsed.hostname.indexOf(".") > 0 && !parsed.username && !parsed.password;
        } catch (error) { return false; }
      }
      if (!isSecureUrl(demoUrl) || (sourceUrl && !isSecureUrl(sourceUrl))) {
        toast("Tautan demo dan kode sumber harus berupa URL HTTPS yang valid.", "warning");
        return;
      }
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const result = await request("member.showcase.submit", {
          title: String(values.get("title") || "").trim(),
          description: String(values.get("description") || "").trim(),
          demoUrl: demoUrl,
          sourceUrl: sourceUrl
        }, { noCache: true });
        readCache.clear();
        toast(result.message || "Karya dikirim untuk ditinjau admin.", "success");
        go("showcase");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  async function showCourseForm(courseId) {
    const course = (state.result.courses || []).find(function (item) { return item.id === courseId; }) || {};
    const archivedStatusOption = course.status === "Diarsipkan" ? "<option>Diarsipkan</option>" : "";
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-courses">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Manajemen kelas</p><h1>" + (courseId ? "Edit Kelas" : "Tambah Kelas") + '</h1><p>Informasi kelas dan tingkat pembelajaran.</p></div></div>' +
      '<form class="card" id="course-form"><div class="form-grid"><div class="field wide"><label for="course-title">Nama kelas</label><input id="course-title" name="title" required maxlength="120" value="' + esc(course.title || "") + '"></div><div class="field"><label for="course-level">Tingkat</label><select id="course-level" name="level" required><option>Pemula</option><option>Menengah</option><option>Tingkat Lanjut</option></select></div><div class="field"><label for="course-status">Status publikasi</label><select id="course-status" name="status"><option>Draft</option><option>Aktif</option>' + archivedStatusOption + '</select></div><div class="field wide"><label for="course-description">Deskripsi</label><textarea id="course-description" name="description" maxlength="1000">' + esc(course.description || "") + '</textarea></div></div><div class="form-actions"><button type="button" class="btn btn-secondary" data-route="manage-courses">Batal</button><button class="btn btn-primary" type="submit">Simpan Kelas</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    const form = document.getElementById("course-form");
    if (course.level) form.elements.level.value = course.level;
    if (course.status) form.elements.status.value = course.status;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      const formData = new FormData(form);
      try {
        await request("admin.course.save", { id: courseId || "", title: formData.get("title").trim(), level: formData.get("level"), status: formData.get("status"), description: formData.get("description").trim() }, { noCache: true });
        readCache.clear();
        toast("Kelas berhasil disimpan.", "success");
        go("manage-courses");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showModuleForm(courseId, moduleId) {
    const data = state.result || {};
    const module = (data.modules || []).find(function (item) { return item.id === moduleId; }) || {};
    const course = data.course || {};
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-curriculum/' + esc(courseId) + '">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Kurikulum · " + esc(course.title || "") + '</p><h1>' + (moduleId ? "Edit Modul" : "Tambah Modul") + '</h1></div></div>' +
      '<form class="card" id="module-form"><div class="form-grid"><div class="field wide"><label>Nama modul</label><input name="title" required maxlength="160" value="' + esc(module.title || "") + '"></div><div class="field"><label>Urutan</label><input name="sortOrder" type="number" min="1" max="500" required value="' + esc(module.sortOrder || ((data.modules || []).length + 1)) + '"></div><label class="quiz-option"><input name="required" type="checkbox" ' + (module.required === false ? "" : "checked") + '><span>Modul wajib diselesaikan untuk sertifikat</span></label></div><div class="form-actions"><button class="btn btn-secondary" type="button" data-route="manage-curriculum/' + esc(courseId) + '">Batal</button><button class="btn btn-primary" type="submit">Simpan Modul</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#module-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await request("admin.module.save", {
          id: moduleId || "", courseId: courseId, title: String(values.get("title")).trim(),
          sortOrder: Number(values.get("sortOrder")), required: form.elements.required.checked
        }, { noCache: true });
        readCache.clear();
        toast("Modul berhasil disimpan.", "success");
        go("manage-curriculum/" + encodeURIComponent(courseId));
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showLessonForm(courseId, moduleId, lessonId) {
    const data = state.result || {};
    const modules = data.modules || [];
    let lesson = null;
    modules.forEach(function (module) {
      (module.lessons || []).forEach(function (item) { if (item.id === lessonId) lesson = item; });
    });
    const course = data.course || {};
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-curriculum/' + esc(courseId) + '">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Kurikulum · " + esc(course.title || "") + '</p><h1>' + (lessonId ? "Edit Pelajaran" : "Tambah Pelajaran") + '</h1></div></div>' +
      '<form class="card" id="lesson-form"><div class="form-grid"><div class="field"><label>Modul</label><select name="moduleId" required>' + modules.map(function (module) { return '<option value="' + esc(module.id) + '" ' + (module.id === moduleId ? "selected" : "") + ">" + esc(module.title) + "</option>"; }).join("") + '</select></div><div class="field"><label>Urutan</label><input name="sortOrder" type="number" min="1" max="500" required value="' + esc(lesson ? lesson.sortOrder : 1) + '"></div>' +
      '<div class="field wide"><label>Judul pelajaran</label><input name="title" required maxlength="160" value="' + esc(lesson ? lesson.title : "") + '"></div><div class="field wide"><label>URL video YouTube</label><input name="videoUrl" type="url" required placeholder="https://youtu.be/..." value="' + esc(lesson ? lesson.videoUrl : "") + '"><span class="caption">Tautan YouTube biasa, youtu.be, atau embed.</span></div><div class="field"><label>Durasi (menit)</label><input name="duration" type="number" min="1" max="600" required value="' + esc(lesson ? lesson.duration : 10) + '"></div><label class="quiz-option"><input name="required" type="checkbox" ' + (!lesson || lesson.required ? "checked" : "") + '><span>Pelajaran wajib untuk sertifikat</span></label></div><div class="form-actions"><button class="btn btn-secondary" type="button" data-route="manage-curriculum/' + esc(courseId) + '">Batal</button><button class="btn btn-primary" type="submit">Simpan Pelajaran</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#lesson-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await request("admin.lesson.save", {
          id: lessonId || "", courseId: courseId, moduleId: values.get("moduleId"),
          title: String(values.get("title")).trim(), videoUrl: String(values.get("videoUrl")).trim(),
          duration: Number(values.get("duration")), sortOrder: Number(values.get("sortOrder")),
          required: form.elements.required.checked
        }, { noCache: true });
        readCache.clear();
        toast("Pelajaran berhasil disimpan.", "success");
        go("manage-curriculum/" + encodeURIComponent(courseId));
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showMaterialForm(courseId, lessonId, materialId) {
    const data = state.result || {};
    const material = (data.materials || []).find(function (item) { return item.id === materialId; }) || {};
    const lessons = [];
    (data.modules || []).forEach(function (module) {
      (module.lessons || []).forEach(function (lesson) { lessons.push({ id: lesson.id, title: module.title + " · " + lesson.title }); });
    });
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-curriculum/' + esc(courseId) + '">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Materi unduhan</p><h1>" + (materialId ? "Edit Materi PDF" : "Tambah Materi PDF") + '</h1><p>File harus PDF, maksimal 25 MB, dan berada di folder Materi aplikasi pada Google Drive.</p></div></div>' +
      '<form class="card" id="material-form"><div class="form-grid"><div class="field wide"><label>Pelajaran</label><select name="lessonId" required>' + lessons.map(function (lesson) { return '<option value="' + esc(lesson.id) + '" ' + (lesson.id === lessonId ? "selected" : "") + ">" + esc(lesson.title) + "</option>"; }).join("") + '</select></div><div class="field wide"><label>Nama materi</label><input name="title" required maxlength="160" value="' + esc(material.title || "") + '"></div><div class="field wide"><label>ID atau URL file Google Drive</label><input name="driveFileId" required value="' + esc(material.driveFileId || "") + '"><span class="caption">Upload file ke folder Materi, lalu salin ID dari URL Drive.</span></div><label class="quiz-option"><input name="required" type="checkbox" ' + (!materialId || material.required ? "checked" : "") + '><span>Materi wajib</span></label></div><div class="form-actions"><button class="btn btn-secondary" type="button" data-route="manage-curriculum/' + esc(courseId) + '">Batal</button><button class="btn btn-primary" type="submit">Simpan PDF</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#material-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await request("admin.material.save", {
          id: materialId || "", courseId: courseId, lessonId: values.get("lessonId"),
          title: String(values.get("title")).trim(), driveFileId: String(values.get("driveFileId")).trim(),
          required: form.elements.required.checked
        }, { noCache: true });
        readCache.clear();
        toast("Materi PDF berhasil disimpan.", "success");
        go("manage-curriculum/" + encodeURIComponent(courseId));
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showQuizForm() {
    const courses = state.result && state.result.courses || [];
    if (!courses.length) return toast("Buat kelas terlebih dahulu sebelum membuat kuis.", "warning");
    const questionMarkup = function (index) {
      return '<section class="card question-editor" style="background:#fcf8ff"><div class="card-head"><h3>Pertanyaan ' + (index + 1) + '</h3><span class="caption">Pilih kunci jawaban A–D</span></div><div class="form-grid">' +
        '<div class="field wide"><label>Pertanyaan</label><textarea name="prompt" required maxlength="2000"></textarea></div>' +
        '<div class="field"><label>Opsi A</label><input name="optionA" required maxlength="500"></div><div class="field"><label>Opsi B</label><input name="optionB" required maxlength="500"></div>' +
        '<div class="field"><label>Opsi C</label><input name="optionC" required maxlength="500"></div><div class="field"><label>Opsi D</label><input name="optionD" required maxlength="500"></div>' +
        '<div class="field"><label>Kunci jawaban</label><select name="correctOption"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></div>' +
        '<div class="field"><label>Poin</label><input name="points" type="number" min="1" max="100" value="1" required></div>' +
        '<div class="field wide"><label>Cuplikan kode (opsional)</label><textarea name="codeSnippet" maxlength="4000"></textarea></div></div></section>';
    };
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-quizzes">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Manajemen kuis</p><h1>Buat Kuis</h1><p>Hubungkan kuis dengan kelas, lalu susun pertanyaan dan kunci jawaban.</p></div></div>" +
      '<form class="card" id="quiz-form"><div class="form-grid"><div class="field wide"><label>Nama kuis</label><input name="title" required maxlength="160"></div>' +
      '<div class="field"><label>Kelas</label><select name="courseId" required>' + courses.map(function (course) { return '<option value="' + esc(course.id) + '">' + esc(course.title) + "</option>"; }).join("") + '</select></div>' +
      '<div class="field"><label>Nilai minimum lulus</label><input name="passingScore" type="number" min="0" max="100" value="80" required></div>' +
      '<div class="field"><label>Durasi (menit)</label><input name="duration" type="number" min="0" max="240" value="30"></div>' +
      '<div class="field"><label>Status</label><select name="status"><option>Draft</option><option>Aktif</option></select></div></div>' +
      '<div class="section-heading"><div><h2>Pertanyaan</h2><p>Minimal satu pertanyaan wajib ditambahkan.</p></div><button class="btn btn-secondary btn-sm" type="button" data-action="add-question">' + icon("add") + "Tambah Soal</button></div>" +
      '<div id="question-editors" class="stack">' + questionMarkup(0) + "</div><div class=\"form-actions\"><button class=\"btn btn-secondary\" type=\"button\" data-route=\"manage-quizzes\">Batal</button><button class=\"btn btn-primary\" type=\"submit\">Simpan Kuis</button></div></form>";
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#quiz-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const formData = new FormData(form);
      const questions = Array.from(form.querySelectorAll(".question-editor")).map(function (section) {
        const value = function (name) { return section.querySelector('[name="' + name + '"]').value; };
        return {
          prompt: value("prompt"), optionA: value("optionA"), optionB: value("optionB"), optionC: value("optionC"), optionD: value("optionD"),
          correctOption: Number(value("correctOption")), points: Number(value("points")), codeSnippet: value("codeSnippet")
        };
      });
      button.disabled = true;
      try {
        await request("admin.quiz.save", {
          title: String(formData.get("title")).trim(), courseId: formData.get("courseId"),
          passingScore: Number(formData.get("passingScore")), duration: Number(formData.get("duration")),
          status: formData.get("status"), required: true, questions: questions
        }, { noCache: true });
        readCache.clear();
        toast("Kuis berhasil dibuat.", "success");
        go("manage-quizzes");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });

    function questionTemplate(index) {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = questionMarkup(index);
      return wrapper.firstElementChild;
    }
    app.querySelector('[data-action="add-question"]').addEventListener("click", function () {
      const list = app.querySelectorAll(".question-editor");
      if (list.length >= 50) return toast("Maksimal 50 pertanyaan per kuis.", "warning");
      app.querySelector("#question-editors").appendChild(questionTemplate(list.length));
    });
  }

  function showLibraryForm() {
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="manage-library">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">Perpustakaan</p><h1>Tambah Skill atau Prompt</h1><p>Konten ini akan terlihat oleh member setelah dipublikasikan.</p></div></div>" +
      '<form class="card" id="library-form"><div class="form-grid"><div class="field"><label>Jenis</label><select name="type"><option>Prompt AI</option><option>GAS Snippet</option><option>Sheets Formula</option><option>Skill</option></select></div><div class="field"><label>Kategori</label><input name="category" required maxlength="80"></div>' +
      '<div class="field wide"><label>Judul</label><input name="title" required maxlength="160"></div><div class="field"><label>Tingkat</label><select name="level"><option>Pemula</option><option>Menengah</option><option>Tingkat Lanjut</option></select></div><div class="field"><label>Status</label><select name="status"><option>Draft</option><option>Aktif</option></select></div>' +
      '<div class="field wide"><label>Deskripsi</label><textarea name="description" maxlength="500"></textarea></div><div class="field wide"><label>Isi yang dapat disalin</label><textarea name="content" required maxlength="20000"></textarea></div></div>' +
      '<div class="form-actions"><button class="btn btn-secondary" type="button" data-route="manage-library">Batal</button><button class="btn btn-primary" type="submit">Simpan Item</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#library-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const values = new FormData(form);
      button.disabled = true;
      try {
        await request("admin.library.save", {
          type: values.get("type"), category: String(values.get("category")).trim(), title: String(values.get("title")).trim(),
          level: values.get("level"), status: values.get("status"), description: String(values.get("description")).trim(), content: String(values.get("content")).trim()
        }, { noCache: true });
        readCache.clear();
        toast("Item perpustakaan berhasil disimpan.", "success");
        go("manage-library");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showContactForm() {
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="crm">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">CRM Kontak</p><h1>Tambah Kontak</h1><p>Persetujuan promosi tidak aktif secara default.</p></div></div>" +
      '<form class="card" id="contact-form"><div class="form-grid"><div class="field"><label>Nama</label><input name="name" required maxlength="120"></div><div class="field"><label>Segmen</label><input name="segment" value="Member" maxlength="80"></div><div class="field"><label>Email</label><input name="email" type="email" maxlength="160"></div><div class="field"><label>Nomor WhatsApp</label><input name="phone" type="tel" placeholder="08xxxxxxxxxx" maxlength="20"></div><div class="field wide"><label>Tag</label><input name="tag" maxlength="240"></div><div class="field wide"><label>Catatan</label><textarea name="notes" maxlength="1000"></textarea></div></div>' +
      '<label class="quiz-option" style="margin-top:14px"><input name="consentPromosi" type="checkbox"><span>Kontak menyetujui pesan promosi melalui WhatsApp.</span></label>' +
      '<div class="form-actions"><button class="btn btn-secondary" type="button" data-route="crm">Batal</button><button class="btn btn-primary" type="submit">Simpan Kontak</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#contact-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const values = new FormData(form);
      if (!String(values.get("email") || "").trim() && !String(values.get("phone") || "").trim()) return toast("Isi email atau nomor WhatsApp yang valid.", "warning");
      button.disabled = true;
      try {
        await request("crm.contact.save", {
          name: String(values.get("name")).trim(), segment: String(values.get("segment")).trim(),
          email: String(values.get("email") || "").trim(), phone: String(values.get("phone") || "").trim(),
          tag: String(values.get("tag") || "").trim(), notes: String(values.get("notes") || "").trim(),
          consentPromosi: form.elements.consentPromosi.checked
        }, { noCache: true });
        readCache.clear();
        toast("Kontak CRM berhasil disimpan.", "success");
        go("crm");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  function showCampaignForm() {
    const segments = (state.result && state.result.contacts || []).map(function (contact) { return contact.segment; }).filter(function (segment, index, list) { return segment && list.indexOf(segment) === index; });
    const content = '<div class="page-heading"><div><button class="btn btn-ghost btn-sm" data-route="crm">' + icon("arrow_back") + "Kembali</button><p class=\"eyebrow\" style=\"margin-top:12px\">CRM Kontak</p><h1>Buat Kampanye WhatsApp</h1><p>Hanya kontak berizin promosi dan belum opt-out yang dimasukkan ke antrean.</p></div></div>" +
      '<form class="card" id="campaign-form"><div class="form-grid"><div class="field wide"><label>Nama kampanye</label><input name="title" required maxlength="120"></div><div class="field"><label>Segmen</label><select name="segment"><option value="">Semua kontak berizin</option>' + segments.map(function (segment) { return '<option value="' + esc(segment) + '">' + esc(segment) + "</option>"; }).join("") + '</select></div><div class="field"><label>Ukuran batch</label><select name="batchSize"><option value="10">10 pesan</option><option value="20">20 pesan</option><option value="50">50 pesan</option></select></div><div class="field wide"><label>Pesan</label><textarea name="message" required maxlength="1500"></textarea><span class="caption">Maksimal 1.500 karakter.</span></div></div><div class="form-actions"><button class="btn btn-secondary" type="button" data-route="crm">Batal</button><button class="btn btn-primary" type="submit">Masukkan ke Antrean</button></div></form>';
    app.innerHTML = shell(content, state.user, state.user.role);
    app.querySelector("#campaign-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      const values = new FormData(form);
      button.disabled = true;
      try {
        const result = await request("notifications.campaign.create", {
          title: String(values.get("title")).trim(), message: String(values.get("message")).trim(),
          segment: values.get("segment"), batchSize: Number(values.get("batchSize"))
        }, { noCache: true });
        readCache.clear();
        toast(result.message || "Kampanye masuk antrean.", "success");
        go("crm");
      } catch (error) { toast(error.message, "error"); button.disabled = false; }
    });
  }

  document.addEventListener("click", function (event) {
    const googleLogin = event.target.closest("#google-login");
    if (googleLogin) { startGoogleSignIn(); return; }
    const courseFilter = event.target.closest("[data-course-filter]");
    if (courseFilter) {
      state.courseStatusFilter = courseFilter.dataset.courseFilter;
      render();
      return;
    }
    const route = event.target.closest("[data-route]");
    if (route) { event.preventDefault(); go(route.dataset.route); return; }
    const category = event.target.closest("[data-category]");
    if (category) { state.category = category.dataset.category; render(); return; }
    const action = event.target.closest("[data-action]");
    if (action) { handleAction(action); return; }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && state.mobileMenuOpen) setMobileMenuOpen(false);
  });

  document.addEventListener("change", function (event) {
    if (event.target.matches("[data-question]")) {
      state.quizAnswers[event.target.dataset.question] = Number(event.target.value);
      const card = event.target.closest(".quiz-option");
      if (card) {
        app.querySelectorAll('input[name="' + CSS.escape(event.target.name) + '"]').forEach(function (input) {
          const option = input.closest(".quiz-option");
          if (option) option.classList.toggle("selected", input.checked);
        });
      }
      const questionIndex = Array.from(app.querySelectorAll("[data-question-card]")).findIndex(function (element) {
        return element.querySelector('[data-question="' + CSS.escape(event.target.dataset.question) + '"]') !== null;
      });
      const navButton = app.querySelector('[data-question-index="' + questionIndex + '"]');
      if (navButton) navButton.classList.add("answered");
      return;
    }
    if (event.target.id === "level-filter") {
      state.level = event.target.value;
      const results = app.querySelector(".course-results");
      if (results) results.innerHTML = courseResultsMarkup(state.result || {});
      return;
    }
    if (event.target.id === "report-range" || event.target.id === "report-level") {
      const previous = dashboardFilters();
      if (event.target.id === "report-range") state.dashboardRangeDays = Number(event.target.value);
      else state.dashboardLevel = event.target.value;
      reloadDashboardReport(previous);
    }
  });

  document.addEventListener("click", function (event) {
    const index = event.target.closest("[data-question-index]");
    if (index) {
      const question = app.querySelector('[data-question-card="' + Number(index.dataset.questionIndex) + '"]');
      if (question) question.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  window.addEventListener("beforeunload", function () {
    readCache.clear();
  });

  boot();
})();
