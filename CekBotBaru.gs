function cekIdentitasBotBaru() {
  var tokenBot = PropertiesService
    .getScriptProperties()
    .getProperty("TELEGRAM_TOKEN");

  if (!tokenBot) {
    Logger.log("TELEGRAM_TOKEN belum diisi.");
    return;
  }

  try {
    var response = UrlFetchApp.fetch(
      "https://api.telegram.org/bot" + tokenBot + "/getMe",
      { muteHttpExceptions: true }
    );

    var hasil = JSON.parse(response.getContentText());

    if (!hasil.ok || !hasil.result) {
      Logger.log("Token tidak valid atau Telegram menolak permintaan.");
      return;
    }

    Logger.log("Nama bot: " + hasil.result.first_name);
    Logger.log("Username bot: @" + hasil.result.username);
    Logger.log("Bot ID: " + hasil.result.id);
  } catch (error) {
    // Jangan mencetak error mentah karena URL dapat mengandung token.
    Logger.log("Pemeriksaan gagal. Periksa koneksi dan izin Apps Script.");
  }
}