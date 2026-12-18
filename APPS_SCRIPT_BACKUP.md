# Project MAP / QC Visit — snapshot kode sumber

Backup 18 Desember 2026. Sumber Project MAP (25 file .gs dan appsscript.json), terkait deployment aktif V158 / versi 163. Ini adalah cadangan sumber, bukan deployment baru.

## Keamanan
- Script Properties (token Telegram, Gemini, DeepSeek dan rahasia lain), data spreadsheet, akun pengguna, trigger, serta media Drive tidak diekspor.
- Satu password bootstrap yang sebelumnya hardcoded dipindahkan ke properti `QC_BOOTSTRAP_ADMIN_PASSWORD` **hanya pada snapshot publik ini**. Nilai properti dibutuhkan bila sheet Users belum tersedia; jangan menyimpan nilainya di GitHub. Database dengan sheet Users yang sudah ada tidak bergantung pada properti itu. Script produksi asli tidak diubah.
- Jangan menggunakan password default, dan jangan mencatat token dalam commit.
- Cadangan pribadi tanpa modifikasi tetap tersedia di arsip ZIP terpisah.

Frontend GitHub Pages dipelihara di repositori QCProd-MAP-Dashboard-Page. Backend serta database tetap di Google Apps Script dan Google Sheets.
