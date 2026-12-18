/* QC MAP V89 — nama PIC contoh dan identitas asisten. */
/* Audit V100: formatLaporanTelegram_ memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
.replace(/Konsultasi Best Practice Perkebunan/g,"Wong Kebon")
.replace(/Halo! Saya asisten agronomi\./g,"Halo! Saya Wong Kebon.")
.replace(/AI sedang mengetik\.\.\./g,"Wong Kebon sedang mengetik...")
.replace(/Moris sedang berpikir\.\.\./g,"Wong Kebon sedang berpikir...")
.replace(/Moris, asisten QC/g,"Wong Kebon, asisten QC")
.replace(/Animasi Moris melambaikan tangan/g,"Animasi Wong Kebon bermasker")
.replace(/hai tanya QC/g,"Hai, saya Wong Kebon")
.replace(/Jawaban sudah siap/g,"Jawaban Wong Kebon sudah siap")
.replace(/Ini jawaban QC untuk kamu/g,"Ini jawaban Wong Kebon untuk Anda");
}