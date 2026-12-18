// ============================================================
// --- KONFIGURASI AWAL ---
// Token & API key diambil dari Script Properties (lebih aman, tidak hardcode).
// Cara isi: Project Settings (ikon gear) -> Script Properties -> tambahkan:
//   TELEGRAM_TOKEN    = token bot dari BotFather
//   GEMINI_API_KEY    = API key dari aistudio.google.com/apikey
//   DEEPSEEK_API_KEY  = (Opsional) API key dari platform.deepseek.com/api_keys —
//                        dipakai sebagai provider AI TEKS alternatif/cadangan untuk
//                        /tanya dan /ringkasan. DeepSeek TIDAK punya vision, jadi
//                        pembacaan koordinat dari foto (ekstrakKoordinatFoto) tetap
//                        selalu pakai Gemini.
// ============================================================
var props = PropertiesService.getScriptProperties();
var token = props.getProperty("TELEGRAM_TOKEN");
var geminiKey = props.getProperty("GEMINI_API_KEY");
var deepseekKey = props.getProperty("DEEPSEEK_API_KEY"); // opsional
var sheetID = "10oqhNgkVpRjHT-dfilQf0mC7W-gmagCKD9LO-cdJXR8";
var folderID = "19ZDX7kG_9wAFztRoilVHkc6k3yqctDNa";
var urlApp = "https://script.google.com/macros/s/AKfycbwebi7wOgLHI2poBb3c7AWmj80K-pvs9-I_MSQZD6JEvcaaPsK7jrWbcSWh9Xn0Pw0nDQ/exec";
var GEMINI_MODEL = "gemini-3.5-flash"; // model gratis terbaru (per Agustus 2026). gemini-2.5-flash sudah tidak tersedia untuk API key baru.
var DEEPSEEK_MODEL = "deepseek-chat"; // model teks gratis DeepSeek (endpoint OpenAI-compatible)
var SESI_DURASI_DETIK = 21600; // 6 jam - batas maksimum CacheService

function getUrlApp() {
  // ScriptApp.getService().getUrl() dapat mengembalikan URL /dev saat fungsi
  // dijalankan dari editor. URL /dev tidak boleh dipakai sebagai webhook.
  return urlApp;
}

// Helper seragam untuk balasan JSON, dipakai di semua endpoint baru.
function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// --- PENGATURAN UMUM (BARU): logo perusahaan, dll ---
// Sheet "Pengaturan": Kunci | Nilai — pengaturan GLOBAL (bukan per-Estate).
// Logo diunggah langsung dari tab "⚙️ Pengaturan" di dashboard (khusus Admin),
// filenya disimpan ke folder Drive yang sama dengan foto temuan (folderID),
// lalu URL-nya disimpan di sini supaya dipakai di layar login & header dashboard.
// ============================================================
function getOrCreatePengaturanSheet() {
  var ss = SpreadsheetApp.openById(sheetID);
  var sheet = ss.getSheetByName("Pengaturan");
  if (!sheet) {
    sheet = ss.insertSheet("Pengaturan");
    sheet.appendRow(["Kunci", "Nilai"]);
    sheet.appendRow(["LogoURL", ""]);
    sheet.autoResizeColumns(1, 2);
  }
  return sheet;
}

function getPengaturanValue(kunci) {
  var sheet = getOrCreatePengaturanSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return "";
  var data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (var i = 0; i < data.length; i++) {
    if ((data[i][0] || "").toString() === kunci) return data[i][1] || "";
  }
  return "";
}

function setPengaturanValue(kunci, nilai) {
  var sheet = getOrCreatePengaturanSheet();
  var lastRow = sheet.getLastRow();
  var data = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues() : [];
  for (var i = 0; i < data.length; i++) {
    if ((data[i][0] || "").toString() === kunci) {
      sheet.getRange(i + 2, 2).setValue(nilai);
      return;
    }
  }
  sheet.appendRow([kunci, nilai]);
}

// Endpoint PUBLIK (tidak wajib login) — supaya logo bisa tampil di layar LOGIN juga,
// sebelum user sempat login.
function getPengaturanJSON() {
  var logoUrl = getPengaturanValue("LogoURL");
  var logoDataUri = logoUrl ? ambilFileBase64ViaAPI(ekstrakFileIdDrive(logoUrl)) : null;
  return jsonResponse({ ok: true, LogoURL: logoUrl, LogoDataURI: logoDataUri });
}

// Handler: Admin mengunggah logo baru (file gambar dari komputer, dikirim sebagai
// base64 data URI dari input file di browser). Disimpan sebagai file baru di folder
// Drive utama, lalu URL-nya disimpan sebagai pengaturan global "LogoURL".
function simpanLogoHandler(update) {
  var sesi = validasiAdmin(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang bisa mengganti logo." });

  var dataUri = (update.logoBase64 || "").toString();
  var match = dataUri.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return jsonResponse({ ok: false, error: "Format gambar tidak valid." });

  var mimeType = match[1];
  var base64Data = match[2];
  var ekstensi = mimeType.indexOf("png") !== -1 ? "png" : (mimeType.indexOf("svg") !== -1 ? "svg" : "jpg");

  try {
    var bytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(bytes, mimeType, "Logo_Perusahaan_" + new Date().getTime() + "." + ekstensi);
    var folder = DriveApp.getFolderById(folderID);
    var file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {
      logError("simpanLogoHandler - Sharing Permission", shareErr.message, "");
    }
    setPengaturanValue("LogoURL", file.getUrl());
    return jsonResponse({ ok: true, url: file.getUrl() });
  } catch (e) {
    logError("simpanLogoHandler", e.message, "");
    return jsonResponse({ ok: false, error: "Gagal menyimpan logo: " + e.message });
  }
}

/* Audit V100: doPost memakai satu implementasi di Code.gs. */

// ============================================================
// --- DASHBOARD KPI + PETA TEMUAN ---
// URL yang sama dengan webhook Telegram (urlApp), tapi diakses lewat GET (buka di browser).
// ?action=data&token=...   -> JSON data temuan (role-filtered, wajib login)
// ?action=config&estate=...&token=... -> JSON konfigurasi kalibrasi peta (wajib login)
// ?action=users&token=...  -> JSON daftar user (khusus Admin)
// ?action=pengaturan       -> JSON pengaturan global (logo), TIDAK wajib login
// ?action=foto&id=...      -> JSON foto temuan on-demand
// (tanpa parameter)        -> halaman HTML dashboard
// ============================================================
/* Audit V100: doGet memakai satu implementasi di Code.gs. */

// ============================================================
// --- USER, LOGIN & SESSION ---
// Sheet "Users": Username | PasswordHash | Nama | Role (Admin/Staff) | Estates
// (Estates: daftar Estate dipisah koma, atau "ALL" untuk semua Estate — cocok
// dengan nama Estate yang ada di data QC / Config_Peta, tidak case-sensitive).
// Password TIDAK PERNAH disimpan polos — selalu di-hash SHA-256 sebelum disimpan.
// Session disimpan di CacheService (bukan di Sheet), otomatis kadaluarsa sendiri.
// ============================================================
function getOrCreateUsersSheet() {
  var ss = SpreadsheetApp.openById(sheetID);
  var sheet = ss.getSheetByName("Users");
  if (!sheet) {
    var bootstrapPassword = props.getProperty("QC_BOOTSTRAP_ADMIN_PASSWORD");
    if (!bootstrapPassword) throw new Error("Set QC_BOOTSTRAP_ADMIN_PASSWORD di Script Properties sebelum membuat sheet Users baru.");
    sheet = ss.insertSheet("Users");
    sheet.appendRow(["Username", "PasswordHash", "Nama", "Role", "Estates"]);
    // Akun admin pertama dibuat dari Script Properties; jangan hardcode password.
    // Pastikan password unik dan kuat.
    sheet.appendRow(["admin", hashPassword(bootstrapPassword), "Administrator", "Admin", "ALL"]);
    sheet.autoResizeColumns(1, 5);
  }
  return sheet;
}

function hashPassword(pw) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, (pw || "").toString(), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(digest);
}

// Cari 1 user berdasarkan username (tidak case-sensitive). Null kalau tidak ada.
function cariUser_(username) {
  var sheet = getOrCreateUsersSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  var target = (username || "").toString().trim().toLowerCase();
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    if ((r[0] || "").toString().trim().toLowerCase() === target) {
      var estatesStr = (r[4] || "").toString().trim();
      var estates = estatesStr.toUpperCase() === "ALL"
        ? ["ALL"]
        : estatesStr.split(",").map(function (s) { return s.trim().toUpperCase(); }).filter(function (s) { return s; });
      return {
        rowNumber: i + 2,
        username: (r[0] || "").toString().trim(),
        passwordHash: r[1],
        nama: r[2] || r[0],
        role: r[3] || "Staff",
        estates: estates.length ? estates : ["ALL"]
      };
    }
  }
  return null;
}

function buatSesiUser_(user) {
  var tokenBaru = Utilities.getUuid();
  var sesi = { username: user.username, nama: user.nama, role: user.role, estates: user.estates };
  CacheService.getScriptCache().put("sesi_" + tokenBaru, JSON.stringify(sesi), SESI_DURASI_DETIK);
  return tokenBaru;
}

function validasiToken(tokenSesi) {
  if (!tokenSesi) return null;
  var raw = CacheService.getScriptCache().get("sesi_" + tokenSesi);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

// Sama seperti validasiToken, tapi menolak kalau role bukan Admin.
function validasiAdmin(tokenSesi) {
  var sesi = validasiToken(tokenSesi);
  if (!sesi || sesi.role !== "Admin") return null;
  return sesi;
}

function hapusSesi(tokenSesi) {
  if (tokenSesi) CacheService.getScriptCache().remove("sesi_" + tokenSesi);
}

// ----- Handler: login -----
function loginHandler(update) {
  try {
    var username = (update.username || "").toString().trim();
    var password = (update.password || "").toString();
    if (!username || !password) {
      return jsonResponse({ ok: false, error: "Username dan password wajib diisi." });
    }
    var user = cariUser_(username);
    if (!user || user.passwordHash !== hashPassword(password)) {
      return jsonResponse({ ok: false, error: "Username atau password salah." });
    }
    var tokenBaru = buatSesiUser_(user);
    return jsonResponse({ ok: true, token: tokenBaru, nama: user.nama, role: user.role, estates: user.estates });
  } catch (e) {
    logError("loginHandler", e.message, update.username || "");
    return jsonResponse({ ok: false, error: "Terjadi kesalahan saat login." });
  }
}

// ----- Handler: logout -----
function logoutHandler(update) {
  hapusSesi(update.token);
  return jsonResponse({ ok: true });
}

// ----- Handler: tambah user (khusus Admin) -----
function tambahUserHandler(update) {
  var sesi = validasiAdmin(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang bisa menambah user." });

  var usernameBaru = (update.username || "").toString().trim();
  if (qcReportProtectedV119_(usernameBaru) && !qcReportCanManageV119_(update.token)) return jsonResponse({ok:false,error:"Akun super admin hanya boleh dikelola MAP/pemilik."});
  var passwordBaru = (update.password || "").toString();
  var namaBaru = (update.nama || usernameBaru).toString().trim();
  var roleBaru = (update.role === "Admin") ? "Admin" : "Staff";
  var estatesBaru = (update.estates || "ALL").toString().trim() || "ALL";

  if (!usernameBaru || !passwordBaru) {
    return jsonResponse({ ok: false, error: "Username dan password wajib diisi." });
  }
  if (cariUser_(usernameBaru)) {
    return jsonResponse({ ok: false, error: "Username '" + usernameBaru + "' sudah dipakai." });
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sheet = getOrCreateUsersSheet();
    sheet.appendRow([usernameBaru, hashPassword(passwordBaru), namaBaru, roleBaru, estatesBaru]);
  } finally {
    lock.releaseLock();
  }
  return jsonResponse({ ok: true });
}

// ----- Handler: hapus user (khusus Admin) -----
function hapusUserHandler(update) {
  var sesi = validasiAdmin(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang bisa menghapus user." });

  var usernameHapus = (update.username || "").toString().trim();
  if (qcReportProtectedV119_(usernameHapus) && !qcReportCanManageV119_(update.token)) return jsonResponse({ok:false,error:"Akun super admin hanya boleh dihapus MAP/pemilik."});
  var userTarget = cariUser_(usernameHapus);
  if (!userTarget) return jsonResponse({ ok: false, error: "User tidak ditemukan." });

  if (userTarget.role === "Admin") {
    var sheet = getOrCreateUsersSheet();
    var lastRow = sheet.getLastRow();
    var data = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 4).getValues() : [];
    var jumlahAdmin = data.filter(function (r) { return (r[3] || "").toString() === "Admin"; }).length;
    if (jumlahAdmin <= 1) {
      return jsonResponse({ ok: false, error: "Tidak bisa menghapus satu-satunya akun Admin yang tersisa." });
    }
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    getOrCreateUsersSheet().deleteRow(userTarget.rowNumber);
  } finally {
    lock.releaseLock();
  }
  return jsonResponse({ ok: true });
}

// ----- Handler: user mengganti password sendiri (siapa pun yang sudah login) -----
function gantiPasswordSendiriHandler(update) {
  var sesi = validasiToken(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Sesi tidak valid. Silakan login ulang." });

  var passwordLama = (update.passwordLama || "").toString();
  var passwordBaru = (update.passwordBaru || "").toString();
  if (!passwordLama) return jsonResponse({ ok: false, error: "Password lama wajib diisi." });
  if (!passwordBaru || passwordBaru.length < 8) return jsonResponse({ ok: false, error: "Password baru minimal 8 karakter." });
  if (passwordLama === passwordBaru) return jsonResponse({ ok: false, error: "Password baru harus berbeda dari password lama." });

  var user = cariUser_(sesi.username);
  if (!user) return jsonResponse({ ok: false, error: "User tidak ditemukan." });
  if (user.passwordHash !== hashPassword(passwordLama)) return jsonResponse({ ok: false, error: "Password lama tidak sesuai." });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    getOrCreateUsersSheet().getRange(user.rowNumber, 2).setValue(hashPassword(passwordBaru));
  } finally {
    lock.releaseLock();
  }
  return jsonResponse({ ok: true, message: "Password berhasil diubah." });
}

// ----- Handler: Admin mengganti password user lain -----
function resetPasswordUserHandler(update) {
  var sesi = validasiAdmin(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang dapat mengubah password user lain." });

  var usernameTarget = (update.username || "").toString().trim();
  var passwordBaru = (update.passwordBaru || "").toString();
  if (!usernameTarget) return jsonResponse({ ok: false, error: "Username target wajib diisi." });
  if (!passwordBaru || passwordBaru.length < 8) return jsonResponse({ ok: false, error: "Password baru minimal 8 karakter." });

  if (qcReportProtectedV119_(usernameTarget) && !qcReportCanManageV119_(update.token)) return jsonResponse({ok:false,error:"Password super admin hanya boleh direset MAP/pemilik."});
  var userTarget = cariUser_(usernameTarget);
  if (!userTarget) return jsonResponse({ ok: false, error: "User tidak ditemukan." });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    getOrCreateUsersSheet().getRange(userTarget.rowNumber, 2).setValue(hashPassword(passwordBaru));
  } finally {
    lock.releaseLock();
  }
  return jsonResponse({ ok: true, message: "Password user " + userTarget.username + " berhasil diubah." });
}

// ----- Endpoint: daftar user (khusus Admin) -----
function getUsersJSON(tokenSesi) {
  var sesi = validasiAdmin(tokenSesi);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang bisa melihat daftar user." });

  var sheet = getOrCreateUsersSheet();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return jsonResponse({ ok: true, users: [] });

  var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  var users = data.map(function (r) {
    return { username: r[0], nama: r[2], role: r[3], estates: r[4] };
  });
  return jsonResponse({ ok: true, users: users });
}

// ============================================================
// --- AI KONSULTASI BEST PRACTICE PERKEBUNAN ---
// Terpisah dari /tanya (yang menganalisis data QC di Telegram): panel ini fokus
// menjawab pertanyaan agronomi umum, dan tetap bisa mengaitkan dengan data QC
// terbaru kalau relevan. Memakai dispatcher tanyaAI() yang sama (Gemini/DeepSeek).
// ============================================================
function tanyaAgronomiHandler(update) {
  var sesi = validasiToken(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Sesi tidak valid. Silakan login ulang." });

  var pertanyaan = (update.pertanyaan || "").toString().trim();
  if (!pertanyaan) return jsonResponse({ ok: false, error: "Pertanyaan tidak boleh kosong." });

  try {
    var ringkasData = ambilDataQCuntukAI(60); // konteks tambahan, opsional dipakai AI kalau relevan
    var prompt = "Kamu adalah konsultan agronomi kelapa sawit berpengalaman yang memahami best practice " +
      "industri perkebunan (pemupukan, pengendalian hama & gulma, panen, kesehatan tanaman, dsb). " +
      "Jawab pertanyaan berikut secara singkat, jelas, praktis, dan dalam Bahasa Indonesia. " +
      "Kalau pertanyaan menyinggung data temuan QC, kamu boleh mengaitkannya dengan data ringkas berikut " +
      "(abaikan kalau tidak relevan):\n\n" + ringkasData +
      "\n\nPertanyaan: " + pertanyaan;

    var jawaban = tanyaAI(prompt);
    return jsonResponse({ ok: true, jawaban: jawaban });
  } catch (e) {
    logError("tanyaAgronomiHandler", e.message, pertanyaan);
    return jsonResponse({ ok: false, error: "Terjadi kesalahan saat memproses pertanyaan." });
  }
}

// ============================================================
// --- DATA TEMUAN (wajib login + filter sesuai Estate yang diizinkan) ---
// ============================================================
/* Audit V100: getDataJSON memakai satu implementasi di Code.gs. */

// ============================================================
// --- CONFIG_PETA (MULTI ESTATE) ---
// Layout sheet "Config_Peta": kolom A = Kunci, kolom B dst = satu kolom per Estate.
// Nama tiap Estate DIBACA DARI BARIS yang kolom A-nya persis "Nama Estate" (bukan
// dari baris 1) — jadi baris 1 boleh dipakai bebas untuk label seperti "Kunci"/"Nilai".
// Judul kolom = nama Estate persis seperti yang tersimpan di data QC (boleh beda
// besar/kecil huruf, karena pencocokan tidak case-sensitive). Kolom berjudul
// "Keterangan" (kalau ada, dicek di baris "Nama Estate" yang sama) diabaikan sebagai
// kolom estate dan tetap boleh dipakai untuk catatan bebas.
// ============================================================
function getOrCreateConfigSheet() {
  var ss = SpreadsheetApp.openById(sheetID);
  var sheet = ss.getSheetByName("Config_Peta");
  if (!sheet) {
    sheet = ss.insertSheet("Config_Peta");
    sheet.appendRow(["Kunci", "Nilai", "Keterangan"]);
    sheet.appendRow(["Nama Estate", "(Nama Estate 1)", "Baris ini yang menentukan nama tiap kolom Estate — isi 1 nama Estate per kolom, persis sama dengan nilai Estate di data QC."]);
    sheet.appendRow(["LogoURL", "", "(TIDAK dipakai lagi untuk logo header — sekarang logo diatur global lewat tab Pengaturan di dashboard. Kolom ini dibiarkan untuk kompatibilitas lama.)"]);
    sheet.appendRow(["GambarURL", "", "Link gambar/PDF peta ESTATE INI (format: https://drive.google.com/uc?export=view&id=FILE_ID). Wajib diisi per kolom estate."]);
    sheet.appendRow(["GambarLebar", "", "Lebar asli media peta dalam pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["GambarTinggi", "", "Tinggi asli media peta dalam pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref1_Lat", "", "Titik referensi 1 - Latitude (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref1_Long", "", "Titik referensi 1 - Longitude (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref1_PixelX", "", "Titik referensi 1 - posisi X pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref1_PixelY", "", "Titik referensi 1 - posisi Y pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref2_Lat", "", "Titik referensi 2 - Latitude (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref2_Long", "", "Titik referensi 2 - Longitude (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref2_PixelX", "", "Titik referensi 2 - posisi X pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.appendRow(["Ref2_PixelY", "", "Titik referensi 2 - posisi Y pixel (terisi OTOMATIS saat kalibrasi lewat dashboard)"]);
    sheet.autoResizeColumns(1, 3);
  }
  return sheet;
}

function cariBarisKunci(sheet, kunci) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return null;
  var kolomA = sheet.getRange(1, 1, lastRow, 1).getValues();
  for (var i = 0; i < kolomA.length; i++) {
    if (kolomA[i][0] === kunci) return i + 1;
  }
  return null;
}

function cariBarisNamaEstate(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return null;
  var kolomA = sheet.getRange(1, 1, lastRow, 1).getValues();
  for (var i = 0; i < kolomA.length; i++) {
    var v = (kolomA[i][0] || "").toString().trim().toLowerCase();
    if (v === "nama estate") return i + 1;
  }
  return null;
}

function barisEstateHeader(sheet) {
  var baris = cariBarisNamaEstate(sheet);
  return baris || 1;
}

function cariKolomKeterangan(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 2) return null;
  var barisHeader = barisEstateHeader(sheet);
  var header = sheet.getRange(barisHeader, 1, 1, lastCol).getValues()[0];
  for (var i = 0; i < header.length; i++) {
    if ((header[i] || "").toString().trim().toLowerCase() === "keterangan") return i + 1;
  }
  return null;
}

function cariKolomEstate(sheet, estateName) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 2 || !estateName) return null;
  var barisHeader = barisEstateHeader(sheet);
  var header = sheet.getRange(barisHeader, 1, 1, lastCol).getValues()[0];
  var target = estateName.toString().trim().toLowerCase();
  for (var i = 1; i < header.length; i++) {
    var judul = (header[i] || "").toString().trim().toLowerCase();
    if (judul === "keterangan") continue;
    if (judul === target) return i + 1;
  }
  return null;
}

function cariAtauBuatKolomEstate(sheet, estateName) {
  var idx = cariKolomEstate(sheet, estateName);
  if (idx) return idx;

  var kolKet = cariKolomKeterangan(sheet);
  var kolomBaru;
  if (kolKet) {
    sheet.insertColumnBefore(kolKet);
    kolomBaru = kolKet;
  } else {
    kolomBaru = sheet.getLastColumn() + 1;
  }
  var barisHeader = barisEstateHeader(sheet);
  sheet.getRange(barisHeader, kolomBaru).setValue(estateName);
  return kolomBaru;
}

function cariAtauBuatBarisKunci(sheet, kunci) {
  var idx = cariBarisKunci(sheet, kunci);
  if (idx) return idx;
  var barisBaru = sheet.getLastRow() + 1;
  sheet.getRange(barisBaru, 1).setValue(kunci);
  return barisBaru;
}

function ambilKonfigPetaUntukEstate(estateName) {
  var sheet = getOrCreateConfigSheet();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var config = {};
  if (lastRow < 1 || lastCol < 2) return config;

  var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var barisHeaderIdx = barisEstateHeader(sheet) - 1;
  if (barisHeaderIdx < 0 || barisHeaderIdx >= data.length) return config;
  var header = data[barisHeaderIdx];

  var kolom = null;
  var target = (estateName || "").toString().trim().toLowerCase();
  for (var i = 1; i < header.length; i++) {
    var judul = (header[i] || "").toString().trim().toLowerCase();
    if (judul === target) { kolom = i; break; }
  }

  if (kolom === null) {
    var daftarHeaderDitemukan = header.slice(1).filter(function (h) { return h; }).join(", ") || "(tidak ada kolom estate sama sekali)";
    logError("ambilKonfigPetaUntukEstate", "Estate '" + estateName + "' tidak ketemu kolomnya di Config_Peta. Kolom yang ada: " + daftarHeaderDitemukan, "baris header dibaca dari baris " + (barisHeaderIdx + 1));
    return config;
  }

  for (var r = 0; r < data.length; r++) {
    var kunci = data[r][0];
    if (!kunci) continue;
    config[kunci] = data[r][kolom];
  }

  return config;
}

function tulisNilaiKonfigPetaEstate(kunci, estateName, nilai) {
  var sheet = getOrCreateConfigSheet();
  var baris = cariAtauBuatBarisKunci(sheet, kunci);
  var kolom = cariAtauBuatKolomEstate(sheet, estateName);
  sheet.getRange(baris, kolom).setValue(nilai);
}

// Handler dipanggil dari doPost saat dashboard mengirim hasil kalibrasi interaktif.
// Wajib login sebagai Admin, supaya Staff tidak bisa mengubah kalibrasi peta.
function simpanKalibrasiHandler(update) {
  try {
    var sesi = validasiAdmin(update.token);
    if (!sesi) {
      return jsonResponse({ ok: false, error: "Hanya Admin yang bisa melakukan kalibrasi peta." });
    }
    if (!update.estate) {
      return jsonResponse({ ok: false, error: "Estate tidak diketahui. Pilih Estate dulu di filter dashboard sebelum melakukan kalibrasi." });
    }
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var estate = update.estate;
      tulisNilaiKonfigPetaEstate("GambarLebar", estate, update.lebarAsli);
      tulisNilaiKonfigPetaEstate("GambarTinggi", estate, update.tinggiAsli);
      tulisNilaiKonfigPetaEstate("Ref1_Lat", estate, update.ref1.lat);
      tulisNilaiKonfigPetaEstate("Ref1_Long", estate, update.ref1.long);
      tulisNilaiKonfigPetaEstate("Ref1_PixelX", estate, update.ref1.pixelX);
      tulisNilaiKonfigPetaEstate("Ref1_PixelY", estate, update.ref1.pixelY);
      tulisNilaiKonfigPetaEstate("Ref2_Lat", estate, update.ref2.lat);
      tulisNilaiKonfigPetaEstate("Ref2_Long", estate, update.ref2.long);
      tulisNilaiKonfigPetaEstate("Ref2_PixelX", estate, update.ref2.pixelX);
      tulisNilaiKonfigPetaEstate("Ref2_PixelY", estate, update.ref2.pixelY);
    } finally {
      lock.releaseLock();
    }
    return jsonResponse({ ok: true });
  } catch (e) {
    logError("simpanKalibrasiHandler", e.message, JSON.stringify(update).substring(0, 300));
    return jsonResponse({ ok: false, error: e.message });
  }
}

// Ambil File ID Drive dari berbagai format link yang mungkin diisi user
function ekstrakFileIdDrive(input) {
  if (!input) return null;
  input = input.toString().trim();

  var pola1 = input.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (pola1) return pola1[1];

  var pola2 = input.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (pola2) return pola2[1];

  if (/^[a-zA-Z0-9_-]{20,}$/.test(input)) return input;

  return null;
}

function ambilFileBase64ViaAPI(fileId) {
  if (!fileId) return null;
  try {
    var url = "https://www.googleapis.com/drive/v3/files/" + fileId + "?alt=media";
    var response = UrlFetchApp.fetch(url, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      logError("ambilFileBase64ViaAPI", "HTTP " + response.getResponseCode() + ": " + response.getContentText().substring(0, 200), fileId);
      return null;
    }

    var blob = response.getBlob();
    var mimeType = blob.getContentType() || "image/jpeg";
    var base64 = Utilities.base64Encode(blob.getBytes());
    return "data:" + mimeType + ";base64," + base64;
  } catch (e) {
    logError("ambilFileBase64ViaAPI", e.message, fileId);
    return null;
  }
}

function ambilGambarPetaBase64(config) {
  var fileId = ekstrakFileIdDrive(config.GambarURL);
  return ambilFileBase64ViaAPI(fileId);
}

function ambilThumbnailBase64ViaAPI(fileId, ukuranMaks) {
  if (!fileId) return null;
  try {
    var metaUrl = "https://www.googleapis.com/drive/v3/files/" + fileId + "?fields=thumbnailLink";
    var metaResp = UrlFetchApp.fetch(metaUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });

    if (metaResp.getResponseCode() === 200) {
      var meta = JSON.parse(metaResp.getContentText());
      if (meta.thumbnailLink) {
        var thumbUrl = meta.thumbnailLink.replace(/=s\d+/, "=s" + ukuranMaks);
        var imgResp = UrlFetchApp.fetch(thumbUrl, { muteHttpExceptions: true });
        if (imgResp.getResponseCode() === 200) {
          var blob = imgResp.getBlob();
          var mimeType = blob.getContentType() || "image/jpeg";
          var base64 = Utilities.base64Encode(blob.getBytes());
          return "data:" + mimeType + ";base64," + base64;
        }
      }
    }
  } catch (e) {
    logError("ambilThumbnailBase64ViaAPI", e.message, fileId);
  }
  return ambilFileBase64ViaAPI(fileId);
}

/* Audit V100: getFotoJSON memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// Wajib login, dan Estate yang diminta harus termasuk yang diizinkan untuk sesi
// tersebut (Admin selalu bisa akses semua Estate).
function getConfigJSON(estateName, tokenSesi) {
  if (!estateName) {
    return jsonResponse({ ok: false, error: "Parameter estate wajib diisi, contoh: ?action=config&estate=AEP" });
  }
  var sesi = validasiToken(tokenSesi);
  if (!sesi) {
    return jsonResponse({ ok: false, error: "Sesi tidak valid. Silakan login ulang." });
  }
  var estateUpper = estateName.toString().toUpperCase();
  if (sesi.estates.indexOf("ALL") === -1 && sesi.estates.indexOf(estateUpper) === -1) {
    return jsonResponse({ ok: false, error: "Kamu tidak memiliki akses ke Estate ini." });
  }

  var config = ambilKonfigPetaUntukEstate(estateName);
  config.estate = estateName;
  config.GambarDataURI = ambilGambarPetaBase64(config);
  return jsonResponse(config);
}

function getDashboardHtml() {
  return HtmlService.createHtmlOutput(buildDashboardHtmlString())
    .setTitle("Dashboard KPI QC - Peta Temuan")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function buildDashboardHtmlString() {
  return DASHBOARD_HTML_TEMPLATE.replace(/{{URL_APP}}/g, getUrlApp()).replace("</body>", "<script>window.QC_REPORT_SHEET_ID=" + JSON.stringify(sheetID) + ";(" + qcReportClientV119_.toString() + ")();</script></body>");
}


var DASHBOARD_HTML_TEMPLATE = "\n<!DOCTYPE html>\n<html>\n<head>\n<style>\n  :root {\n    --brand-green: #1b7a3d;\n    --brand-green-dark: #12522a;\n    --brand-green-pale: #e3f5e8;\n    --brand-red: #d5262c;\n    --brand-red-pale: #fde8e8;\n    --bg: #f1f4f2;\n    --ink: #1f2937;\n    --muted: #6b7280;\n    --line: #e5e7eb;\n  }\n  * { box-sizing: border-box; }\n  body { font-family: 'Segoe UI', Arial, sans-serif; background: var(--bg); margin: 0; padding: 0; color: var(--ink); }\n  button { font-family: inherit; cursor: pointer; }\n\n  /* ===== LOGIN ===== */\n  #loginScreen { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: linear-gradient(160deg, var(--brand-green-dark), var(--brand-green) 55%, #2f9a54); padding: 20px; }\n  .login-card { background: #fff; border-radius: 14px; padding: 34px 30px; width: 100%; max-width: 360px; box-shadow: 0 12px 34px rgba(0,0,0,0.25); }\n  .login-card .logo-mark { width: 64px; height: 64px; border-radius: 10px; background: var(--brand-green-dark); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 17px; margin-bottom: 14px; overflow: hidden; }\n  .login-card .logo-mark img { width: 100%; height: 100%; object-fit: contain; background: #fff; padding: 4px; }\n  .login-card h1 { font-size: 19px; margin: 0 0 4px; }\n  .login-card p.sub { font-size: 12.5px; color: var(--muted); margin: 0 0 20px; }\n  .field { margin-bottom: 14px; }\n  .field label { display: block; font-size: 12.5px; color: var(--muted); margin-bottom: 5px; }\n  .field input, .field select { width: 100%; padding: 9px 11px; border-radius: 7px; border: 1px solid #d1d5db; font-size: 13.5px; }\n  .field input:focus, .field select:focus { outline: 2px solid var(--brand-green); outline-offset: 1px; border-color: var(--brand-green); }\n  .password-wrap { position: relative; }\n  .password-wrap input { padding-right: 40px; }\n  .password-wrap .eye-btn { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); background: transparent !important; border: none !important; font-size: 16px; padding: 6px 8px; color: var(--muted); line-height: 1; }\n  .password-wrap .eye-btn:hover { color: var(--ink); }\n  .btn-primary { width: 100%; background: var(--brand-green); color: #fff; border: none; padding: 10px; border-radius: 7px; font-weight: 700; font-size: 14px; margin-top: 4px; }\n  .btn-primary:hover { background: var(--brand-green-dark); }\n  .btn-primary:disabled { background: #9bc4ab; cursor: default; }\n  .login-error { background: var(--brand-red-pale); color: var(--brand-red); font-size: 12.5px; padding: 8px 10px; border-radius: 7px; margin-bottom: 12px; display: none; }\n\n  /* ===== APP SHELL ===== */\n  #appScreen { display: none; }\n  .header-bar { background: linear-gradient(135deg, var(--brand-green-dark), var(--brand-green)); color: #fff; padding: 14px 20px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }\n  .header-bar .title-block { display: flex; align-items: center; gap: 12px; }\n  .header-bar img.logo { height: 40px; width: auto; max-width: 100px; background: #fff; border-radius: 8px; padding: 4px; flex-shrink: 0; object-fit: contain; }\n  .header-bar .logo-fallback { width: 40px; height: 40px; border-radius: 8px; background: #fff; color: var(--brand-green-dark); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; flex-shrink: 0; }\n  .header-bar h1 { font-size: 16.5px; margin: 0; font-weight: 700; }\n  .header-bar .sub { color: #dcf5e3; font-size: 11.5px; margin-top: 1px; }\n  .user-chip { display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.14); padding: 6px 12px; border-radius: 20px; font-size: 12.5px; }\n  .user-chip .role-badge { background: #fff; color: var(--brand-green-dark); font-weight: 700; font-size: 10.5px; padding: 2px 7px; border-radius: 10px; }\n  .user-chip button { background: transparent; border: 1px solid rgba(255,255,255,0.5); color: #fff; padding: 4px 10px; border-radius: 6px; font-size: 11.5px; }\n  .user-chip button:hover { background: rgba(255,255,255,0.15); }\n\n  .tabs { display: flex; gap: 4px; background: #fff; padding: 6px 20px 0; border-bottom: 1px solid var(--line); overflow-x: auto; }\n  .tab-btn { background: transparent; border: none; padding: 10px 16px; font-size: 13px; font-weight: 600; color: var(--muted); border-bottom: 2px solid transparent; white-space: nowrap; }\n  .tab-btn.active { color: var(--brand-green-dark); border-bottom-color: var(--brand-green); }\n  .tab-btn:hover:not(.active) { color: var(--ink); }\n\n  .content { padding: 18px 20px 40px; max-width: 1280px; margin: 0 auto; }\n  .tab-pane { display: none; }\n  .tab-pane.active { display: block; }\n\n  .kpi-row { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }\n  .kpi-card { background: #fff; border-radius: 10px; padding: 14px 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); flex: 1; min-width: 130px; border-top: 3px solid var(--brand-green); }\n  .kpi-card.accent-red { border-top-color: var(--brand-red); }\n  .kpi-card .num { font-size: 26px; font-weight: 700; }\n  .kpi-card .label { font-size: 12px; color: var(--muted); margin-top: 2px; }\n\n  .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }\n  select, .toolbar button { padding: 7px 12px; border-radius: 6px; border: 1px solid #d1d5db; font-size: 13px; background: #fff; }\n  .toolbar button { background: var(--brand-green); color: #fff; border: none; cursor: pointer; font-weight: 600; }\n  .toolbar button:hover { background: var(--brand-green-dark); }\n  .toolbar button:disabled, .toolbar button:disabled:hover { background: #c4c8c5; cursor: not-allowed; }\n  .toolbar button.ghost { background: #fff; color: var(--brand-green-dark); border: 1px solid var(--brand-green); }\n  .toolbar button.ghost:hover { background: var(--brand-green-pale); }\n  .toolbar button.download { background: #2563eb; }\n  .toolbar button.download:hover { background: #1d4ed8; }\n  .toolbar .spacer { flex: 1; }\n\n  .layout { display: flex; gap: 16px; flex-wrap: wrap; align-items: flex-start; }\n  .map-wrap { position: relative; background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); overflow: hidden; flex: 3; min-width: 320px; }\n  .map-wrap img { width: 100%; display: block; }\n  .marker { position: absolute; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 3px rgba(0,0,0,0.5); transform: translate(-50%, -50%); cursor: pointer; }\n  .marker:hover { transform: translate(-50%, -50%) scale(1.3); }\n  .legend { background: #fff; border-radius: 10px; padding: 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); flex: 1; min-width: 200px; }\n  .legend h3 { font-size: 14px; margin: 0 0 10px 0; color: var(--brand-green-dark); }\n  .legend-item { display: flex; align-items: center; gap: 8px; font-size: 13px; margin-bottom: 8px; }\n  .legend-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }\n  .tooltip { position: absolute; background: #111827; color: #fff; font-size: 12px; padding: 8px 10px; border-radius: 6px; max-width: 220px; z-index: 10; display: none; pointer-events: none; line-height: 1.5; }\n  .empty-note { text-align: center; padding: 40px; color: var(--muted); font-size: 13px; }\n  .status-open { color: var(--brand-red); font-weight: 600; }\n  .status-closed { color: var(--brand-green); font-weight: 600; }\n\n  .table-wrap { background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); margin-top: 16px; overflow: auto; }\n  .table-wrap h3 { font-size: 14px; margin: 0; padding: 14px 16px 0; color: var(--brand-green-dark); }\n  table.detail-table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 8px; }\n  table.detail-table th { text-align: left; padding: 10px 12px; background: #f6f8f6; border-bottom: 2px solid #e5e7eb; cursor: pointer; user-select: none; white-space: nowrap; }\n  table.detail-table th:hover { background: #eef3ee; }\n  table.detail-table th .arrow { font-size: 10px; color: var(--brand-green); margin-left: 3px; }\n  table.detail-table td { padding: 9px 12px; border-bottom: 1px solid #f0f0f0; white-space: nowrap; }\n  table.detail-table tr.row-clickable { cursor: pointer; }\n  table.detail-table tr.row-clickable:hover { background: #f7fbf7; }\n  .badge-status { padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 700; }\n  .badge-open { background: var(--brand-red-pale); color: var(--brand-red); }\n  .badge-closed { background: var(--brand-green-pale); color: var(--brand-green-dark); }\n\n  .modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: none; align-items: center; justify-content: center; z-index: 100; padding: 20px; }\n  .modal-box { background: #fff; border-radius: 12px; max-width: 420px; width: 100%; max-height: 82vh; overflow-y: auto; padding: 16px; position: relative; }\n  .modal-close { position: absolute; top: 10px; right: 12px; background: #f1f1f1; color: #333; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; cursor: pointer; font-weight: 700; }\n  .modal-title { font-size: 16px; font-weight: 700; margin: 0 0 4px 0; color: var(--brand-green-dark); }\n  .modal-sub { font-size: 12.5px; color: var(--muted); margin-bottom: 12px; }\n  .modal-photos img { width: 100%; max-height: 280px; object-fit: cover; border-radius: 8px; margin-bottom: 8px; display: block; }\n  .modal-loading { text-align: center; padding: 30px; color: var(--muted); font-size: 13px; }\n\n  .calib-btn { background: #7c3aed !important; }\n  .calib-btn:hover { background: #6d28d9 !important; }\n  .calib-btn.active { background: var(--brand-red) !important; }\n  .calib-hint { background: #fef3c7; color: #92400e; padding: 8px 12px; border-radius: 8px; font-size: 12.5px; margin-bottom: 10px; display: none; }\n  .calib-point { position: absolute; width: 16px; height: 16px; border-radius: 50%; background: #7c3aed; border: 3px solid #fff; box-shadow: 0 0 4px rgba(0,0,0,0.6); transform: translate(-50%, -50%); z-index: 5; }\n  .calib-point .num { position: absolute; top: -22px; left: 50%; transform: translateX(-50%); background: #7c3aed; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; white-space: nowrap; }\n  .calib-form { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: none; align-items: center; justify-content: center; z-index: 110; padding: 20px; }\n  .calib-form-box { background: #fff; border-radius: 12px; padding: 20px; max-width: 340px; width: 100%; }\n  .calib-form-box h4 { margin: 0 0 10px 0; font-size: 15px; color: var(--brand-green-dark); }\n  .calib-form-box label { display: block; font-size: 12.5px; color: var(--muted); margin: 10px 0 4px; }\n  .calib-form-box input { width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid #d1d5db; font-size: 13px; }\n  .calib-form-box .btn-row { display: flex; gap: 8px; margin-top: 16px; }\n  .calib-form-box .btn-row button { flex: 1; }\n  .calib-form-box .btn-cancel { background: #9ca3af !important; }\n  .calib-form-box .btn-cancel:hover { background: #6b7280 !important; }\n\n  /* AI tab */\n  .ai-shell { background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); display: flex; flex-direction: column; height: 560px; max-width: 760px; margin: 0 auto; }\n  .ai-shell .ai-head { padding: 14px 18px; border-bottom: 1px solid var(--line); }\n  .ai-shell .ai-head h3 { margin: 0 0 3px; font-size: 14.5px; color: var(--brand-green-dark); }\n  .ai-shell .ai-head p { margin: 0; font-size: 12px; color: var(--muted); }\n  .ai-messages { flex: 1; overflow-y: auto; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }\n  .ai-msg { max-width: 82%; padding: 10px 13px; border-radius: 12px; font-size: 13px; line-height: 1.5; white-space: pre-wrap; }\n  .ai-msg.bot { background: #f2f5f2; align-self: flex-start; border-bottom-left-radius: 3px; }\n  .ai-msg.user { background: var(--brand-green); color: #fff; align-self: flex-end; border-bottom-right-radius: 3px; }\n  .ai-suggestions { display: flex; gap: 8px; flex-wrap: wrap; padding: 0 18px 12px; }\n  .ai-suggestions button { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 6px 12px; font-size: 11.5px; color: var(--brand-green-dark); }\n  .ai-suggestions button:hover { background: var(--brand-green-pale); }\n  .ai-input-row { display: flex; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--line); }\n  .ai-input-row input { flex: 1; padding: 9px 12px; border-radius: 8px; border: 1px solid #d1d5db; font-size: 13px; }\n  .ai-input-row button { background: var(--brand-green); color: #fff; border: none; padding: 0 18px; border-radius: 8px; font-weight: 700; font-size: 13px; }\n  .ai-input-row button:hover { background: var(--brand-green-dark); }\n  .ai-typing { align-self: flex-start; background: #f2f5f2; padding: 10px 13px; border-radius: 12px; font-size: 12.5px; color: var(--muted); display: none; }\n\n  /* Admin & Pengaturan tab */\n  .admin-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }\n  @media (max-width: 800px) { .admin-grid { grid-template-columns: 1fr; } }\n  .panel { background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); padding: 16px; }\n  .panel h3 { margin: 0 0 12px; font-size: 14px; color: var(--brand-green-dark); }\n  .user-row { display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid #f0f0f0; font-size: 13px; }\n  .user-row:last-child { border-bottom: none; }\n  .user-row .meta { display: flex; flex-direction: column; }\n  .user-row .meta .name { font-weight: 600; }\n  .user-row .meta .role { font-size: 11.5px; color: var(--muted); }\n  .user-row .actions button { background: transparent !important; border: none; color: var(--muted); font-size: 12px; padding: 4px 6px; }\n  .user-row .actions button:hover { color: var(--brand-red); }\n  .add-user-form .field { margin-bottom: 10px; }\n</style>\n</head>\n<body>\n\n<!-- ============ LOGIN SCREEN ============ -->\n<div id=\"loginScreen\">\n  <div class=\"login-card\">\n    <div class=\"logo-mark\" id=\"loginLogoHolder\">AEP</div>\n    <h1>QC MAP Update</h1>\n    <p class=\"sub\">Masuk untuk melihat dashboard temuan lapangan</p>\n    <div class=\"login-error\" id=\"loginError\"></div>\n    <div class=\"field\">\n      <label>Username</label>\n      <input type=\"text\" id=\"loginUser\" placeholder=\"username\">\n    </div>\n    <div class=\"field\">\n      <label>Password</label>\n      <div class=\"password-wrap\">\n        <input type=\"password\" id=\"loginPass\" placeholder=\"••••••••\" onkeydown=\"if(event.key==='Enter') cobaLogin()\">\n        <button type=\"button\" class=\"eye-btn\" id=\"eyeBtn\" onclick=\"togglePasswordVisibility()\" title=\"Lihat/sembunyikan password\">👁️</button>\n      </div>\n    </div>\n    <button class=\"btn-primary\" id=\"btnLogin\" onclick=\"cobaLogin()\">Masuk</button>\n  </div>\n</div>\n\n<!-- ============ APP SHELL ============ -->\n<div id=\"appScreen\">\n  <div class=\"header-bar\">\n    <div class=\"title-block\">\n      <div id=\"logoHolder\"><div class=\"logo-fallback\">AEP</div></div>\n      <div>\n        <h1>QC MAP Update — Dashboard</h1>\n        <div class=\"sub\" id=\"lastUpdate\">Memuat data...</div>\n      </div>\n    </div>\n    <div class=\"user-chip\">\n      <span id=\"userNameChip\"></span>\n      <span class=\"role-badge\" id=\"userRoleChip\"></span>\n      <button onclick=\"logout()\">Keluar</button>\n    </div>\n  </div>\n\n  <div class=\"tabs\">\n    <button class=\"tab-btn active\" data-tab=\"dashboard\" onclick=\"gantiTab('dashboard')\">📊 Dashboard</button>\n    <button class=\"tab-btn\" data-tab=\"ai\" onclick=\"gantiTab('ai')\">🤖 Konsultasi AI</button>\n    <button class=\"tab-btn\" data-tab=\"admin\" id=\"adminTabBtn\" onclick=\"gantiTab('admin')\" style=\"display:none;\">👤 Kelola User</button>\n    <button class=\"tab-btn\" data-tab=\"pengaturan\" id=\"pengaturanTabBtn\" onclick=\"gantiTab('pengaturan')\" style=\"display:none;\">⚙️ Pengaturan</button>\n  </div>\n\n  <div class=\"content\">\n\n    <!-- ===== TAB: DASHBOARD ===== -->\n    <div class=\"tab-pane active\" id=\"pane-dashboard\">\n      <div class=\"kpi-row\" id=\"kpiRow\"></div>\n\n      <div class=\"toolbar\">\n        <select id=\"filterEstate\"><option value=\"\">Semua Estate</option></select>\n        <select id=\"filterDivisi\"><option value=\"\">Semua Divisi</option></select>\n        <select id=\"filterStatus\">\n          <option value=\"\">Semua Status</option>\n          <option value=\"Open\">Open</option>\n          <option value=\"Closed\">Closed</option>\n        </select>\n        <div class=\"spacer\"></div>\n        <button class=\"ghost\" onclick=\"muatUlang()\">🔄 Refresh</button>\n        <button class=\"download\" onclick=\"downloadCSV()\">⬇️ Download CSV</button>\n        <button class=\"calib-btn\" id=\"btnKalibrasi\" onclick=\"toggleModeKalibrasi()\" disabled>🎯 Mode Kalibrasi</button>\n      </div>\n\n      <div class=\"calib-hint\" id=\"calibHint\"></div>\n\n      <div class=\"layout\">\n        <div class=\"map-wrap\" id=\"mapWrap\">\n          <div class=\"empty-note\" id=\"mapEmptyNote\">Memuat data...</div>\n        </div>\n        <div class=\"legend\">\n          <h3>🗂️ Legenda Temuan</h3>\n          <div id=\"legendList\"></div>\n        </div>\n      </div>\n\n      <div class=\"table-wrap\">\n        <h3>📋 Detail Temuan (klik baris untuk lihat foto)</h3>\n        <table class=\"detail-table\" id=\"detailTable\">\n          <thead>\n            <tr>\n              <th data-key=\"tanggal\">Tanggal<span class=\"arrow\"></span></th>\n              <th data-key=\"estate\">Estate<span class=\"arrow\"></span></th>\n              <th data-key=\"divisi\">Div<span class=\"arrow\"></span></th>\n              <th data-key=\"blok\">Blok<span class=\"arrow\"></span></th>\n              <th data-key=\"temuan\">Temuan<span class=\"arrow\"></span></th>\n              <th data-key=\"status\">Status<span class=\"arrow\"></span></th>\n              <th data-key=\"pengirim\">Pengirim<span class=\"arrow\"></span></th>\n            </tr>\n          </thead>\n          <tbody id=\"detailTableBody\"></tbody>\n        </table>\n      </div>\n    </div>\n\n    <!-- ===== TAB: AI KONSULTASI ===== -->\n    <div class=\"tab-pane\" id=\"pane-ai\">\n      <div class=\"ai-shell\">\n        <div class=\"ai-head\">\n          <h3>Konsultasi Best Practice Perkebunan</h3>\n          <p>Tanyakan soal pengendalian hama, pemupukan, panen, atau agronomi lainnya. AI juga bisa mengaitkan jawabannya dengan data temuan QC terbaru.</p>\n        </div>\n        <div class=\"ai-messages\" id=\"aiMessages\">\n          <div class=\"ai-msg bot\">Halo! Saya asisten agronomi. Tanyakan soal best practice perkebunan sawit — misalnya penanganan pelepah sengklek, jadwal pemupukan, atau standar rotasi panen.</div>\n        </div>\n        <div class=\"ai-typing\" id=\"aiTyping\">AI sedang mengetik...</div>\n        <div class=\"ai-suggestions\">\n          <button onclick=\"kirimSaran('Apa penyebab pelepah sengklek dan cara mencegahnya?')\">Pelepah sengklek</button>\n          <button onclick=\"kirimSaran('Berapa rotasi panen ideal untuk TM sawit?')\">Rotasi panen</button>\n          <button onclick=\"kirimSaran('Bagaimana cara mengendalikan gulma secara efektif dan ramah lingkungan?')\">Kendali gulma</button>\n        </div>\n        <div class=\"ai-input-row\">\n          <input type=\"text\" id=\"aiInput\" placeholder=\"Ketik pertanyaan...\" onkeydown=\"if(event.key==='Enter') kirimPertanyaanAI()\">\n          <button onclick=\"kirimPertanyaanAI()\">Kirim</button>\n        </div>\n      </div>\n    </div>\n\n    <!-- ===== TAB: ADMIN (Kelola User) ===== -->\n    <div class=\"tab-pane\" id=\"pane-admin\">\n      <div class=\"admin-grid\">\n        <div class=\"panel\">\n          <h3>Daftar User</h3>\n          <div id=\"userList\">Memuat...</div>\n        </div>\n        <div class=\"panel\">\n          <h3>Tambah User Baru</h3>\n          <div class=\"add-user-form\">\n            <div class=\"field\"><label>Username</label><input type=\"text\" id=\"newUserName\" placeholder=\"cth: siti.qc\"></div>\n            <div class=\"field\"><label>Nama Lengkap</label><input type=\"text\" id=\"newUserFullName\" placeholder=\"cth: Siti Aminah\"></div>\n            <div class=\"field\"><label>Password Awal</label><input type=\"text\" id=\"newUserPass\" placeholder=\"min. 6 karakter\"></div>\n            <div class=\"field\"><label>Role</label>\n              <select id=\"newUserRole\"><option value=\"Staff\">Staff</option><option value=\"Admin\">Admin</option></select>\n            </div>\n            <div class=\"field\"><label>Estate yang Bisa Diakses (pisah koma, atau ALL)</label><input type=\"text\" id=\"newUserEstate\" placeholder=\"cth: AEP, TIM\"></div>\n            <button onclick=\"tambahUser()\">+ Tambah User</button>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <!-- ===== TAB: PENGATURAN (Logo, dll) ===== -->\n    <div class=\"tab-pane\" id=\"pane-pengaturan\">\n      <div class=\"panel\" style=\"max-width:480px;\">\n        <h3>Logo Perusahaan</h3>\n        <p style=\"font-size:12.5px;color:var(--muted);margin-top:-6px;\">Logo ini akan tampil di layar login dan header dashboard untuk SEMUA user (Admin & Staff), berlaku global — tidak perlu diatur per Estate.</p>\n        <div id=\"logoPreviewWrap\" style=\"margin:14px 0; display:flex; align-items:center; justify-content:center; background:#f6f8f6; border-radius:8px; padding:16px; min-height:90px;\">\n          <span style=\"color:var(--muted);font-size:12.5px;\">Memuat logo saat ini...</span>\n        </div>\n        <div class=\"field\">\n          <label>Pilih Gambar Logo Baru (PNG/JPG, latar transparan atau putih disarankan, maks. 3MB)</label>\n          <input type=\"file\" id=\"logoFileInput\" accept=\"image/png,image/jpeg,image/svg+xml\">\n        </div>\n        <button onclick=\"unggahLogoBaru()\" id=\"btnUnggahLogo\">Simpan Logo</button>\n      </div>\n    </div>\n\n  </div>\n</div>\n\n<div class=\"tooltip\" id=\"tooltip\"></div>\n\n<div class=\"modal-overlay\" id=\"modalOverlay\">\n  <div class=\"modal-box\">\n    <div class=\"modal-close\" onclick=\"tutupModal()\">✕</div>\n    <div class=\"modal-title\" id=\"modalTitle\"></div>\n    <div class=\"modal-sub\" id=\"modalSub\"></div>\n    <div class=\"modal-photos\" id=\"modalPhotos\"><div class=\"modal-loading\">Memuat foto...</div></div>\n  </div>\n</div>\n\n<div class=\"calib-form\" id=\"calibForm\">\n  <div class=\"calib-form-box\">\n    <h4 id=\"calibFormTitle\">Titik Referensi 1</h4>\n    <label>Latitude (contoh: 1.6897)</label>\n    <input type=\"text\" id=\"calibInputLat\" placeholder=\"1.6897\">\n    <label>Longitude (contoh: 100.1439)</label>\n    <input type=\"text\" id=\"calibInputLong\" placeholder=\"100.1439\">\n    <div class=\"btn-row\">\n      <button class=\"btn-cancel\" onclick=\"batalTitikKalibrasi()\">Batal</button>\n      <button onclick=\"simpanTitikKalibrasi()\">Lanjut</button>\n    </div>\n  </div>\n</div>\n\n<script>\n\nvar URL_APP = \"{{URL_APP}}\";\nvar PALET_WARNA = [\"#ef4444\",\"#3b82f6\",\"#f59e0b\",\"#10b981\",\"#8b5cf6\",\"#ec4899\",\"#14b8a6\",\"#f97316\",\"#6366f1\",\"#84cc16\"];\nvar warnaTemuan = {};\nvar semuaData = [];\nvar konfigPeta = null;\nvar estateAktif = null;\n\n// ================= LOGO GLOBAL (BARU) =================\n// Dimuat sekali di awal (sebelum login pun bisa), lalu dipasang di layar login\n// DAN header dashboard. Kalau belum pernah diunggah, tetap pakai fallback teks \"AEP\".\nfunction muatLogoGlobal() {\n  fetch(URL_APP + \"?action=pengaturan\").then(function(r){ return r.json(); }).then(function(hasil) {\n    if (hasil.ok && hasil.LogoDataURI) {\n      document.getElementById(\"loginLogoHolder\").innerHTML = '<img src=\"' + hasil.LogoDataURI + '\">';\n      document.getElementById(\"logoHolder\").innerHTML = '<img class=\"logo\" src=\"' + hasil.LogoDataURI + '\">';\n    }\n  }).catch(function(){ /* diamkan saja - fallback teks tetap tampil */ });\n}\nmuatLogoGlobal();\n\n// ================= TOGGLE LIHAT PASSWORD (BARU) =================\nfunction togglePasswordVisibility() {\n  var input = document.getElementById(\"loginPass\");\n  var btn = document.getElementById(\"eyeBtn\");\n  if (input.type === \"password\") {\n    input.type = \"text\";\n    btn.innerText = \"🙈\";\n  } else {\n    input.type = \"password\";\n    btn.innerText = \"👁️\";\n  }\n}\n\n// ================= SESI / LOGIN =================\nvar sesiToken = localStorage.getItem(\"qcmap_token\") || null;\nvar sesiInfo = null;\ntry { sesiInfo = JSON.parse(localStorage.getItem(\"qcmap_info\") || \"null\"); } catch(e) { sesiInfo = null; }\n\nfunction cobaLogin() {\n  var u = document.getElementById(\"loginUser\").value.trim();\n  var p = document.getElementById(\"loginPass\").value;\n  var errEl = document.getElementById(\"loginError\");\n  var btn = document.getElementById(\"btnLogin\");\n  errEl.style.display = \"none\";\n\n  if (!u || !p) {\n    errEl.innerText = \"Isi username dan password.\";\n    errEl.style.display = \"block\";\n    return;\n  }\n\n  btn.disabled = true;\n  btn.innerText = \"Memproses...\";\n\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify({ aksi: \"login\", username: u, password: p }) })\n    .then(function(r){ return r.json(); })\n    .then(function(hasil) {\n      btn.disabled = false;\n      btn.innerText = \"Masuk\";\n      if (!hasil.ok) {\n        errEl.innerText = hasil.error || \"Login gagal.\";\n        errEl.style.display = \"block\";\n        return;\n      }\n      sesiToken = hasil.token;\n      sesiInfo = { nama: hasil.nama, role: hasil.role, estates: hasil.estates };\n      localStorage.setItem(\"qcmap_token\", sesiToken);\n      localStorage.setItem(\"qcmap_info\", JSON.stringify(sesiInfo));\n      masukKeApp();\n    })\n    .catch(function(err) {\n      btn.disabled = false;\n      btn.innerText = \"Masuk\";\n      errEl.innerText = \"Gagal menghubungi server: \" + err;\n      errEl.style.display = \"block\";\n    });\n}\n\nfunction masukKeApp() {\n  document.getElementById(\"loginScreen\").style.display = \"none\";\n  document.getElementById(\"appScreen\").style.display = \"block\";\n  document.getElementById(\"userNameChip\").innerText = sesiInfo.nama;\n  document.getElementById(\"userRoleChip\").innerText = (sesiInfo.role || \"Staff\").toUpperCase();\n  var isAdmin = sesiInfo.role === \"Admin\";\n  document.getElementById(\"adminTabBtn\").style.display = isAdmin ? \"inline-block\" : \"none\";\n  document.getElementById(\"pengaturanTabBtn\").style.display = isAdmin ? \"inline-block\" : \"none\";\n  document.getElementById(\"btnKalibrasi\").disabled = true; // diaktifkan lagi setelah peta+estate terpilih\n  if (!isAdmin) {\n    document.getElementById(\"btnKalibrasi\").style.display = \"none\"; // Staff tidak bisa kalibrasi sama sekali\n  }\n  muatLogoGlobal();\n  muatAwal();\n}\n\nfunction logout() {\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify({ aksi: \"logout\", token: sesiToken }) }).catch(function(){});\n  localStorage.removeItem(\"qcmap_token\");\n  localStorage.removeItem(\"qcmap_info\");\n  sesiToken = null;\n  sesiInfo = null;\n  document.getElementById(\"appScreen\").style.display = \"none\";\n  document.getElementById(\"loginScreen\").style.display = \"flex\";\n  document.getElementById(\"loginPass\").value = \"\";\n}\n\nif (sesiToken && sesiInfo) {\n  masukKeApp();\n} else {\n  document.getElementById(\"loginScreen\").style.display = \"flex\";\n}\n\n// ================= TABS =================\nfunction gantiTab(nama) {\n  document.querySelectorAll(\".tab-btn\").forEach(function(b){ b.classList.toggle(\"active\", b.dataset.tab === nama); });\n  document.querySelectorAll(\".tab-pane\").forEach(function(p){ p.classList.remove(\"active\"); });\n  document.getElementById(\"pane-\" + nama).classList.add(\"active\");\n  if (nama === \"admin\" && sesiInfo && sesiInfo.role === \"Admin\") muatDaftarUser();\n  if (nama === \"pengaturan\" && sesiInfo && sesiInfo.role === \"Admin\") muatPreviewLogoPengaturan();\n}\n\n// ================= DATA TEMUAN =================\nfunction muatAwal() {\n  muatData();\n}\n\nfunction muatData() {\n  fetch(URL_APP + \"?action=data&token=\" + encodeURIComponent(sesiToken)).then(function(r){\n    if (!r.ok) throw new Error(\"HTTP \" + r.status);\n    return r.text();\n  }).then(function(text) {\n    if (text.trim().charAt(0) === \"<\") {\n      throw new Error(\"URL Web App mengembalikan halaman HTML. Deploy sebagai Web app dengan akses yang benar, lalu buka URL /exec terbaru.\");\n    }\n    var data = JSON.parse(text);\n    if (!Array.isArray(data)) {\n      if (data && data.error && /[Ss]esi/.test(data.error)) {\n        logout();\n        return;\n      }\n      throw new Error((data && data.error) || \"Format data tidak valid\");\n    }\n    semuaData = data;\n    renderSemua();\n    document.getElementById(\"lastUpdate\").innerText = \"Terakhir update: \" + new Date().toLocaleTimeString(\"id-ID\");\n  }).catch(function(err) {\n    document.getElementById(\"lastUpdate\").innerText = \"Gagal memuat data: \" + err;\n  });\n}\n\nfunction muatUlang() { muatData(); }\n\nfunction renderSemua() {\n  isiFilterEstate();\n  isiFilterDivisi();\n  renderKPI();\n  gambarTitikSaja();\n  renderLegenda();\n  renderTabel();\n  document.dispatchEvent(new CustomEvent(\"qc:rendered\"));\n}\n\nfunction isiFilterEstate() {\n  var select = document.getElementById(\"filterEstate\");\n  var terpilih = select.value;\n  var estateSet = {};\n  semuaData.forEach(function(d){ if (d.estate) estateSet[d.estate] = true; });\n  select.innerHTML = '<option value=\"\">Semua Estate</option>';\n  var daftarEstate = Object.keys(estateSet).sort();\n  daftarEstate.forEach(function(e){\n    var opt = document.createElement(\"option\");\n    opt.value = e; opt.innerText = e;\n    select.appendChild(opt);\n  });\n  select.value = terpilih;\n\n  if (estateAktif === null && !terpilih && daftarEstate.length > 0) {\n    select.value = daftarEstate[0];\n    muatPetaUntukEstate(daftarEstate[0]);\n  }\n}\n\nfunction isiFilterDivisi() {\n  var select = document.getElementById(\"filterDivisi\");\n  var terpilih = select.value;\n  var estate = document.getElementById(\"filterEstate\").value;\n  var divSet = {};\n  semuaData.forEach(function(d){ if (!estate || d.estate === estate) divSet[d.divisi] = true; });\n  select.innerHTML = '<option value=\"\">Semua Divisi</option>';\n  Object.keys(divSet).sort().forEach(function(dv){\n    var opt = document.createElement(\"option\");\n    opt.value = dv; opt.innerText = \"Divisi \" + dv;\n    select.appendChild(opt);\n  });\n  select.value = terpilih;\n}\n\nfunction dataTerfilter() {\n  var estate = document.getElementById(\"filterEstate\").value;\n  var divisi = document.getElementById(\"filterDivisi\").value;\n  var status = document.getElementById(\"filterStatus\").value;\n  return semuaData.filter(function(d){\n    if (estate && d.estate !== estate) return false;\n    if (divisi && d.divisi !== divisi) return false;\n    if (status && (d.status || \"\").toLowerCase() !== status.toLowerCase()) return false;\n    return true;\n  });\n}\n\nfunction renderKPI() {\n  var data = dataTerfilter();\n  var total = data.length;\n  var open = data.filter(function(d){ return (d.status||\"\").toLowerCase() === \"open\"; }).length;\n  var closed = data.filter(function(d){ return [\"close\",\"closed\",\"selesai\"].indexOf(String(d.status||\"\").trim().toLowerCase()) !== -1; }).length;\n  var estateUnik = {};\n  data.forEach(function(d){ if (d.estate) estateUnik[d.estate] = true; });\n\n  var kpiRow = document.getElementById(\"kpiRow\");\n  kpiRow.innerHTML =\n    '<div class=\"kpi-card\"><div class=\"num\">' + total + '</div><div class=\"label\">Total Temuan</div></div>' +\n    '<div class=\"kpi-card accent-red\"><div class=\"num\" style=\"color:#dc2626\">' + open + '</div><div class=\"label\">Status Open</div></div>' +\n    '<div class=\"kpi-card\"><div class=\"num\" style=\"color:#16a34a\">' + closed + '</div><div class=\"label\">Status Closed</div></div>' +\n    '<div class=\"kpi-card\"><div class=\"num\">' + Object.keys(estateUnik).length + '</div><div class=\"label\">Estate Terpantau</div></div>';\n}\n\n// ================= DOWNLOAD CSV =================\nfunction downloadCSV() {\n  var data = dataTerfilter();\n  if (data.length === 0) { alert(\"Tidak ada data untuk diunduh pada filter ini.\"); return; }\n  var header = [\"Tanggal\",\"Estate\",\"Divisi\",\"Blok\",\"Temuan\",\"Status\",\"Pengirim\"];\n  var rows = data.map(function(d){ return [d.tanggal,d.estate,d.divisi,d.blok,d.temuan,d.status,d.pengirim]; });\n  var csv = [header].concat(rows).map(function(r){\n    return r.map(function(v){ return '\"' + String(v == null ? \"\" : v).replace(/\"/g,'\"\"') + '\"'; }).join(\",\");\n  }).join(\"\\n\");\n  var blob = new Blob([\"\\uFEFF\" + csv], { type: \"text/csv;charset=utf-8;\" });\n  var url = URL.createObjectURL(blob);\n  var a = document.createElement(\"a\");\n  a.href = url;\n  var estateLabel = document.getElementById(\"filterEstate\").value || \"semua-estate\";\n  a.download = \"temuan_qc_\" + estateLabel + \"_\" + new Date().toISOString().slice(0,10) + \".csv\";\n  document.body.appendChild(a);\n  a.click();\n  document.body.removeChild(a);\n  URL.revokeObjectURL(url);\n}\n\n// ================= PEMUATAN PETA PER ESTATE =================\nvar kalibrasi = null;\nvar mediaAsli = { lebar: 0, tinggi: 0 };\nvar modeKalibrasi = false;\nvar titikKalibrasiSementara = [];\nvar kalibrasiPending = null;\n\nfunction muatPetaUntukEstate(estate, paksaMuatUlang) {\n  var mapWrap = document.getElementById(\"mapWrap\");\n  var btnKalibrasi = document.getElementById(\"btnKalibrasi\");\n\n  if (!estate) {\n    estateAktif = \"\";\n    konfigPeta = null;\n    kalibrasi = null;\n    mapWrap.innerHTML = '<div class=\"empty-note\">Pilih salah satu Estate di filter atas untuk menampilkan peta temuannya.</div>';\n    btnKalibrasi.disabled = true;\n    return;\n  }\n\n  if (estate === estateAktif && !paksaMuatUlang) {\n    gambarTitikSaja();\n    return;\n  }\n\n  mapWrap.innerHTML = '<div class=\"empty-note\">Memuat peta estate ' + estate + '...</div>';\n\n  fetch(URL_APP + \"?action=config&estate=\" + encodeURIComponent(estate) + \"&token=\" + encodeURIComponent(sesiToken)).then(function(r){\n    if (!r.ok) throw new Error(\"HTTP \" + r.status);\n    return r.text();\n  }).then(function(text) {\n    if (text.trim().charAt(0) === \"<\") {\n      throw new Error(\"URL Web App mengembalikan halaman HTML. Deploy sebagai Web app dengan akses yang benar, lalu buka URL /exec terbaru.\");\n    }\n    var cfg = JSON.parse(text);\n    if (cfg.ok === false) throw new Error(cfg.error || \"Gagal membaca konfigurasi\");\n    konfigPeta = cfg;\n    estateAktif = estate;\n    if (sesiInfo.role === \"Admin\") btnKalibrasi.disabled = false;\n    renderPetaGambar();\n  }).catch(function(err) {\n    mapWrap.innerHTML = '<div class=\"empty-note\">⚠️ Gagal memuat peta estate ' + estate + ': ' + err +\n      '<br><br>Cek sheet \"Config_Peta\": harus ada kolom berjudul persis <b>' + estate + '</b> dengan baris GambarURL terisi link Drive yang valid.</div>';\n  });\n}\n\nfunction isPdfDataUri(dataUri) {\n  return dataUri && dataUri.indexOf(\"data:application/pdf\") === 0;\n}\n\nvar pdfJsSudahDimuat = false;\nfunction muatPdfJs() {\n  if (pdfJsSudahDimuat && window.pdfjsLib) {\n    return Promise.resolve();\n  }\n  return new Promise(function(resolve, reject) {\n    var script = document.createElement(\"script\");\n    script.src = \"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js\";\n    script.onload = function() {\n      pdfJsSudahDimuat = true;\n      resolve();\n    };\n    script.onerror = function() {\n      reject(new Error(\"Gagal memuat pdf.js dari CDN\"));\n    };\n    document.head.appendChild(script);\n  });\n}\n\nfunction renderPetaGambar() {\n  var mapWrap = document.getElementById(\"mapWrap\");\n  if (!konfigPeta || !konfigPeta.GambarDataURI) {\n    mapWrap.innerHTML = '<div class=\"empty-note\">Peta untuk estate <b>' + estateAktif + '</b> belum bisa ditampilkan.<br>Cek: sheet \"Config_Peta\" harus punya kolom berjudul persis <b>' + estateAktif + '</b>, dan baris GambarURL di kolom itu berisi link Drive yang valid & bisa diakses akun yang deploy script ini.</div>';\n    return;\n  }\n\n  mapWrap.innerHTML = \"\";\n\n  if (isPdfDataUri(konfigPeta.GambarDataURI)) {\n    mapWrap.innerHTML = '<div class=\"empty-note\">Memuat penampil PDF...</div>';\n    muatPdfJs().then(function() {\n      mapWrap.innerHTML = \"\";\n      renderPetaDariPDF(konfigPeta.GambarDataURI);\n    }).catch(function(err) {\n      mapWrap.innerHTML = '<div class=\"empty-note\">⚠️ Gagal memuat library PDF: ' + err + '</div>';\n    });\n  } else {\n    var img = document.createElement(\"img\");\n    img.id = \"mapImg\";\n    img.src = konfigPeta.GambarDataURI;\n    mapWrap.appendChild(img);\n    img.onload = function() {\n      mediaAsli.lebar = img.naturalWidth;\n      mediaAsli.tinggi = img.naturalHeight;\n      setelahMediaSiap();\n    };\n  }\n}\n\nfunction renderPetaDariPDF(dataUri) {\n  var mapWrap = document.getElementById(\"mapWrap\");\n  var base64 = dataUri.split(\",\")[1];\n  var byteChars = atob(base64);\n  var byteNumbers = new Array(byteChars.length);\n  for (var i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);\n  var byteArray = new Uint8Array(byteNumbers);\n\n  pdfjsLib.GlobalWorkerOptions.workerSrc = \"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js\";\n\n  pdfjsLib.getDocument({ data: byteArray }).promise.then(function(pdf) {\n    return pdf.getPage(1);\n  }).then(function(page) {\n    var viewportDasar = page.getViewport({ scale: 1 });\n    var skala = 2200 / viewportDasar.width;\n    var viewport = page.getViewport({ scale: skala });\n\n    var canvas = document.createElement(\"canvas\");\n    canvas.id = \"mapImg\";\n    canvas.width = viewport.width;\n    canvas.height = viewport.height;\n    canvas.style.width = \"100%\";\n    canvas.style.display = \"block\";\n    mapWrap.appendChild(canvas);\n\n    var ctx = canvas.getContext(\"2d\");\n    page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {\n      mediaAsli.lebar = canvas.width;\n      mediaAsli.tinggi = canvas.height;\n      setelahMediaSiap();\n    });\n  }).catch(function(err) {\n    mapWrap.innerHTML = '<div class=\"empty-note\">⚠️ Gagal render PDF: ' + err + '</div>';\n  });\n}\n\nfunction setelahMediaSiap() {\n  var mapWrap = document.getElementById(\"mapWrap\");\n\n  var ref1 = { lat: parseFloat(konfigPeta.Ref1_Lat), long: parseFloat(konfigPeta.Ref1_Long), x: parseFloat(konfigPeta.Ref1_PixelX), y: parseFloat(konfigPeta.Ref1_PixelY) };\n  var ref2 = { lat: parseFloat(konfigPeta.Ref2_Lat), long: parseFloat(konfigPeta.Ref2_Long), x: parseFloat(konfigPeta.Ref2_PixelX), y: parseFloat(konfigPeta.Ref2_PixelY) };\n\n  var dx = ref2.x - ref1.x, dy = ref2.y - ref1.y, dLong = ref2.long - ref1.long, dLat = ref2.lat - ref1.lat;\n  var kalibrasiValid = [ref1.lat,ref1.long,ref1.x,ref1.y,ref2.lat,ref2.long,ref2.x,ref2.y].every(function(v){return isFinite(v);}) && Math.abs(dx)>1 && Math.abs(dy)>1 && Math.abs(dLong)>0.0000001 && Math.abs(dLat)>0.0000001;\n\n  if (!kalibrasiValid) {\n    var note = document.createElement(\"div\");\n    note.className = \"empty-note\";\n    var pesanKalibrasi = sesiInfo.role === \"Admin\"\n      ? \"Buka <b>Pengaturan → Kalibrasi Peta</b>. Pilih dua referensi yang berbeda secara horizontal dan vertikal.\"\n      : \"Hubungi Admin untuk mengkalibrasi peta ini.\";\n    note.innerHTML = \"⚠️ Kalibrasi peta estate <b>\" + estateAktif + \"</b> belum lengkap atau tidak valid — hanya titik koreksi manual yang dapat ditampilkan.<br>\" + pesanKalibrasi;\n    mapWrap.appendChild(note);\n    kalibrasi = null;\n    gambarTitikSaja();\n    return;\n  }\n\n  kalibrasi = {\n    ref1: ref1, ref2: ref2,\n    scaleX: dx / dLong,\n    scaleY: dy / dLat\n  };\n\n  gambarTitikSaja();\n  window.addEventListener(\"resize\", gambarTitikSaja);\n}\n\n/* V100: implementasi gambarTitikSaja lama dinonaktifkan. */\n\nfunction ambilWarna(temuan) {\n  if (!warnaTemuan[temuan]) {\n    var idx = Object.keys(warnaTemuan).length % PALET_WARNA.length;\n    warnaTemuan[temuan] = PALET_WARNA[idx];\n  }\n  return warnaTemuan[temuan];\n}\n\nfunction tampilkanTooltip(ev, d) {\n  var tip = document.getElementById(\"tooltip\");\n  var statusClass = (d.status||\"\").toLowerCase() === \"open\" ? \"status-open\" : \"status-closed\";\n  tip.innerHTML =\n    \"<b>\" + d.temuan + \"</b><br>\" +\n    \"Blok \" + d.blok + \" · \" + d.estate + \" Div \" + d.divisi + \"<br>\" +\n    \"<span class='\" + statusClass + \"'>\" + d.status + \"</span><br>\" +\n    d.tanggal;\n  tip.style.display = \"block\";\n  posisikanTooltip(ev);\n}\n\nfunction posisikanTooltip(ev) {\n  var tip = document.getElementById(\"tooltip\");\n  var wrapRect = document.getElementById(\"mapWrap\").getBoundingClientRect();\n  tip.style.left = (ev.clientX - wrapRect.left + 14) + \"px\";\n  tip.style.top = (ev.clientY - wrapRect.top + 14) + \"px\";\n}\n\n/* V100: implementasi renderLegenda lama dinonaktifkan. */\n\n// ================= TABEL DETAIL =================\nvar urutanTabel = { key: \"tanggal\", arah: -1 };\n\nfunction renderTabel() {\n  var data = dataTerfilter().slice();\n  var key = urutanTabel.key;\n  var arah = urutanTabel.arah;\n\n  data.sort(function(a, b) {\n    var va = (a[key] || \"\").toString();\n    var vb = (b[key] || \"\").toString();\n    if (key === \"tanggal\") {\n      va = va.split(\" \")[0].split(\"/\").reverse().join(\"\") + (va.split(\" \")[1] || \"\");\n      vb = vb.split(\" \")[0].split(\"/\").reverse().join(\"\") + (vb.split(\" \")[1] || \"\");\n    }\n    if (va < vb) return -1 * arah;\n    if (va > vb) return 1 * arah;\n    return 0;\n  });\n\n  var tbody = document.getElementById(\"detailTableBody\");\n  if (data.length === 0) {\n    tbody.innerHTML = '<tr><td colspan=\"7\" style=\"text-align:center;color:var(--muted);padding:20px;\">Tidak ada data.</td></tr>';\n    return;\n  }\n\n  tbody.innerHTML = \"\";\n  data.forEach(function(d) {\n    var tr = document.createElement(\"tr\");\n    tr.className = \"row-clickable\";\n    var statusClass = (d.status||\"\").toLowerCase() === \"open\" ? \"badge-open\" : \"badge-closed\";\n    tr.innerHTML =\n      \"<td>\" + (d.tanggal||\"-\") + \"</td>\" +\n      \"<td>\" + (d.estate||\"-\") + \"</td>\" +\n      \"<td>\" + (d.divisi||\"-\") + \"</td>\" +\n      \"<td>\" + (d.blok||\"-\") + \"</td>\" +\n      \"<td>\" + (d.temuan||\"-\") + \"</td>\" +\n      \"<td><span class='badge-status \" + statusClass + \"'>\" + (d.status||\"-\") + \"</span></td>\" +\n      \"<td>\" + (d.pengirim||\"-\") + \"</td>\";\n    tr.addEventListener(\"click\", function(){ bukaModalFoto(d); });\n    tbody.appendChild(tr);\n  });\n\n  document.querySelectorAll(\"#detailTable th\").forEach(function(th) {\n    var arrowEl = th.querySelector(\".arrow\");\n    if (th.getAttribute(\"data-key\") === key) {\n      arrowEl.innerText = arah === 1 ? \"▲\" : \"▼\";\n    } else {\n      arrowEl.innerText = \"\";\n    }\n  });\n}\n\ndocument.querySelectorAll(\"#detailTable th\").forEach(function(th) {\n  th.addEventListener(\"click\", function() {\n    var key = th.getAttribute(\"data-key\");\n    if (urutanTabel.key === key) {\n      urutanTabel.arah *= -1;\n    } else {\n      urutanTabel.key = key;\n      urutanTabel.arah = 1;\n    }\n    renderTabel();\n  });\n});\n\n// ================= MODAL FOTO =================\n/* V100: implementasi bukaModalFoto lama dinonaktifkan. */\n\nfunction tutupModal() {\n  document.getElementById(\"modalOverlay\").style.display = \"none\";\n}\n\ndocument.getElementById(\"modalOverlay\").addEventListener(\"click\", function(ev) {\n  if (ev.target.id === \"modalOverlay\") tutupModal();\n});\n\n// ================= MODE KALIBRASI INTERAKTIF (khusus Admin) =================\nfunction toggleModeKalibrasi() {\n  if (!modeKalibrasi && !estateAktif) {\n    alert(\"Pilih Estate dulu di filter atas sebelum melakukan kalibrasi peta.\");\n    return;\n  }\n\n  modeKalibrasi = !modeKalibrasi;\n  titikKalibrasiSementara = [];\n  document.querySelectorAll(\".calib-point\").forEach(function(p){ p.remove(); });\n\n  var btn = document.getElementById(\"btnKalibrasi\");\n  var hint = document.getElementById(\"calibHint\");\n  if (modeKalibrasi) {\n    btn.classList.add(\"active\");\n    btn.innerText = \"✕ Batalkan Kalibrasi\";\n    hint.innerHTML = \"Mode kalibrasi aktif untuk peta estate <b>\" + estateAktif + \"</b> — klik titik pada peta yang kamu tahu koordinat GPS-nya (klik 2 titik berbeda).\";\n    hint.style.display = \"block\";\n  } else {\n    btn.classList.remove(\"active\");\n    btn.innerText = \"🎯 Mode Kalibrasi\";\n    hint.style.display = \"none\";\n  }\n}\n\ndocument.getElementById(\"mapWrap\").addEventListener(\"click\", function(ev) {\n  if (!modeKalibrasi) return;\n  if (ev.target.classList.contains(\"calib-point\") || ev.target.closest(\".calib-point\")) return;\n\n  var mediaEl = document.getElementById(\"mapImg\");\n  if (!mediaEl || !mediaAsli.lebar) return;\n\n  var rect = mediaEl.getBoundingClientRect();\n  var xRel = ev.clientX - rect.left;\n  var yRel = ev.clientY - rect.top;\n  if (xRel < 0 || yRel < 0 || xRel > rect.width || yRel > rect.height) return;\n\n  var faktorX = mediaAsli.lebar / rect.width;\n  var faktorY = mediaAsli.tinggi / rect.height;\n  var pixelXAsli = xRel * faktorX;\n  var pixelYAsli = yRel * faktorY;\n\n  var mapWrap = document.getElementById(\"mapWrap\");\n  var dot = document.createElement(\"div\");\n  dot.className = \"calib-point\";\n  dot.style.left = xRel + \"px\";\n  dot.style.top = yRel + \"px\";\n  var nomor = titikKalibrasiSementara.length + 1;\n  dot.innerHTML = '<span class=\"num\">Titik ' + nomor + '</span>';\n  mapWrap.appendChild(dot);\n\n  kalibrasiPending = { pixelX: pixelXAsli, pixelY: pixelYAsli };\n  document.getElementById(\"calibFormTitle\").innerText = \"Titik Referensi \" + nomor;\n  document.getElementById(\"calibInputLat\").value = \"\";\n  document.getElementById(\"calibInputLong\").value = \"\";\n  document.getElementById(\"calibForm\").style.display = \"flex\";\n});\n\nfunction batalTitikKalibrasi() {\n  document.getElementById(\"calibForm\").style.display = \"none\";\n  var titikVisual = document.querySelectorAll(\".calib-point\");\n  var terakhir = titikVisual[titikVisual.length - 1];\n  if (terakhir && titikKalibrasiSementara.length < titikVisual.length) {\n    terakhir.remove();\n  }\n  kalibrasiPending = null;\n}\n\nfunction simpanTitikKalibrasi() {\n  var lat = parseFloat(document.getElementById(\"calibInputLat\").value);\n  var long = parseFloat(document.getElementById(\"calibInputLong\").value);\n  if (isNaN(lat) || isNaN(long)) {\n    alert(\"Isi Latitude dan Longitude dengan angka yang valid.\");\n    return;\n  }\n\n  titikKalibrasiSementara.push({ lat: lat, long: long, pixelX: kalibrasiPending.pixelX, pixelY: kalibrasiPending.pixelY });\n  document.getElementById(\"calibForm\").style.display = \"none\";\n  kalibrasiPending = null;\n\n  if (titikKalibrasiSementara.length === 2) {\n    kirimKalibrasiKeServer();\n  }\n}\n\nfunction kirimKalibrasiKeServer() {\n  var estateUntukKalibrasi = estateAktif;\n  var payload = {\n    aksi: \"simpanKalibrasi\",\n    token: sesiToken,\n    estate: estateUntukKalibrasi,\n    lebarAsli: mediaAsli.lebar,\n    tinggiAsli: mediaAsli.tinggi,\n    ref1: titikKalibrasiSementara[0],\n    ref2: titikKalibrasiSementara[1]\n  };\n\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify(payload) })\n    .then(function(r){ return r.json(); })\n    .then(function(hasil) {\n      if (hasil.ok) {\n        alert(\"✅ Kalibrasi berhasil disimpan! Peta akan dimuat ulang.\");\n        toggleModeKalibrasi();\n        muatPetaUntukEstate(estateUntukKalibrasi, true);\n      } else {\n        alert(\"❌ Gagal menyimpan kalibrasi: \" + (hasil.error || \"tidak diketahui\"));\n      }\n    })\n    .catch(function(err) {\n      alert(\"❌ Gagal menghubungi server: \" + err);\n    });\n}\n\ndocument.getElementById(\"filterEstate\").addEventListener(\"change\", function(){\n  isiFilterDivisi();\n  renderKPI();\n  renderLegenda();\n  renderTabel();\n  muatPetaUntukEstate(this.value);\n});\ndocument.getElementById(\"filterDivisi\").addEventListener(\"change\", function(){ renderKPI(); gambarTitikSaja(); renderLegenda(); renderTabel(); });\ndocument.getElementById(\"filterStatus\").addEventListener(\"change\", function(){ renderKPI(); gambarTitikSaja(); renderLegenda(); renderTabel(); });\n\n// ================= AI KONSULTASI =================\nfunction kirimSaran(teks) {\n  document.getElementById(\"aiInput\").value = teks;\n  kirimPertanyaanAI();\n}\n\nfunction kirimPertanyaanAI() {\n  var input = document.getElementById(\"aiInput\");\n  var teks = input.value.trim();\n  if (!teks) return;\n  var box = document.getElementById(\"aiMessages\");\n\n  var userMsg = document.createElement(\"div\");\n  userMsg.className = \"ai-msg user\";\n  userMsg.innerText = teks;\n  box.appendChild(userMsg);\n  input.value = \"\";\n  box.scrollTop = box.scrollHeight;\n\n  document.getElementById(\"aiTyping\").style.display = \"block\";\n\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify({ aksi: \"tanyaAgronomi\", token: sesiToken, pertanyaan: teks }) })\n    .then(function(r){ return r.json(); })\n    .then(function(hasil) {\n      document.getElementById(\"aiTyping\").style.display = \"none\";\n      var botMsg = document.createElement(\"div\");\n      botMsg.className = \"ai-msg bot\";\n      botMsg.innerText = hasil.ok ? hasil.jawaban : (\"❌ \" + (hasil.error || \"Gagal mendapatkan jawaban.\"));\n      box.appendChild(botMsg);\n      box.scrollTop = box.scrollHeight;\n    })\n    .catch(function(err) {\n      document.getElementById(\"aiTyping\").style.display = \"none\";\n      var botMsg = document.createElement(\"div\");\n      botMsg.className = \"ai-msg bot\";\n      botMsg.innerText = \"❌ Gagal menghubungi server: \" + err;\n      box.appendChild(botMsg);\n      box.scrollTop = box.scrollHeight;\n    });\n}\n\n// ================= ADMIN: KELOLA USER =================\nfunction muatDaftarUser() {\n  var list = document.getElementById(\"userList\");\n  list.innerHTML = \"Memuat...\";\n  fetch(URL_APP + \"?action=users&token=\" + encodeURIComponent(sesiToken)).then(function(r){ return r.json(); }).then(function(hasil) {\n    if (!hasil.ok) { list.innerHTML = '<div style=\"color:var(--brand-red);font-size:12.5px;\">' + hasil.error + '</div>'; return; }\n    if (hasil.users.length === 0) { list.innerHTML = '<div style=\"color:var(--muted);font-size:12.5px;\">Belum ada user.</div>'; return; }\n    list.innerHTML = \"\";\n    hasil.users.forEach(function(u) {\n      var row = document.createElement(\"div\");\n      row.className = \"user-row\";\n      row.innerHTML =\n        '<div class=\"meta\"><span class=\"name\">' + u.nama + ' <span style=\"color:var(--muted);font-weight:400;\">(' + u.username + ')</span></span>' +\n        '<span class=\"role\">' + u.role + ' · ' + u.estates + '</span></div>' +\n        '<div class=\"actions\"><button onclick=\"hapusUser(\\'' + u.username + '\\')\">Hapus</button></div>';\n      list.appendChild(row);\n    });\n  }).catch(function(err) {\n    list.innerHTML = '<div style=\"color:var(--brand-red);font-size:12.5px;\">Gagal memuat: ' + err + '</div>';\n  });\n}\n\nfunction tambahUser() {\n  var uname = document.getElementById(\"newUserName\").value.trim();\n  var nama = document.getElementById(\"newUserFullName\").value.trim();\n  var pass = document.getElementById(\"newUserPass\").value.trim();\n  var role = document.getElementById(\"newUserRole\").value;\n  var estateStr = document.getElementById(\"newUserEstate\").value.trim();\n\n  if (!uname || !pass) { alert(\"Isi username dan password.\"); return; }\n  if (pass.length < 6) { alert(\"Password minimal 6 karakter.\"); return; }\n\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify({\n    aksi: \"tambahUser\", token: sesiToken, username: uname, password: pass,\n    nama: nama || uname, role: role, estates: estateStr || \"ALL\"\n  })}).then(function(r){ return r.json(); }).then(function(hasil) {\n    if (!hasil.ok) { alert(\"❌ \" + hasil.error); return; }\n    document.getElementById(\"newUserName\").value = \"\";\n    document.getElementById(\"newUserFullName\").value = \"\";\n    document.getElementById(\"newUserPass\").value = \"\";\n    document.getElementById(\"newUserEstate\").value = \"\";\n    muatDaftarUser();\n  }).catch(function(err) { alert(\"❌ Gagal menghubungi server: \" + err); });\n}\n\nfunction hapusUser(username) {\n  if (!confirm(\"Hapus user '\" + username + \"'?\")) return;\n  fetch(URL_APP, { method: \"POST\", body: JSON.stringify({ aksi: \"hapusUser\", token: sesiToken, username: username }) })\n    .then(function(r){ return r.json(); })\n    .then(function(hasil) {\n      if (!hasil.ok) { alert(\"❌ \" + hasil.error); return; }\n      muatDaftarUser();\n    })\n    .catch(function(err) { alert(\"❌ Gagal menghubungi server: \" + err); });\n}\n\n// ================= PENGATURAN: LOGO PERUSAHAAN (BARU) =================\nfunction muatPreviewLogoPengaturan() {\n  var wrap = document.getElementById(\"logoPreviewWrap\");\n  wrap.innerHTML = '<span style=\"color:var(--muted);font-size:12.5px;\">Memuat logo saat ini...</span>';\n  fetch(URL_APP + \"?action=pengaturan\").then(function(r){ return r.json(); }).then(function(hasil) {\n    if (hasil.ok && hasil.LogoDataURI) {\n      wrap.innerHTML = '<img src=\"' + hasil.LogoDataURI + '\" style=\"max-height:80px;max-width:100%;\">';\n    } else {\n      wrap.innerHTML = '<span style=\"color:var(--muted);font-size:12.5px;\">Belum ada logo diunggah. Memakai logo bawaan \"AEP\".</span>';\n    }\n  }).catch(function() {\n    wrap.innerHTML = '<span style=\"color:var(--brand-red);font-size:12.5px;\">Gagal memuat logo saat ini.</span>';\n  });\n}\n\nfunction unggahLogoBaru() {\n  var fileInput = document.getElementById(\"logoFileInput\");\n  var file = fileInput.files[0];\n  if (!file) { alert(\"Pilih file gambar dulu.\"); return; }\n  if (file.size > 3 * 1024 * 1024) { alert(\"Ukuran file maksimal 3MB.\"); return; }\n\n  var btn = document.getElementById(\"btnUnggahLogo\");\n  btn.disabled = true;\n  btn.innerText = \"Mengunggah...\";\n\n  var reader = new FileReader();\n  reader.onload = function() {\n    fetch(URL_APP, { method: \"POST\", body: JSON.stringify({ aksi: \"simpanLogo\", token: sesiToken, logoBase64: reader.result }) })\n      .then(function(r){ return r.json(); })\n      .then(function(hasil) {\n        btn.disabled = false;\n        btn.innerText = \"Simpan Logo\";\n        if (!hasil.ok) { alert(\"❌ \" + hasil.error); return; }\n        alert(\"✅ Logo berhasil diperbarui! Tampil untuk semua user mulai sekarang.\");\n        fileInput.value = \"\";\n        muatPreviewLogoPengaturan();\n        muatLogoGlobal();\n      })\n      .catch(function(err) {\n        btn.disabled = false;\n        btn.innerText = \"Simpan Logo\";\n        alert(\"❌ Gagal menghubungi server: \" + err);\n      });\n  };\n  reader.readAsDataURL(file);\n}\n\nwindow.addEventListener(\"focus\", function(){ if (sesiToken) muatData(); });\ndocument.addEventListener(\"visibilitychange\", function(){ if (!document.hidden && sesiToken) muatData(); });\n</script>\n</body>\n</html>\n";


/* Audit V100: handleCommand memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// FUNGSI MENGAMBIL 5 DATA TERAKHIR DARI SPREADSHEET
function cekDataTemuan(chatId, estate, divisi, replyTo) {
  try {
    var sheetQC = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
    var data = sheetQC.getDataRange().getValues();

    var result = [];
    for (var i = data.length - 1; i >= 1; i--) {
      var row = data[i];
      var rowEstate = row[2] ? row[2].toString().toUpperCase() : "";
      var rowDivisi = row[3] ? row[3].toString() : "";

      if (rowEstate === estate && rowDivisi === divisi) {
        result.push(row);
        if (result.length === 5) break;
      }
    }

    if (result.length === 0) {
      sendMessage(chatId, "🔍 Tidak ada data temuan untuk Estate *" + estate + "* Divisi *" + divisi + "*.", replyTo);
      return;
    }

    var replyMsg = "📋 *5 Temuan Terakhir Estate " + estate + " Divisi " + divisi + ":*\n\n";
    for (var j = 0; j < result.length; j++) {
      var r = result[j];
      var tgl = (r[1] instanceof Date) ? Utilities.formatDate(r[1], "Asia/Jakarta", "dd/MM/yy HH:mm") : r[1];

      replyMsg += "*" + (j + 1) + ". Blok " + r[4] + "* (" + tgl + ")\n";
      replyMsg += "   Temuan: " + r[6] + "\n";
      replyMsg += "   Status: " + r[8] + "\n\n";
    }

    sendMessage(chatId, replyMsg, replyTo);

  } catch (e) {
    logError("cekDataTemuan", e.message, estate + " " + divisi);
    sendMessage(chatId, "❌ Gagal mengambil data. Cek Log Error.", replyTo);
  }
}

// Ekstrak satu field dari teks caption berdasarkan keyword, contoh: ekstrakField(text, "Estate")
/* Audit V100: ekstrakField memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// Ambil nama/username pengirim dari objek message Telegram, contoh hasil: "Budi Santoso (@budis)"
function ambilInfoPengirim(message) {
  var from = message && message.from;
  if (!from) return "-";
  var nama = from.first_name || "";
  if (from.last_name) nama += " " + from.last_name;
  if (from.username) nama += " (@" + from.username + ")";
  nama = nama.trim();
  return nama || ("ID:" + from.id);
}

// FUNGSI MEMPROSES LAPORAN FOTO (single foto, tanpa media_group_id)
/* Audit V100: prosesData memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// Ambil foto dari Telegram sebagai Blob (dipakai bareng untuk upload Drive & analisis AI)
/* Audit V100: ambilFotoBlob memakai satu implementasi di Code.gs. */

// Upload blob foto ke Drive, kembalikan URL-nya
/* Audit V100: simpanBlobKeDrive memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// ============================================================
// --- FITUR ALBUM (kirim banyak foto dengan 1 caption) ---
// ============================================================

function getOrCreateBufferSheet() {
  var ss = SpreadsheetApp.openById(sheetID);
  var sheet = ss.getSheetByName("Buffer_Album");
  if (!sheet) {
    sheet = ss.insertSheet("Buffer_Album");
    sheet.appendRow(["GroupID", "ChatID", "ReplyMsgID", "Caption", "FileID", "Timestamp", "Pengirim"]);
  }
  return sheet;
}

function tambahKeBufferAlbum(message) {
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try {
    var sheet=getOrCreateBufferSheet(),media=qcMediaTelegramV84_(message),chatId=message.chat.id;
    if(!media.fileId)return;
    var rows=sheet.getDataRange().getValues();
    if(rows.slice(1).some(function(r){return String(r[1])===String(chatId)&&String(r[2])===String(message.message_id);}))return;
    sheet.appendRow([message.media_group_id,chatId,message.message_id,message.caption||'',media.fileId,new Date(),ambilInfoPengirim(message),message.from&&message.from.id||'',media.jenis,media.thumbnailId||'']);
  }finally{lock.releaseLock();}
}

function processMediaGroupBuffer() {
  var lock=LockService.getScriptLock(),store=PropertiesService.getScriptProperties(),leaseKey='QC_ALBUM_WORKER_LEASE',lease=String(Date.now()),groups={};
  lock.waitLock(20000);
  try {
    var running=Number(store.getProperty(leaseKey)||0);
    if(running&&Date.now()-running<600000)return;
    store.setProperty(leaseKey,lease);
    getOrCreateBufferSheet().getDataRange().getValues().slice(1).forEach(function(r){if(!r[0])return;var key=String(r[1])+':'+String(r[0]);(groups[key]||(groups[key]=[])).push({row:r});});
  }finally{lock.releaseLock();}
  try {
    var started=Date.now();
    Object.keys(groups).some(function(key){
      if(Date.now()-started>240000)return true;
      var items=groups[key],last=Math.max.apply(null,items.map(function(it){return new Date(it.row[5]).getTime();}));
      if(!isFinite(last)||Date.now()-last<20000)return false;
      var success=finalisasiAlbum(key,items);
      if(success!==true)return false; // Failed albums remain recoverable in the buffer.
      var ids={};items.forEach(function(it){ids[String(it.row[1])+':'+String(it.row[2])]=true;});
      lock.waitLock(20000);
      try {
        var sheet=getOrCreateBufferSheet(),current=sheet.getDataRange().getValues();
        for(var i=current.length-1;i>=1;i--)if(ids[String(current[i][1])+':'+String(current[i][2])])sheet.deleteRow(i+1);
      }finally{lock.releaseLock();}
      return false;
    });
  }catch(e){logError('processMediaGroupBuffer',e.message,'');}
  finally{lock.waitLock(20000);try{if(store.getProperty(leaseKey)===lease)store.deleteProperty(leaseKey);}finally{lock.releaseLock();}}
}

/* Audit V100: finalisasiAlbum memakai satu implementasi di ZZZ_V86_Hotfix.gs. */

// Kirim foto ke Gemini, minta baca teks koordinat pada overlay gambar, balas dalam desimal derajat.
/* Audit V100: ekstrakKoordinatFoto memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

// Ambil data dari sheet QC dan ubah jadi teks ringkas untuk dikirim ke Gemini
function ambilDataQCuntukAI(maksBaris) {
  var sheetQC = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  var data = sheetQC.getDataRange().getValues();
  if (data.length <= 1) return "Belum ada data.";

  var header = data[0];
  var rows = data.slice(1);
  if (maksBaris && rows.length > maksBaris) {
    rows = rows.slice(rows.length - maksBaris);
  }

  var teks = header.join(" | ") + "\n";
  rows.forEach(function(r) {
    var baris = r.map(function(cell) {
      if (cell instanceof Date) {
        return Utilities.formatDate(cell, "Asia/Jakarta", "dd/MM/yyyy HH:mm");
      }
      return cell;
    });
    teks += baris.join(" | ") + "\n";
  });
  return teks;
}

// Panggil Gemini API (teks), kirim prompt, kembalikan teks jawaban
/* Audit V100: tanyaGemini memakai satu implementasi di Code.gs. */

// Panggil DeepSeek API (teks, endpoint OpenAI-compatible), kirim prompt, kembalikan teks jawaban.
function tanyaDeepSeek(prompt) {
  var url = "https://api.deepseek.com/chat/completions";

  var payload = {
    "model": DEEPSEEK_MODEL,
    "messages": [
      { "role": "user", "content": prompt }
    ],
    "stream": false
  };

  var options = {
    "method": "post",
    "contentType": "application/json",
    "headers": { "Authorization": "Bearer " + deepseekKey },
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true
  };

  var response = UrlFetchApp.fetch(url, options);
  var json = JSON.parse(response.getContentText());

  if (json.error) {
    logError("tanyaDeepSeek", JSON.stringify(json.error), prompt.substring(0, 100));
    return "❌ Gagal memanggil AI: " + (json.error.message || JSON.stringify(json.error));
  }

  try {
    return json.choices[0].message.content;
  } catch (e) {
    logError("tanyaDeepSeek - parse", e.message, JSON.stringify(json).substring(0, 300));
    return "❌ AI tidak memberikan jawaban yang bisa diproses.";
  }
}

// Dispatcher AI TEKS: coba provider utama, fallback ke provider satunya kalau gagal.
// Dipakai oleh /tanya & /ringkasan (Telegram) DAN oleh panel Konsultasi AI (dashboard).
/* Audit V100: tanyaAI memakai satu implementasi di Code.gs. */

// Handler untuk /tanya
function jawabPertanyaanAI(chatId, pertanyaan, replyTo) {
  try {
    var data = ambilDataQCuntukAI(150);
    var prompt = "Kamu adalah asisten analisis data QC perkebunan. " +
      "Berikut data laporan temuan QC dalam format tabel (pipe-separated), kolom pertama adalah header:\n\n" +
      data +
      "\n\nJawab pertanyaan berikut berdasarkan data di atas secara singkat, jelas, dan dalam Bahasa Indonesia. " +
      "Kalau data tidak cukup untuk menjawab, katakan terus terang.\n\nPertanyaan: " + pertanyaan;

    var jawaban = tanyaAI(prompt);
    sendMessage(chatId, "💬 " + jawaban, replyTo);
  } catch (e) {
    logError("jawabPertanyaanAI", e.message, pertanyaan);
    sendMessage(chatId, "❌ Terjadi kesalahan saat memproses pertanyaan.", replyTo);
  }
}

// Handler untuk /ringkasan
function buatRingkasanAI(chatId, replyTo) {
  try {
    var data = ambilDataQCuntukAI(150);
    var prompt = "Kamu adalah asisten analisis data QC perkebunan. " +
      "Berikut data laporan temuan QC terbaru dalam format tabel (pipe-separated), kolom pertama adalah header:\n\n" +
      data +
      "\n\nBuat ringkasan singkat (maksimal 8 poin) dalam Bahasa Indonesia mencakup: " +
      "jumlah temuan, temuan yang paling sering muncul, blok/divisi dengan temuan terbanyak, " +
      "dan status open vs closed. Format pakai bullet point, jangan bertele-tele.";

    var ringkasan = tanyaAI(prompt);
    sendMessage(chatId, "📊 *Ringkasan Data QC*\n\n" + ringkasan, replyTo);
  } catch (e) {
    logError("buatRingkasanAI", e.message, "ringkasan");
    sendMessage(chatId, "❌ Terjadi kesalahan saat membuat ringkasan.", replyTo);
  }
}

// FUNGSI MENGIRIM PESAN KE TELEGRAM
function sendMessage(chatId, text, replyTo) {
  var url = "https://api.telegram.org/bot" + token + "/sendMessage";
  var payload = {
    "chat_id": chatId,
    "text": text,
    "parse_mode": "Markdown",
    "reply_to_message_id": replyTo
  };
  var options = {
    "method": "post",
    "contentType": "application/json",
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true
  };
  var response = UrlFetchApp.fetch(url, options);
  if (response.getResponseCode() !== 200) {
    logError("sendMessage", response.getContentText().substring(0, 500), text.substring(0, 200));

    delete payload.parse_mode;
    var fallbackOptions = {
      "method": "post",
      "contentType": "application/json",
      "payload": JSON.stringify(payload),
      "muteHttpExceptions": true
    };
    UrlFetchApp.fetch(url, fallbackOptions);
  }
}

// FUNGSI LOG ERROR
function logError(fungsi, pesanError, detail) {
  try {
    var ss = SpreadsheetApp.openById(sheetID);
    var sheetLog = ss.getSheetByName("Log Error");
    var timestamp = Utilities.formatDate(new Date(), "Asia/Jakarta", "dd/MM/yyyy HH:mm:ss");
    sheetLog.appendRow([timestamp, fungsi, pesanError, detail]);
  } catch (e) {}
}

// FUNGSI AKTIVASI WEBHOOK
function setWebhook() {
  var webhookUrl = urlApp;
  if (!webhookUrl || !/\/exec$/.test(webhookUrl)) {
    throw new Error("urlApp harus berupa URL Web App yang berakhiran /exec.");
  }
  var url = "https://api.telegram.org/bot" + token + "/setWebhook?url=" + encodeURIComponent(webhookUrl);
  var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  Logger.log(response.getContentText());
}

function cekWebhook() {
  var url = "https://api.telegram.org/bot" + token + "/getWebhookInfo";
  var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  Logger.log(response.getContentText());
}

// FUNGSI MEMANCING IZIN GOOGLE
function mintaIzinDrive() {
  DriveApp.getFiles();
  SpreadsheetApp.getActiveSpreadsheet();
}

// FUNGSI SET DAFTAR COMMAND BOT (jalankan sekali saja, tidak perlu diulang kecuali menu command diubah)
function setBotCommands() {
  var url = "https://api.telegram.org/bot" + token + "/setMyCommands";
  var payload = {
    "commands": [
      { "command": "start", "description": "Aktifkan dan lihat info bot" },
      { "command": "format", "description": "Lihat format laporan QC" },
      { "command": "cek", "description": "Cek 5 temuan terakhir per estate & divisi" },
      { "command": "tanya", "description": "Tanya AI soal data QC" },
      { "command": "ringkasan", "description": "Ringkasan AI dari data QC terbaru" },
      { "command": "aiprovider", "description": "Lihat/ganti provider AI teks (Gemini/DeepSeek)" }
    ]
  };
  var options = {
    "method": "post",
    "contentType": "application/json",
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true
  };
  var response = UrlFetchApp.fetch(url, options);
  Logger.log(response.getContentText());
}

// FUNGSI SETUP TRIGGER ALBUM (jalankan SEKALI SAJA untuk mengaktifkan pemrosesan album foto)
function setupTriggerAlbum() {
  var triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function(t) {
    if (t.getHandlerFunction() === "processMediaGroupBuffer") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger("processMediaGroupBuffer")
    .timeBased()
    .everyMinutes(1)
    .create();

  Logger.log("Trigger processMediaGroupBuffer berhasil dipasang, jalan tiap 1 menit.");
}

// ============================================================
// --- FUNGSI SETUP AWAL USER (jalankan SEKALI dari editor Apps Script) ---
// ============================================================
function setupAwalUsers() {
  getOrCreateUsersSheet();
  Logger.log("Sheet 'Users' siap. Login pertama: username 'admin', password 'ubah123'. SEGERA GANTI password ini setelah login.");
}

/*
 * QC MAP — EKSTENSI FITUR TITIK MANUAL, MOBILE, DAN TEMA
 *
 * Tempelkan SELURUH file ini DI BAGIAN PALING BAWAH file Code.gs Anda.
 * Jangan menimpa script lama. Definisi fungsi di bawah sengaja menggantikan
 * endpoint lama dengan versi yang kompatibel dengan struktur sheet QC saat ini.
 */

// Endpoint data baru: SEMUA temuan dikirim ke dashboard. Baris tanpa koordinat
// tetap tampil di legenda/tabel dan diberi hasKoordinat=false.
/* Audit V100: getDataJSON memakai satu implementasi di Code.gs. */

// Hanya Admin yang dapat menulis latitude/longitude. Nilai dibuat dari klik di
// peta yang sudah dikalibrasi, tetapi tetap divalidasi di server.
/* Audit V100: simpanTitikManualHandler memakai satu implementasi di Code.gs. */

// doPost versi lengkap: mempertahankan seluruh aksi sebelumnya, ditambah titikManual.
/* Audit V100: doPost memakai satu implementasi di Code.gs. */

// Injeksi UI tanpa perlu membongkar template dashboard lama.
DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
  .replace("</style>", `
  /* ===== Ekstensi mobile + tema ===== */
  body[data-theme="dark"] { --bg:#111827; --ink:#e5e7eb; --muted:#aab4c3; --line:#334155; --brand-green-pale:#163c28; --brand-red-pale:#451c22; }
  body[data-theme="dark"] .tabs, body[data-theme="dark"] .map-wrap, body[data-theme="dark"] .legend, body[data-theme="dark"] .table-wrap, body[data-theme="dark"] .panel, body[data-theme="dark"] .kpi-card, body[data-theme="dark"] .modal-box, body[data-theme="dark"] .calib-form-box, body[data-theme="dark"] .manual-form-box, body[data-theme="dark"] .ai-shell, body[data-theme="dark"] .login-card { background:#1f2937; color:var(--ink); }
  body[data-theme="dark"] select, body[data-theme="dark"] .toolbar button.ghost, body[data-theme="dark"] .field input, body[data-theme="dark"] .field select, body[data-theme="dark"] .ai-input-row input, body[data-theme="dark"] .manual-list button { background:#111827; color:var(--ink); border-color:#475569; }
  body[data-theme="dark"] table.detail-table th { background:#263447; border-color:#475569; }
  body[data-theme="dark"] table.detail-table td, body[data-theme="dark"] .user-row { border-color:#334155; }
  body[data-theme="dark"] .ai-msg.bot { background:#273549; }
  .theme-btn { font-size:16px !important; line-height:1; padding:4px 8px !important; }
  .legend-item { justify-content:space-between; gap:6px; }
  .legend-name { display:flex; align-items:center; gap:8px; min-width:0; }
  .legend-name span:last-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .manual-count { border:1px solid var(--brand-green); color:var(--brand-green-dark); background:transparent; border-radius:14px; padding:3px 7px; white-space:nowrap; font-size:11px; font-weight:700; }
  .manual-count:hover { background:var(--brand-green-pale); }
  .manual-hint { margin-top:10px; padding:9px; border-radius:7px; font-size:12px; background:#eff6ff; color:#1d4ed8; line-height:1.45; }
  .manual-mode-note { display:none; margin:0 0 10px; padding:9px 12px; border-radius:8px; background:#dbeafe; color:#1e40af; font-size:12.5px; font-weight:600; }
  .manual-form { position:fixed; inset:0; background:rgba(0,0,0,.6); display:none; align-items:center; justify-content:center; z-index:120; padding:16px; }
  .manual-form-box { background:#fff; border-radius:12px; padding:18px; max-width:440px; width:100%; max-height:82vh; overflow:auto; }
  .manual-form-box h4 { margin:0 0 6px; color:var(--brand-green-dark); }
  .manual-list { display:flex; flex-direction:column; gap:8px; margin-top:12px; }
  .manual-list button { width:100%; text-align:left; border:1px solid var(--line); border-radius:8px; background:#fff; padding:10px; font-size:12.5px; color:var(--ink); }
  .manual-list button:hover { border-color:var(--brand-green); background:var(--brand-green-pale); }
  @media (max-width:640px) {
    .header-bar { padding:10px 12px; flex-wrap:nowrap; }
    .header-bar h1 { font-size:14px; } .header-bar .sub { display:none; }
    .user-chip { gap:6px; padding:4px 7px; } #userNameChip { max-width:76px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .content { padding:12px 10px 28px; } .tabs { padding-left:8px; } .tab-btn { padding:9px 11px; font-size:12px; }
    .kpi-row { display:grid; grid-template-columns:1fr 1fr; gap:8px; } .kpi-card { min-width:0; padding:10px 12px; } .kpi-card .num { font-size:22px; }
    .toolbar { gap:7px; } .toolbar select { flex:1 1 calc(50% - 7px); min-width:0; } .toolbar .spacer { display:none; }
    .toolbar button { flex:1 1 calc(50% - 7px); padding:9px 6px; font-size:12px; } .map-wrap { min-width:0; width:100%; } .legend { width:100%; min-width:0; }
    .table-wrap { margin-top:12px; } table.detail-table { font-size:11.5px; } table.detail-table th, table.detail-table td { padding:8px; }
    .modal-overlay { padding:10px; } .modal-box { max-height:90vh; } .ai-shell { height:calc(100vh - 170px); min-height:430px; }
  }
  </style>`)
  .replace('<button onclick="logout()">Keluar</button>', '<button class="theme-btn" id="themeBtn" onclick="toggleTema()" title="Ganti tema">🌙</button><button onclick="logout()">Keluar</button>')
  .replace('<div class="calib-hint" id="calibHint"></div>', '<div class="calib-hint" id="calibHint"></div><div class="manual-mode-note" id="manualModeNote"></div>')
  .replace('<div id="legendList"></div>', '<div id="legendList"></div><div id="manualLegendHint"></div>')
  .replace('</body>', `
<div class="manual-form" id="manualForm"><div class="manual-form-box">
  <h4 id="manualFormTitle">Pilih temuan</h4><div id="manualFormHelp" style="font-size:12.5px;color:var(--muted)"></div>
  <div class="manual-list" id="manualList"></div>
  <div class="btn-row" style="margin-top:14px"><button class="btn-cancel" onclick="batalTitikManual()">Batal</button></div>
</div></div>
</body>`)
  .replace(/<\/script>\s*<div class="manual-form"/, "\n// ===== Ekstensi titik manual, tema, dan legenda =====\nvar temuanDipilihManual = null;\nfunction escapeHtml(v) { var e=document.createElement('div'); e.textContent=(v == null ? '' : String(v)); return e.innerHTML; }\nfunction setTema(tema) { document.body.setAttribute('data-theme', tema); localStorage.setItem('qcmap_theme', tema); var b=document.getElementById('themeBtn'); if(b) b.innerText=tema==='dark'?'☀️':'🌙'; }\nfunction toggleTema() { setTema(document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); }\nsetTema(localStorage.getItem('qcmap_theme') === 'dark' ? 'dark' : 'light');\n\n/* V100: implementasi renderLegenda lama dinonaktifkan. */\n\n/* V100: implementasi bukaDaftarTitikManual lama dinonaktifkan. */\nfunction mulaiPenempatanManual(d) { temuanDipilihManual=d; document.getElementById('manualForm').style.display='none'; var n=document.getElementById('manualModeNote'); n.textContent='📍 Menempatkan: '+d.temuan+' — Blok '+(d.blok||'-')+'. Sentuh/klik posisi pada peta, lalu konfirmasi.'; n.style.display='block'; document.getElementById('mapWrap').scrollIntoView({behavior:'smooth',block:'center'}); }\nfunction batalTitikManual() { temuanDipilihManual=null; document.getElementById('manualForm').style.display='none'; document.getElementById('manualModeNote').style.display='none'; }\nfunction koordinatDariKlik(ev) { var media=document.getElementById('mapImg'), rect=media.getBoundingClientRect(); var x=(ev.clientX-rect.left)*mediaAsli.lebar/rect.width, y=(ev.clientY-rect.top)*mediaAsli.tinggi/rect.height; return {lat:kalibrasi.ref1.lat+(y-kalibrasi.ref1.y)/kalibrasi.scaleY,long:kalibrasi.ref1.long+(x-kalibrasi.ref1.x)/kalibrasi.scaleX}; }\ndocument.getElementById('mapWrap').addEventListener('click', function(ev) {\n  if(!temuanDipilihManual || modeKalibrasi) return;\n  var media=document.getElementById('mapImg'); if(!media || !kalibrasi) return;\n  var r=media.getBoundingClientRect(); if(ev.clientX<r.left || ev.clientX>r.right || ev.clientY<r.top || ev.clientY>r.bottom) return;\n  var p=koordinatDariKlik(ev), d=temuanDipilihManual;\n  if(!confirm('Simpan titik '+d.temuan+' di Blok '+(d.blok||'-')+'?\\nLatitude: '+p.lat.toFixed(6)+'\\nLongitude: '+p.long.toFixed(6))) return;\n  fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'simpanTitikManual',token:sesiToken,id:d.id,lat:p.lat,long:p.long})}).then(function(r){return r.json();}).then(function(h){if(!h.ok) throw new Error(h.error||'Gagal menyimpan'); temuanDipilihManual=null; document.getElementById('manualModeNote').style.display='none'; muatData();}).catch(function(err){alert('❌ '+err.message);});\n});\n/* V100: implementasi gambarTitikSaja lama dinonaktifkan. */\n</script>\n<div class=\"manual-form\"");


/* V2 — tempel paling bawah Code.gs yang sudah berhasil disimpan. */

function kolomManualPeta_(sheet) {
  var header = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 15)).getValues()[0];
  var x = header.indexOf("ManualMapX") + 1, y = header.indexOf("ManualMapY") + 1;
  if (!x || !y) {
    x = Math.max(sheet.getLastColumn(), 13) + 1; y = x + 1;
    sheet.getRange(1, x, 1, 2).setValues([["ManualMapX", "ManualMapY"]]);
  }
  return { x: x, y: y };
}

/* Audit V100: getDataJSON memakai satu implementasi di Code.gs. */

function simpanTitikManualHandler(update) {
  if(!validasiAdmin(update.token))return jsonResponse({ok:false,error:'Hanya Admin yang bisa mengatur titik manual.'});
  return qcSimpanTitikPemilikV88_(update);
}

function kirimKeyboardUtama_(chatId, text) {
  var keyboard={keyboard:[[{text:"📝 Buat Laporan"},{text:"📍 Kirim Lokasi",request_location:true}],[{text:"📋 Format Laporan"},{text:"📊 Dashboard"}]],resize_keyboard:true,one_time_keyboard:false};
  UrlFetchApp.fetch("https://api.telegram.org/bot"+token+"/sendMessage",{method:"post",contentType:"application/json",payload:JSON.stringify({chat_id:chatId,text:text,reply_markup:keyboard}),muteHttpExceptions:true});
}

/* Audit V100: formatLaporanTelegram_ memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

/* Audit V100: doPost memakai satu implementasi di Code.gs. */

DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace(/<\/script>\s*<div class="manual-form"/, "\n// V2: titik manual memakai koordinat gambar relatif agar tidak bergeser karena proyeksi GPS.\nvar temuanDipilihPixel = null;\nfunction bukaDaftarTitikManual(jenis) { var records=dataTerfilter().filter(function(d){return d.temuan===jenis&&d.manualX===null;}); var list=document.getElementById('manualList'); list.innerHTML=''; document.getElementById('manualFormTitle').textContent='Tambah titik: '+jenis; document.getElementById('manualFormHelp').textContent='Pilih laporan, lalu klik posisi persis pada gambar peta.'; records.forEach(function(d){var b=document.createElement('button');b.innerHTML='<b>Blok '+escapeHtml(d.blok||'-')+'</b> · Div '+escapeHtml(d.divisi||'-')+'<br><span style=\"color:var(--muted)\">'+escapeHtml(d.tanggal||'-')+'</span>';b.onclick=function(){temuanDipilihManual=null;temuanDipilihPixel=d;document.getElementById('manualForm').style.display='none';var n=document.getElementById('manualModeNote');n.textContent='📍 Klik posisi '+d.temuan+' di Blok '+(d.blok||'-')+' pada gambar peta.';n.style.display='block';document.getElementById('mapWrap').scrollIntoView({behavior:'smooth',block:'center'});};list.appendChild(b);});document.getElementById('manualForm').style.display='flex'; }\n/* V100: implementasi renderLegenda lama dinonaktifkan. */\ndocument.getElementById('mapWrap').addEventListener('click',function(ev){if(!temuanDipilihPixel||modeKalibrasi)return;var media=document.getElementById('mapImg');if(!media)return;var r=media.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)return;var x=(ev.clientX-r.left)/r.width,y=(ev.clientY-r.top)/r.height,d=temuanDipilihPixel;if(!confirm('Simpan titik pada posisi yang dipilih?'))return;var p=kalibrasi?koordinatDariKlik(ev):{lat:null,long:null};fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'simpanTitikManual',token:sesiToken,id:d.id,manualX:x,manualY:y,lat:p.lat,long:p.long})}).then(function(r){return r.json();}).then(function(h){if(!h.ok)throw Error(h.error);temuanDipilihPixel=null;document.getElementById('manualModeNote').style.display='none';muatData();}).catch(function(e){alert('❌ '+e.message);});});\nfunction gambarTitikSaja(){var wrap=document.getElementById('mapWrap'),media=document.getElementById('mapImg');if(!media)return;wrap.querySelectorAll('.marker').forEach(function(m){m.remove();});var w=media.clientWidth,h=media.clientHeight;if(!w||!h)return;dataTerfilter().forEach(function(d){var left,top;if(d.manualX!==null&&d.manualY!==null){left=d.manualX*w;top=d.manualY*h;}else{if(!kalibrasi||!d.hasKoordinat)return;left=(kalibrasi.ref1.x+(d.long-kalibrasi.ref1.long)*kalibrasi.scaleX)*(w/mediaAsli.lebar);top=(kalibrasi.ref1.y+(d.lat-kalibrasi.ref1.lat)*kalibrasi.scaleY)*(h/mediaAsli.tinggi);}var dot=document.createElement('div');dot.className='marker';dot.style.left=left+'px';dot.style.top=top+'px';dot.style.background=ambilWarna(d.temuan);dot.onclick=function(e){e.stopPropagation();bukaModalFoto(d);};wrap.appendChild(dot);});}\n</script>\n<div class=\"manual-form\"");


/* V3 — perbaikan sel kosong dan panel Kelola Semua Titik. */
/* Audit V100: getDataJSON memakai satu implementasi di Code.gs. */

DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
 .replace('<div class="calib-hint" id="calibHint"></div>','<button class="ghost" onclick="bukaKelolaSemuaTitik()">📍 Kelola Semua Titik</button><div class="calib-hint" id="calibHint"></div>')
 .replace(/<\/script>\s*<div class="manual-form"/,`
// V3: sel kosong bukan posisi (0,0); tampilkan kembali semua opsi pengaturan titik.
function pilihTitikPresisiV3(d){temuanDipilihManual=null;temuanDipilihPixel=d;document.getElementById('manualForm').style.display='none';var n=document.getElementById('manualModeNote');n.textContent='📍 Klik posisi '+d.temuan+' di Blok '+(d.blok||'-')+' pada gambar peta.';n.style.display='block';document.getElementById('mapWrap').scrollIntoView({behavior:'smooth',block:'center'});}
function bukaKelolaSemuaTitik(){var records=dataTerfilter().filter(function(d){return d.manualX===null;});var list=document.getElementById('manualList');list.innerHTML='';document.getElementById('manualFormTitle').textContent='Kelola Semua Titik ('+records.length+')';document.getElementById('manualFormHelp').textContent='Pilih temuan lalu klik lokasi persis pada peta. Titik GPS otomatis juga dapat diperbaiki di sini.';if(!records.length){list.innerHTML='<div style="color:var(--muted);padding:10px">Semua temuan pada filter ini sudah memiliki titik presisi.</div>';}records.forEach(function(d){var b=document.createElement('button');b.innerHTML='<b>'+escapeHtml(d.temuan||'-')+'</b> · Blok '+escapeHtml(d.blok||'-')+' · Div '+escapeHtml(d.divisi||'-')+'<br><span style="color:var(--muted)">'+escapeHtml(d.tanggal||'-')+'</span>';b.onclick=function(){pilihTitikPresisiV3(d);};list.appendChild(b);});document.getElementById('manualForm').style.display='flex';}
function renderLegenda(){var data=dataTerfilter(),counts={},perlu={};data.forEach(function(d){if(!d.temuan)return;counts[d.temuan]=(counts[d.temuan]||0)+1;if(d.manualX===null)perlu[d.temuan]=(perlu[d.temuan]||0)+1;});var list=document.getElementById('legendList');list.innerHTML='';Object.keys(counts).sort().forEach(function(k){var item=document.createElement('div');item.className='legend-item';var label=document.createElement('div');label.className='legend-name';label.innerHTML='<span class="legend-dot" style="background:'+ambilWarna(k)+'"></span><span>'+escapeHtml(k)+' ('+counts[k]+')</span>';item.appendChild(label);if(perlu[k]&&sesiInfo.role==='Admin'){var b=document.createElement('button');b.className='manual-count';b.textContent='Atur titik ('+perlu[k]+')';b.onclick=function(){bukaDaftarTitikManual(k);};item.appendChild(b);}list.appendChild(item);});document.getElementById('manualLegendHint').innerHTML='<div class="manual-hint">Pilih <b>Atur titik</b> per jenis temuan, atau <b>Kelola Semua Titik</b> untuk daftar seluruh temuan pada filter aktif.</div>';}
</script>
<div class="manual-form"`);



// ============================================================
// --- QC BOT UPDATE V4.1 — BATAS DI Config_Peta ---
// ============================================================

/*
 * QC BOT / DASHBOARD — UPDATE V4
 * INI BUKAN SCRIPT MANDIRI. Pertahankan Code.gs lama (yang berisi var sheetID,
 * token, urlApp, dan fungsi bot), lalu buat file BARU bernama QC_Bot_Update_V4
 * di project Apps Script dan tempelkan seluruh isi file ini di sana.
 * Tidak perlu API AI lain.
 * Jalankan setupV4() sekali setelah menyimpan.
 */

var QC_V4_GEMINI_MODEL = "gemini-2.5-flash-lite";
var QC_V4_ESTATE = [
  ["Sumatera Utara", "BKH"], ["Sumatera Utara", "RAB"], ["Sumatera Utara", "SMU"],
  ["Sumatera Utara", "TIM"], ["Sumatera Utara", "THP"], ["Sumatera Utara", "TRE"],
  ["Sumatera Utara", "ATS"], ["Sumatera Utara", "CPA"], ["Sumatera Utara", "HPP"],
  ["Riau", "BPJ"], ["Bangka", "BML"], ["Sumatera Selatan", "PNG"],
  ["Bengkulu", "MPM"], ["Bengkulu", "ASB"], ["Bengkulu", "APN"],
  ["Bengkulu", "AAI"], ["Bengkulu", "ASM"], ["Kalimantan Tengah", "TIE"],
  ["Kalimantan Tengah", "BBE 1"], ["Kalimantan Tengah", "BBE 2"],
  ["Kalimantan Tengah", "PLASMA SGM"], ["Kalimantan Tengah", "KAP 1"],
  ["Kalimantan Tengah", "KAP 2"], ["Kalimantan Tengah", "KAP PLASMA"],
  ["Kalimantan Tengah", "JJU"]
];

/* ---------- Setup, katalog estate, dan batas koordinat ---------- */
function getOrCreateEstateGeoSheet_() {
  var ss = SpreadsheetApp.openById(sheetID);
  var sh = ss.getSheetByName("GeoFence_Estate");
  if (!sh) {
    sh = ss.insertSheet("GeoFence_Estate");
    sh.appendRow(["Provinsi", "Estate", "MinLat", "MaxLat", "MinLong", "MaxLong", "Catatan"]);
    QC_V4_ESTATE.forEach(function(e) { sh.appendRow([e[0], e[1], "", "", "", "", "Isi batas resmi estate sebelum validasi otomatis diaktifkan"]); });
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, 7);
  }
  return sh;
}

function normalisasiEstate_(value) {
  return String(value || "").toUpperCase().replace(/\s+/g, " ").trim();
}

/* Audit V100: geoFenceEstate_ memakai satu implementasi di Code.gs. */

function validasiKoordinatEstate_(estate, lat, lng) {
  if (lat === null || lng === null || lat === "" || lng === "" || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { status: "TIDAK_VALID", pesan: "Format latitude/longitude tidak valid." };
  }
  var fence = geoFenceEstate_(estate);
  if (!fence || !fence.lengkap) {
    return { status: "BELUM_DIKONFIGURASI", pesan: "Rentang resmi estate belum diisi admin.", fence: fence };
  }
  var inside = lat >= fence.minLat && lat <= fence.maxLat && lng >= fence.minLong && lng <= fence.maxLong;
  return { status: inside ? "VALID" : "DI_LUAR_ESTATE", pesan: inside ? "Koordinat berada dalam rentang estate." : "Koordinat berada di luar rentang estate.", fence: fence };
}

/* Audit V100: getEstateGeoJSON_ memakai satu implementasi di Code.gs. */

/* Audit V100: simpanRentangEstateHandler_ memakai satu implementasi di Code.gs. */

/* ---------- Koordinat: caption > GPS Telegram > AI foto ---------- */
function angkaKoordinat_(value) {
  var n = Number(String(value || "").replace(",", ".").trim());
  return isFinite(n) ? n : null;
}

/* Audit V100: koordinatDariCaption_ memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

function lokasiTelegramTerbaru_(chatId,userId) {
  // Never reuse the location of another member of the same Telegram group.
  if(!userId)return null;
  var raw=CacheService.getScriptCache().get('lokasi_'+chatId+'_'+userId);
  if(!raw)return null;
  try{var p=JSON.parse(raw);if(p.lat===null||p.long===null||p.lat===''||p.long===''||!isFinite(Number(p.lat))||!isFinite(Number(p.long))||Math.abs(p.lat)>90||Math.abs(p.long)>180)return null;
    return {lat:Number(p.lat),long:Number(p.long),sumber:'GPS Telegram',akurasi:p.accuracy!=null&&isFinite(Number(p.accuracy))?Number(p.accuracy):null,confidence:1};
  }catch(e){return null;}
}

/* Audit V100: ekstrakKoordinatFoto memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

/* Audit V100: pilihKoordinat_ memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

/* ---------- Simpan laporan dengan audit koordinat ---------- */
function indeksKolomQC_(sheet) {
  var header = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 16)).getValues()[0];
  var wajib = ["No", "Tanggal", "Estate", "Divisi", "Blok", "FA-SA", "Temuan", "UOM", "Status", "Foto", "Lat", "Long", "Pengirim", "SumberKoordinat", "AkurasiMeter", "StatusKoordinat"];
  wajib.forEach(function(nama) { if (header.indexOf(nama) === -1) { header.push(nama); sheet.getRange(1, header.length).setValue(nama); } });
  var map = {}; header.forEach(function(n, i) { map[String(n)] = i + 1; });
  return { map: map, lebar: header.length };
}

/* Audit V100: simpanLaporanV4_ memakai satu implementasi di Code.gs. */

/* Audit V100: prosesData memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */

/* ---------- AI teks: Gemini utama, DeepSeek hanya jika Anda memilihnya ---------- */
function tanyaGemini(prompt) {
  if (!geminiKey) return "❌ GEMINI_API_KEY belum diisi di Script Properties.";
  try {
    var url = "https://generativelanguage.googleapis.com/v1beta/models/" + QC_V4_GEMINI_MODEL + ":generateContent?key=" + encodeURIComponent(geminiKey);
    var res = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 1000 } }), muteHttpExceptions: true });
    var json = JSON.parse(res.getContentText());
    if (json.error) { logError("tanyaGemini V4", JSON.stringify(json.error), prompt.substring(0, 100)); return "❌ Gemini: " + json.error.message; }
    return json.candidates[0].content.parts[0].text;
  } catch (e) { logError("tanyaGemini V4", e.message, ""); return "❌ Gemini: " + e.message; }
}

function tanyaAI(prompt) {
  var provider = String(props.getProperty("AI_PROVIDER_TEKS") || "gemini").toLowerCase();
  if (provider === "deepseek" && deepseekKey) {
    var d = tanyaDeepSeek(prompt);
    if (d.indexOf("❌") !== 0) return d;
    var g = tanyaGemini(prompt);
    return g.indexOf("❌") === 0 ? d + "\nCadangan Gemini juga gagal: " + g.substring(2) : "_(Gemini dipakai sebagai cadangan)_\n\n" + g;
  }
  return tanyaGemini(prompt);
}

function gunakanGeminiSaja() { props.setProperty("AI_PROVIDER_TEKS", "gemini"); props.setProperty("GEMINI_MODEL", QC_V4_GEMINI_MODEL); Logger.log("Gemini menjadi provider teks utama: " + QC_V4_GEMINI_MODEL); }

/* ---------- Route, location button, dan dashboard ---------- */
function doPost(e) {
  try {
    var update=JSON.parse(e && e.postData && e.postData.contents || '{}');
    var routes={reportVisitError:reportVisitErrorHandler,reportVisitActionPlanList:reportVisitActionPlanListHandler,reportVisitActionPlanUpload:reportVisitActionPlanUploadHandler,reportVisitSaveDraft:reportVisitSaveDraftHandler,reportVisitUploadStart:reportVisitUploadStartHandler,reportVisitUploadChunk:reportVisitUploadChunkHandler,reportVisitAccess:reportVisitAccessHandler,reportVisitDraft:reportVisitDraftHandler,reportVisitSuperAdmin:reportVisitSuperAdminHandler,login:loginHandler,logout:logoutHandler,tambahUser:tambahUserHandler,hapusUser:hapusUserHandler,gantiPasswordSendiri:gantiPasswordSendiriHandler,resetPasswordUser:resetPasswordUserHandler,tanyaAgronomi:tanyaAgronomiHandler,simpanKalibrasi:simpanKalibrasiHandler,simpanLogo:simpanLogoHandler,simpanTitikManual:simpanTitikManualHandler,simpanRentangEstate:simpanRentangEstateHandler_,simpanTitikPemilikV88:qcSimpanTitikPemilikV88_,reocrFotoV91:qcReOcrFotoV91_,widgetLogin:qcWidgetLoginHandler_,widgetLogout:qcWidgetLogoutHandler_};
    if(update.aksi) return Object.prototype.hasOwnProperty.call(routes,update.aksi)?routes[update.aksi](update):jsonResponse({ok:false,error:'Aksi tidak dikenal.'});
    var m=update.message;if(!m||!m.chat)return HtmlService.createHtmlOutput('OK');
    var chatId=m.chat.id,userId=m.from&&m.from.id,text=normalisasiTeksQC_(m.caption||m.text||'').trim();
    if(m.location){
      if(userId) CacheService.getScriptCache().put('lokasi_'+chatId+'_'+userId,JSON.stringify({lat:m.location.latitude,long:m.location.longitude,accuracy:m.location.horizontal_accuracy}),7200);
      sendMessage(chatId,'✅ Lokasi Anda diterima untuk 2 jam sebagai cadangan. Kirim foto/file dengan caption #QC.',m.message_id);
    } else if(text==='📝 Buat Laporan'||text==='📋 Format Laporan')sendMessage(chatId,formatLaporanTelegram_(),m.message_id);
    else if(text==='📊 Dashboard')sendMessage(chatId,'📊 Dashboard: '+getUrlApp(),m.message_id);
    else if(/^\/start(?:@\w+)?(?:\s|$)/i.test(text))kirimKeyboardUtama_(chatId,'Selamat datang. Kirim foto asli sebagai File/Dokumen dengan caption #QC. GPS EXIF dibaca lebih dahulu, lalu OCR stamp. Lokasi Telegram opsional.');
    else if(text.indexOf('/')===0)handleCommand(m,text,chatId);
    else if(m.media_group_id)tambahKeBufferAlbum(m);
    else if(/#QC\b/i.test(text))prosesData(m,text,chatId);
    return HtmlService.createHtmlOutput('OK');
  }catch(err){logError('doPost',err.message,'');return jsonResponse({ok:false,error:'Permintaan gagal diproses. Periksa Log Error.'});}
}

function doGet(e) {
  try {
    var p=e&&e.parameter||{},a=p.action||'';
    if(a==='data')return getDataJSON(p.token);
    if(a==='config')return getConfigJSON(p.estate,p.token);
    if(a==='foto')return getFotoJSON(p.id,p.token);
    if(a==='users')return getUsersJSON(p.token);
    if(a==='pengaturan')return getPengaturanJSON();
    if(a==='estates')return getEstateGeoJSON_(p.token);
    if(a==='widget')return qcWidgetFeedJSON_(p.token);
    if(a==='sessionV88')return qcSessionV88_(p.token);
    return getDashboardHtmlPwaV157();
  }catch(err){return jsonResponse({ok:false,error:err.message});}
}

/* Audit V100: setupV4 memakai satu implementasi di Code.gs. */

/* Tambahan UI cair: hanya dipasang bila dashboard lama memakai template string di Code.gs.
 * Jika dashboard Anda ada di file HTML terpisah, backend V4 tetap bekerja dan UI lama tidak rusak. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace("</style>", `
  .geo-liquid{margin:14px 0;padding:14px 16px;border:1px solid rgba(255,255,255,.68);border-radius:18px;background:linear-gradient(130deg,rgba(255,255,255,.86),rgba(219,247,232,.62));box-shadow:0 12px 28px rgba(18,82,42,.10);backdrop-filter:blur(12px)}
  .geo-liquid-head{display:flex;gap:10px;align-items:center;justify-content:space-between}.geo-liquid h3{margin:0;font-size:14px}.geo-pill{border:0;border-radius:999px;padding:6px 10px;font-size:11px;font-weight:700}.geo-ok{background:#d9f7e4;color:#166534}.geo-warn{background:#fff3cd;color:#92400e}.geo-edit{background:#176b3a;color:#fff;cursor:pointer}
  .geo-list{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}.geo-estate{font-size:11px;padding:6px 9px;border-radius:12px;background:rgba(255,255,255,.75);border:1px solid var(--line)}
  @media(max-width:600px){.geo-liquid{border-radius:14px;padding:12px}.geo-liquid-head{align-items:flex-start;flex-direction:column}}
</style>`).replace("</body>", `<script>
(function(){function esc(s){return String(s||'').replace(/[&<>\"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]})}function drawGeo(){if(!window.sesiToken)return;fetch(URL_APP+'?action=estates&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(x){if(!x.ok)return;var el=document.getElementById('geoLiquid');if(!el){el=document.createElement('section');el.id='geoLiquid';el.className='geo-liquid';var before=document.querySelector('.filters')||document.querySelector('#filterEstate')?.parentElement;before&&before.parentNode.insertBefore(el,before.nextSibling)}var ready=x.estates.filter(function(a){return a.lengkap}).length;el.innerHTML='<div class="geo-liquid-head"><div><h3>🛡️ Validasi Koordinat Estate</h3><small>'+ready+'/'+x.estates.length+' rentang aktif. GPS EXIF file asli diprioritaskan, lalu OCR stamp foto.</small></div>'+(x.admin?'<button class="geo-pill geo-edit" id="geoEdit">Atur rentang</button>':'')+'</div><div class="geo-list">'+x.estates.map(function(a){return '<span class="geo-estate '+(a.lengkap?'geo-ok':'geo-warn')+'">'+esc(a.estate)+' · '+(a.lengkap?'aktif':'isi batas')+'</span>'}).join('')+'</div>';var b=document.getElementById('geoEdit');if(b)b.onclick=function(){var estate=prompt('Estate (contoh: BKH):');if(!estate)return;var minLat=prompt('Min Latitude:');var maxLat=prompt('Max Latitude:');var minLong=prompt('Min Longitude:');var maxLong=prompt('Max Longitude:');if([minLat,maxLat,minLong,maxLong].some(function(v){return v===null||v===''}))return;fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'simpanRentangEstate',token:sesiToken,estate:estate,minLat:minLat,maxLat:maxLat,minLong:minLong,maxLong:maxLong})}).then(function(r){return r.json()}).then(function(h){if(!h.ok)throw Error(h.error);drawGeo()}).catch(function(e){alert('❌ '+e.message)})}}).catch(function(){});}window.addEventListener('load',function(){setTimeout(drawGeo,700)});})();
</script></body>`);
}

/* Album juga memakai jalur validasi V4; hanya satu foto yang di-OCR bila GPS/caption tidak ada. */
/* Audit V100: finalisasiAlbum memakai satu implementasi di ZZZ_V86_Hotfix.gs. */

/* Dashboard menerima seluruh laporan, termasuk titik yang perlu ditinjau. */
/* Audit V100: getDataJSON memakai satu implementasi di Code.gs. */

// ============================================================
// V4.1 — RENTANG ESTATE DISIMPAN DI Config_Peta, BUKAN SHEET BARU.
// Ref1/Ref2 tetap khusus kalibrasi gambar. Empat kunci Batas* adalah geofence.
// ============================================================
function sinkronKatalogEstateKeConfigPeta_() {
  getOrCreateConfigSheet();
  QC_V4_ESTATE.forEach(function(e) {
    var provinsi = e[0], estate = e[1];
    // Menambah kolom estate/empat baris batas bila belum ada, tanpa menimpa peta lama.
    tulisNilaiKonfigPetaEstate("Provinsi", estate, provinsi);
    ["BatasMinLat", "BatasMaxLat", "BatasMinLong", "BatasMaxLong", "BatasCatatan"].forEach(function(k) {
      var c = ambilKonfigPetaUntukEstate(estate);
      if (typeof c[k] === "undefined") tulisNilaiKonfigPetaEstate(k, estate, "");
    });
  });
}

function geoFenceEstate_(estate) {
  var c = ambilKonfigPetaUntukEstate(estate);
  if (!c || !Object.keys(c).length) return null;
  var minLat = Number(c.BatasMinLat), maxLat = Number(c.BatasMaxLat);
  var minLong = Number(c.BatasMinLong), maxLong = Number(c.BatasMaxLong);
  var adaNilai = c.BatasMinLat !== "" && c.BatasMaxLat !== "" && c.BatasMinLong !== "" && c.BatasMaxLong !== "" &&
    c.BatasMinLat !== null && c.BatasMaxLat !== null && c.BatasMinLong !== null && c.BatasMaxLong !== null;
  return { provinsi: c.Provinsi || "", estate: estate, minLat: minLat, maxLat: maxLat, minLong: minLong, maxLong: maxLong,
    lengkap: adaNilai && isFinite(minLat) && isFinite(maxLat) && isFinite(minLong) && isFinite(maxLong) && minLat < maxLat && minLong < maxLong,
    catatan: c.BatasCatatan || "" };
}

function getEstateGeoJSON_(tokenSesi) {
  var sesi = validasiToken(tokenSesi);
  if (!sesi) return jsonResponse({ ok: false, error: "Sesi tidak valid atau kadaluarsa." });
  var allowed = sesi.estates || ["ALL"];
  var estates = QC_V4_ESTATE.map(function(e) {
    var f = geoFenceEstate_(e[1]) || { provinsi: e[0], estate: e[1], lengkap: false, catatan: "" };
    return { provinsi: f.provinsi || e[0], estate: e[1], minLat: f.minLat, maxLat: f.maxLat, minLong: f.minLong, maxLong: f.maxLong, lengkap: !!f.lengkap, catatan: f.catatan || "" };
  }).filter(function(r) { return allowed.indexOf("ALL") !== -1 || allowed.indexOf(normalisasiEstate_(r.estate)) !== -1; });
  return jsonResponse({ ok: true, estates: estates, admin: sesi.role === "Admin" });
}

function simpanRentangEstateHandler_(update) {
  var sesi = validasiAdmin(update.token);
  if (!sesi) return jsonResponse({ ok: false, error: "Hanya Admin yang dapat mengubah rentang estate." });
  var estate = normalisasiEstate_(update.estate);
  var minLat = Number(update.minLat), maxLat = Number(update.maxLat), minLong = Number(update.minLong), maxLong = Number(update.maxLong);
  if (!estate || !isFinite(minLat) || !isFinite(maxLat) || !isFinite(minLong) || !isFinite(maxLong) || minLat >= maxLat || minLong >= maxLong || Math.abs(minLat) > 90 || Math.abs(maxLat) > 90 || Math.abs(minLong) > 180 || Math.abs(maxLong) > 180) return jsonResponse({ ok: false, error: "Rentang tidak valid. Min harus lebih kecil dari Max; lat ±90, long ±180." });
  var terdaftar = QC_V4_ESTATE.some(function(e) { return normalisasiEstate_(e[1]) === estate; });
  if (!terdaftar) return jsonResponse({ ok: false, error: "Estate tidak ada dalam katalog V4." });
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    tulisNilaiKonfigPetaEstate("BatasMinLat", estate, minLat); tulisNilaiKonfigPetaEstate("BatasMaxLat", estate, maxLat);
    tulisNilaiKonfigPetaEstate("BatasMinLong", estate, minLong); tulisNilaiKonfigPetaEstate("BatasMaxLong", estate, maxLong);
    tulisNilaiKonfigPetaEstate("BatasCatatan", estate, String(update.catatan || ""));
    return jsonResponse({ ok: true });
  } catch (e) { logError("simpanRentangConfigPeta", e.message, estate); return jsonResponse({ ok: false, error: e.message });
  } finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function setupV4() {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); sinkronKatalogEstateKeConfigPeta_(); gunakanGeminiSaja(); setupAwalUsers(); Logger.log("V4 siap. Isi BatasMin/Max Lat/Long di sheet Config_Peta, lalu deploy ulang Web App.");
  } finally { try { lock.releaseLock(); } catch (ignore) {} }
}




// ============================================================
// HOTFIX V4.2 — foto Drive, pembacaan dashboard, dan OCR koordinat
// 21 September 2026
// ============================================================
// Model lama tidak tersedia untuk API key baru; gunakan model yang direkomendasikan API.
QC_V4_GEMINI_MODEL = "gemini-3.5-flash-lite";

function qcNilaiKolom_(row, header, namaKolom) {
  for (var i = 0; i < namaKolom.length; i++) {
    var index = header.indexOf(namaKolom[i]);
    if (index >= 0 && row[index] !== "" && row[index] !== null && typeof row[index] !== "undefined") return row[index];
  }
  return "";
}

// Unduh foto Telegram hanya bila kedua request benar-benar berhasil.
/* Audit V100: ambilFotoBlob memakai satu implementasi di Code.gs. */

// Dashboard membaca header dinamis: mendukung data lama (Photo URL/Latitude)
// maupun data V4 (Foto/Lat/Long), sehingga foto TIE yang sudah tersimpan tampil lagi.
function getDataJSON(tokenSesi) {
  var sesi = validasiToken(tokenSesi);
  if (!sesi) return jsonResponse({ ok: false, error: "Sesi tidak valid atau kadaluarsa. Silakan login ulang." });
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  if (!sheet || sheet.getLastRow() <= 1) return jsonResponse([]);

  var all = sheet.getDataRange().getValues();
  var header = all[0];
  var ixManualX = header.indexOf("ManualMapX");
  var ixManualY = header.indexOf("ManualMapY");
  var ixSumber = header.indexOf("SumberKoordinat");
  var ixAkurasi = header.indexOf("AkurasiMeter");
  var ixStatusKoor = header.indexOf("StatusKoordinat");

  var hasil = all.slice(1).map(function(r, n) {
    var rawLat = qcNilaiKolom_(r, header, ["Lat", "Latitude"]);
    var rawLong = qcNilaiKolom_(r, header, ["Long", "Longitude"]);
    var lat = Number(rawLat), lng = Number(rawLong);
    var gps = rawLat !== "" && rawLong !== "" && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    var x = ixManualX >= 0 ? Number(r[ixManualX]) : NaN;
    var y = ixManualY >= 0 ? Number(r[ixManualY]) : NaN;
    var manual = ixManualX >= 0 && ixManualY >= 0 && r[ixManualX] !== "" && r[ixManualY] !== "" && isFinite(x) && isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1;
    return {
      id: n + 2,
      no: qcNilaiKolom_(r, header, ["No", "NO"]),
      tanggal: qcNilaiKolom_(r, header, ["Tanggal", "Timestamp"]),
      estate: qcNilaiKolom_(r, header, ["Estate"]), divisi: qcNilaiKolom_(r, header, ["Divisi"]),
      blok: qcNilaiKolom_(r, header, ["Blok"]), fasa: qcNilaiKolom_(r, header, ["FA-SA"]),
      temuan: qcNilaiKolom_(r, header, ["Temuan"]), uom: qcNilaiKolom_(r, header, ["UOM"]),
      status: qcNilaiKolom_(r, header, ["Status"]), foto: qcNilaiKolom_(r, header, ["Foto", "Photo URL"]),
      lat: gps ? lat : null, long: gps ? lng : null, hasKoordinat: gps,
      manualX: manual ? x : null, manualY: manual ? y : null,
      pengirim: qcNilaiKolom_(r, header, ["Pengirim", "ID Pengirim"]) || "-",
      sumberKoordinat: ixSumber >= 0 ? r[ixSumber] : "", akurasiMeter: ixAkurasi >= 0 ? r[ixAkurasi] : "",
      statusKoordinat: ixStatusKoor >= 0 ? r[ixStatusKoor] : ""
    };
  });
  if (sesi.estates.indexOf("ALL") === -1) hasil = hasil.filter(function(r) { return sesi.estates.indexOf(normalisasiEstate_(r.estate)) !== -1; });
  return jsonResponse(hasil);
}

// Jalankan manual dari editor bila ingin OCR ulang satu laporan lama setelah deploy.
// Tidak mengubah baris bila foto tidak memuat overlay GPS yang terbaca jelas.
function ulangKoordinatTIEKebakaran() {
  var sh = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  var all = sh.getDataRange().getValues(), h = all[0];
  var fotoIx = h.indexOf("Foto"), latIx = h.indexOf("Lat"), longIx = h.indexOf("Long"), sumberIx = h.indexOf("SumberKoordinat"), statusIx = h.indexOf("StatusKoordinat");
  for (var r = all.length - 1; r >= 1; r--) {
    if (normalisasiEstate_(all[r][h.indexOf("Estate")]) !== "TIE" || String(all[r][h.indexOf("Temuan")]).toLowerCase() !== "kebakaran") continue;
    var url = all[r][fotoIx];
        var id = ekstrakFileIdDrive(String(url || "").split(String.fromCharCode(10))[0]);
    if (!id) throw new Error("URL foto kebakaran TIE tidak ditemukan.");
    var ocr = ekstrakKoordinatFoto(DriveApp.getFileById(id).getBlob());
    if (ocr.lat === null || ocr.long === null) throw new Error("Overlay GPS tidak terbaca jelas oleh AI. Gunakan GPS Telegram atau titik manual di dashboard.");
    sh.getRange(r + 1, latIx + 1, 1, 2).setValues([[ocr.lat, ocr.long]]);
    if (sumberIx >= 0) sh.getRange(r + 1, sumberIx + 1).setValue("OCR Gemini");
    if (statusIx >= 0) sh.getRange(r + 1, statusIx + 1).setValue(validasiKoordinatEstate_("TIE", ocr.lat, ocr.long).status);
    return { row: r + 1, lat: ocr.lat, long: ocr.long };
  }
  throw new Error("Temuan kebakaran TIE tidak ditemukan.");
}


// Hotfix V4.3: Telegram kadang mengirim JPEG dengan MIME application/octet-stream.
/* Audit V100: ambilFotoBlob memakai satu implementasi di Code.gs. */


// Hotfix V4.4: normalisasi MIME foto Telegram agar OCR menerima gambar JPEG/PNG asli.
function qcMimeGambarDariEkstensi_(path) {
  var ext = String(path || "").split(".").pop().toLowerCase();
  var mime = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", bmp: "image/bmp" };
  return mime[ext] || "";
}

function ambilFotoBlob(fileId) {
  if (!fileId) { logError("ambilFotoBlob", "file_id kosong", ""); return null; }
  try {
    var infoResp = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getFile?file_id=" + encodeURIComponent(fileId), { muteHttpExceptions: true });
    var infoText = infoResp.getContentText();
    var info = JSON.parse(infoText || "{}");
    if (infoResp.getResponseCode() !== 200 || !info.ok || !info.result || !info.result.file_path) {
      logError("ambilFotoBlob", "getFile gagal: " + infoText.substring(0, 500), fileId);
      return null;
    }
    var path = info.result.file_path || "";
    var fileResp = UrlFetchApp.fetch("https://api.telegram.org/file/bot" + token + "/" + path, { muteHttpExceptions: true });
    if (fileResp.getResponseCode() !== 200) {
      logError("ambilFotoBlob", "download gagal HTTP " + fileResp.getResponseCode(), path);
      return null;
    }
    var blob = fileResp.getBlob();
    var extMime = qcMimeGambarDariEkstensi_(path);
    var mime = blob.getContentType() || "";
    if(mime === "application/octet-stream" && /\.(mp4|mov|webm|m4v)$/i.test(path)){mime=/\.webm$/i.test(path)?"video/webm":/\.mov$/i.test(path)?"video/quicktime":"video/mp4";blob.setContentType(mime);}
    if (mime === "application/octet-stream" && extMime) {
      blob.setContentType(extMime);
      mime = extMime;
    }
    if (mime.indexOf("image/") !== 0 && mime.indexOf("video/") !== 0 && mime !== "application/pdf") {
      logError("ambilFotoBlob", "file Telegram bukan gambar: " + mime, path);
      return null;
    }
    return { blob: blob, ext: (path.split(".").pop() || "jpg").toLowerCase() };
  } catch (e) {
    logError("ambilFotoBlob", e.message, fileId);
    return null;
  }
}

// Hanya menata tampilan QC. Header, urutan kolom, dan nilai tidak diubah.
function rapikanTampilanQC() {
  var sh = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  if (!sh) throw new Error("Sheet QC tidak ditemukan.");
  var rows = Math.max(2, sh.getLastRow()), cols = sh.getLastColumn();
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  var header = sh.getRange(1, 1, 1, cols);
  header.setBackground("#0F766E").setFontColor("#FFFFFF").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle").setWrap(true);
  sh.setRowHeight(1, 34);
  sh.getRange(2, 1, rows - 1, cols).setVerticalAlignment("middle").setFontSize(10);
  sh.getRange(2, 7, rows - 1, 1).setWrap(true);
  if (cols >= 19) sh.getRange(2, 19, rows - 1, 1).setWrap(true);
  var widths = [48,150,82,58,72,100,210,88,78,220,100,100,165,100,100,14,48,150,220,100,100,165,125,105,125];
  for (var c = 0; c < Math.min(cols, widths.length); c++) sh.setColumnWidth(c + 1, widths[c]);
  sh.getRange(2, 1, rows - 1, cols).setBorder(true, false, true, false, false, false, "#D1D5DB", SpreadsheetApp.BorderStyle.SOLID);
  SpreadsheetApp.flush();
}


// Memproses ulang dua foto laporan terakhir dengan OCR Gemini atas persetujuan pengguna.
function ulangOCRDuaFotoTerakhir() {
  var sh = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  if (!sh) throw new Error("Sheet QC tidak ditemukan.");
  var all = sh.getDataRange().getValues(), header = all[0];
  function ix(n) { var i = header.indexOf(n); if (i < 0) throw new Error("Kolom " + n + " tidak ditemukan."); return i; }
  var fotoIx = ix("Foto"), latIx = ix("Lat"), longIx = ix("Long"), estateIx = ix("Estate");
  var sumberIx = ix("SumberKoordinat"), akurasiIx = ix("AkurasiMeter"), statusIx = ix("StatusKoordinat");
  var target = [];
  for (var r = all.length - 1; r >= 1 && target.length < 2; r--) {
    var url = String(all[r][fotoIx] || "").trim();
    if (url && url !== "-") target.push({ row: r + 1, url: url, estate: String(all[r][estateIx] || "") });
  }
  if (target.length < 2) throw new Error("Dua laporan berfoto terakhir tidak ditemukan.");
  var hasil = [];
  target.forEach(function(item) {
    try {
      var id = ekstrakFileIdDrive(item.url.split(String.fromCharCode(10))[0]);
      if (!id) throw new Error("ID Drive tidak terbaca.");
      var file = DriveApp.getFileById(id), blob = file.getBlob();
      var mime = qcMimeGambarDariEkstensi_(file.getName());
      if (mime) blob.setContentType(mime);
      var ocr = ekstrakKoordinatFoto(blob);
      if (ocr.lat === null || ocr.long === null) {
        logError("OCR ulang foto", ocr.error || "Overlay GPS tidak terbaca jelas", item.url);
        hasil.push({ row: item.row, status: "tidak terbaca" });
        return;
      }
      var valid = validasiKoordinatEstate_(item.estate, ocr.lat, ocr.long);
      sh.getRange(item.row, latIx + 1).setValue(Number(ocr.lat));
      sh.getRange(item.row, longIx + 1).setValue(Number(ocr.long));
      sh.getRange(item.row, sumberIx + 1).setValue("OCR Gemini");
      sh.getRange(item.row, akurasiIx + 1).setValue(ocr.confidence || "");
      sh.getRange(item.row, statusIx + 1).setValue(valid.status);
      hasil.push({ row: item.row, status: valid.status, lat: ocr.lat, long: ocr.long });
    } catch (e) {
      logError("OCR ulang foto", e.message, item.url);
      hasil.push({ row: item.row, status: "gagal", error: e.message });
    }
  });
  SpreadsheetApp.flush();
  Logger.log(JSON.stringify(hasil));
  return hasil;
}


// V4.5 — rapikan skema QC tanpa menghapus data/otomasi.
function rapikanSkemaQCV45() {
  var sh = SpreadsheetApp.getActive().getSheetByName('QC');
  var mulai = 2, jumlah = Math.max(0, sh.getLastRow() - 1);
  if (!jumlah) return { rows: 0, filled: 0 };
  var utama = sh.getRange(mulai, 1, jumlah, 2).getValues();       // NO, Timestamp
  var modern = sh.getRange(mulai, 17, jumlah, 8).getValues();     // No ... AkurasiMeter
  var filled = 0;
  for (var i = 0; i < jumlah; i++) {
    if ((utama[i][0] === '' || utama[i][0] == null) && modern[i][0] !== '') { utama[i][0] = modern[i][0]; filled++; }
    if ((utama[i][1] === '' || utama[i][1] == null) && modern[i][1] !== '') { utama[i][1] = modern[i][1]; filled++; }
  }
  sh.getRange(mulai, 1, jumlah, 2).setValues(utama);
  var sumberAkurasi = sh.getRange(mulai, 23, jumlah, 2).getValues(); // SumberKoordinat, AkurasiMeter
  for (var j = 0; j < jumlah; j++) {
    var nilai = Number(sumberAkurasi[j][1]);
    if (sumberAkurasi[j][0] === 'OCR Gemini' && nilai > 0 && nilai <= 1) sumberAkurasi[j][1] = '';
  }
  sh.getRange(mulai, 23, jumlah, 2).setValues(sumberAkurasi);
  return { rows: jumlah, filled: filled };
}

function simpanLaporanV4_(message,text,chatId,fotoInfo,photoUrl) {
  return simpanLaporanV81_(message,text,chatId,fotoInfo,photoUrl);
}

// CSS tambahan: peta lebih lega di ponsel tanpa memotong gambar atau menggeser titik.
DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace(/<\/body>/i, '<style id="qc-mobile-v45">@media (max-width:640px){html{scroll-behavior:smooth}.content{padding-left:10px!important;padding-right:10px!important}.map-wrap{width:calc(100% + 20px)!important;margin-left:-10px!important;margin-right:-10px!important;border-radius:0!important;overflow:hidden}#mapWrap{width:100%!important;min-height:0!important}#mapImg{display:block!important;width:100%!important;height:auto!important}.marker{width:12px!important;height:12px!important;min-width:12px!important;min-height:12px!important;border-width:2px!important;box-shadow:0 1px 5px rgba(0,0,0,.48)!important;touch-action:manipulation}.toolbar,.table-wrap{-webkit-overflow-scrolling:touch;scroll-behavior:smooth}}</style></body>');

// Sisipkan gaya mobile ke blok CSS template yang memang ada.
DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace('</style>', '@media (max-width:640px){html{scroll-behavior:smooth}.content{padding-left:10px!important;padding-right:10px!important}.map-wrap{width:calc(100% + 20px)!important;margin-left:-10px!important;margin-right:-10px!important;border-radius:0!important;overflow:hidden}#mapWrap{width:100%!important;min-height:0!important}#mapImg{display:block!important;width:100%!important;height:auto!important}.marker{width:12px!important;height:12px!important;min-width:12px!important;min-height:12px!important;border-width:2px!important;box-shadow:0 1px 5px rgba(0,0,0,.48)!important;touch-action:manipulation}.toolbar,.table-wrap{-webkit-overflow-scrolling:touch;scroll-behavior:smooth}}<\/style>');

function qcCommitRowsAudit_(sh,buildRows,sourceKey) {
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try {
    var width=Math.max(sh.getLastColumn(),24),headers=sh.getRange(1,1,1,width).getValues()[0],keyCol=headers.indexOf('QC_SourceKey');
    if(keyCol<0){keyCol=headers.length;headers.push('QC_SourceKey');width=headers.length;if(width>sh.getMaxColumns())sh.insertColumnsAfter(sh.getMaxColumns(),width-sh.getMaxColumns());sh.getRange(1,width).setValue('QC_SourceKey');}
    if(sourceKey&&sh.getLastRow()>1){var old=sh.getRange(2,keyCol+1,sh.getLastRow()-1,1).getValues();for(var i=0;i<old.length;i++)if(String(old[i][0])===sourceKey)return {row:i+2,duplicate:true};}
    var start=Math.max(2,sh.getLastRow()+1),rows=buildRows(headers,start);
    if(!rows.length)throw Error('Tidak ada baris untuk disimpan.');
    rows=rows.map(function(row){while(row.length<width)row.push('');row[keyCol]=sourceKey||'';return row.map(function(v){return typeof v==='string'&&v.charAt(0)==='='?"'"+v:v;});});
    sh.getRange(start,1,rows.length,width).setValues(rows);SpreadsheetApp.flush();
    return {row:start,count:rows.length,duplicate:false};
  }finally{lock.releaseLock();}
}

function qcParseTanggalAudit_(value) {
  if(value instanceof Date)return isFinite(value.getTime())?value:null;
  var s=String(value||'').trim(),m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  var d=m?new Date(Number(m[3]),Number(m[2])-1,Number(m[1]),Number(m[4]||0),Number(m[5]||0),Number(m[6]||0)):new Date(s);
  return isFinite(d.getTime())?d:null;
}

function auditQCReadOnlyV100() {
  ujiKompatibilitasQC();ujiMediaV84();ujiAlbumGroupingV86();ujiGPSV97();
  var ss=SpreadsheetApp.openById(sheetID),qc=ss.getSheetByName('QC'),buffer=ss.getSheetByName('Buffer_Album');
  console.log(JSON.stringify({qcRows:qc?Math.max(0,qc.getLastRow()-1):null,bufferRows:buffer?Math.max(0,buffer.getLastRow()-1):null,albumTriggers:ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='processMediaGroupBuffer';}).length,geminiConfigured:!!geminiKey,deepseekConfigured:!!deepseekKey}));
  var response=UrlFetchApp.fetch('https://api.telegram.org/bot'+token+'/getWebhookInfo',{muteHttpExceptions:true});
  var result=JSON.parse(response.getContentText()||'{}');
  console.log(JSON.stringify({telegramOK:result.ok===true,webhookMatches:!!(result.result&&result.result.url===getUrlApp()),pendingUpdates:result.result&&result.result.pending_update_count,lastWebhookError:result.result&&result.result.last_error_message||''}));
  console.log(JSON.stringify({webhookBase:result.result?String(result.result.url||'').split('?')[0]:'',expectedBase:getUrlApp().split('?')[0]}));
  if(geminiKey){
    var modelResponse=UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?key='+encodeURIComponent(geminiKey),{muteHttpExceptions:true});
    var modelData=JSON.parse(modelResponse.getContentText()||'{}'),names=(modelData.models||[]).map(function(m){return String(m.name||'').replace(/^models\//,'');});
    console.log(JSON.stringify({geminiListHTTP:modelResponse.getResponseCode(),textModel:GEMINI_MODEL,textModelAvailable:names.indexOf(GEMINI_MODEL)>=0,ocrModel:QC_V4_GEMINI_MODEL,ocrModelAvailable:names.indexOf(QC_V4_GEMINI_MODEL)>=0}));
  }
}

function qcCommandFilterAudit_(args) {
  var words=args.slice(1),raw=words.join(' ').trim().toUpperCase();
  if(raw==='SEMUA')return {estate:'',divisi:'',semua:true};
  var names=QC_V4_ESTATE.map(function(r){return r[1];}).sort(function(a,b){return b.length-a.length;});
  var estate=names.filter(function(n){return raw===n||raw.indexOf(n+' ')===0;})[0]||String(words[0]||'').toUpperCase();
  return {estate:estate,divisi:raw.slice(estate.length).trim(),semua:false};
}

function qcAdminTelegramAudit_(message) {
  if(!message||!message.from||!message.chat)return false;
  var configured=String(props.getProperty('TELEGRAM_ADMIN_IDS')||'').split(/[\s,;]+/);
  if(configured.indexOf(String(message.from.id))>=0)return true;
  if(message.chat.type==='private')return false;
  try{var response=UrlFetchApp.fetch('https://api.telegram.org/bot'+token+'/getChatMember?chat_id='+encodeURIComponent(message.chat.id)+'&user_id='+encodeURIComponent(message.from.id),{muteHttpExceptions:true});var data=JSON.parse(response.getContentText()||'{}');return data.ok&&data.result&&['creator','administrator'].indexOf(data.result.status)>=0;}catch(e){return false;}
}
