/* V158 — baca sheet Action Plan yang menyertakan tahun tanpa wajib bernama persis "Rekap YYYY". */
function qcVisitTahunSheetV158_(nama) {
  var cocok = String(nama || "").match(/\b(20\d{2})\b/);
  return cocok ? Number(cocok[1]) : 0;
}

qcVisitReadWorkbook_ = function(id) {
  var spreadsheet = SpreadsheetApp.openById(id);
  var sheets = spreadsheet.getSheets().map(function(sheet) {
    var tahun = qcVisitTahunSheetV158_(sheet.getName());
    if (!tahun) return null;
    var jumlahBaris = Math.min(sheet.getLastRow(), 2000);
    var jumlahKolom = Math.min(sheet.getLastColumn(), 40);
    if (!jumlahBaris || !jumlahKolom) return null;
    var range = sheet.getRange(1, 1, jumlahBaris, jumlahKolom);
    return {
      name: "Rekap " + tahun,
      sourceName: sheet.getName(),
      rows: range.getDisplayValues(),
      merges: range.getMergedRanges().map(function(merge) {
        return { r:merge.getRow()-1, c:merge.getColumn()-1, nr:merge.getNumRows(), nc:merge.getNumColumns() };
      })
    };
  }).filter(Boolean);
  return qcVisitParseSheets_(sheets);
};

function ujiActionPlanTahunFleksibelV158() {
  if (qcVisitTahunSheetV158_("Action plan MPM 2026") !== 2026 ||
      qcVisitTahunSheetV158_("Rekap 2025") !== 2025 ||
      qcVisitTahunSheetV158_("Rekap Tahunan") !== 0) {
    throw new Error("Pembacaan tahun sheet Action Plan tidak valid.");
  }
  console.log("V158 OK: sheet Action Plan bertahun dikenali tanpa pembanding wajib.");
}
