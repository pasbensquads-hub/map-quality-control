// V149 — API ringkas untuk widget ponsel. Tidak dipakai dashboard atau Telegram.
var QC_WIDGET_TTL_MS_ = 180 * 24 * 60 * 60 * 1000;

function qcWidgetHash_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(value || ''), Utilities.Charset.UTF_8));
}

function qcWidgetUserKey_(username) {
  return 'qc_widget_user_' + qcWidgetHash_(String(username || '').toLowerCase());
}

function qcWidgetLoginHandler_(input) {
  var username = String(input.username || '').trim();
  var password = String(input.password || '');
  var user = username && password ? cariUser_(username) : null;
  if (!user || user.passwordHash !== hashPassword(password)) {
    return jsonResponse({ ok: false, error: 'Username atau password salah.' });
  }
  var rawToken = Utilities.getUuid() + Utilities.getUuid();
  var session = {
    username: user.username, nama: user.nama, role: user.role, estates: user.estates,
    tokenHash: qcWidgetHash_(rawToken), expiresAt: Date.now() + QC_WIDGET_TTL_MS_
  };
  // shortcut: satu perangkat aktif per user; perlu tabel token bila multi-perangkat diperlukan.
  PropertiesService.getScriptProperties().setProperty(qcWidgetUserKey_(user.username), JSON.stringify(session));
  return jsonResponse({ ok: true, token: rawToken, nama: user.nama, estates: user.estates, expiresAt: session.expiresAt });
}

function qcWidgetSession_(rawToken) {
  if (!rawToken) return null;
  var props = PropertiesService.getScriptProperties().getProperties();
  var hash = qcWidgetHash_(rawToken), now = Date.now();
  for (var key in props) {
    if (key.indexOf('qc_widget_user_') !== 0) continue;
    try {
      var session = JSON.parse(props[key]);
      if (Number(session.expiresAt) <= now) { PropertiesService.getScriptProperties().deleteProperty(key); continue; }
      if (session.tokenHash === hash) return { key: key, session: session };
    } catch (err) { PropertiesService.getScriptProperties().deleteProperty(key); }
  }
  return null;
}

function qcWidgetLogoutHandler_(input) {
  var found = qcWidgetSession_(input.token);
  if (found) PropertiesService.getScriptProperties().deleteProperty(found.key);
  return jsonResponse({ ok: true });
}

function qcWidgetFeedJSON_(rawToken) {
  var found = qcWidgetSession_(rawToken);
  if (!found) return jsonResponse({ ok: false, error: 'Sesi widget tidak valid atau kadaluarsa.' });
  var sesi = found.session;
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName('QC');
  if (!sheet || sheet.getLastRow() <= 1) return jsonResponse({ ok: true, estateLabel: 'Belum ada temuan', openCount: 0, items: [], dashboardUrl: getUrlApp() });

  var rows = sheet.getDataRange().getValues(), header = rows[0];
  var allowedAll = sesi.estates.indexOf('ALL') !== -1;
  var items = [], openCount = 0;
  for (var i = rows.length - 1; i >= 1; i--) {
    var row = rows[i], estate = String(qcNilaiKolom_(row, header, ['Estate']) || '').trim();
    if (!allowedAll && sesi.estates.indexOf(normalisasiEstate_(estate)) === -1) continue;
    var status = String(qcNilaiKolom_(row, header, ['Status']) || '-');
    if (status.toLowerCase() === 'open') openCount++;
    if (items.length < 4) items.push({
      estate: estate || '-', blok: String(qcNilaiKolom_(row, header, ['Blok']) || '-'),
      temuan: String(qcNilaiKolom_(row, header, ['Temuan']) || '-'), status: status,
      tanggal: String(qcNilaiKolom_(row, header, ['Tanggal', 'Timestamp']) || '-')
    });
  }
  return jsonResponse({
    ok: true, estateLabel: allowedAll ? 'Semua Estate' : sesi.estates.join(', '),
    openCount: openCount, items: items, dashboardUrl: getUrlApp()
  });
}
