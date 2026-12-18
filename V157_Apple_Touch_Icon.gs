/* V157 — metadata Home Screen iPhone memakai aset PWA QC by MAP di Drive. */

function getDashboardHtmlPwaV157() {
  var html = buildDashboardHtmlString();
  var url = getPengaturanValue("PwaIconURL");
  var id = ekstrakFileIdDrive(url);
  if (id && html.indexOf("apple-touch-icon") < 0) {
  var icon = "https://drive.google.com/uc?export=view&id=" + encodeURIComponent(id);
  html = html.replace("</head>",
    '<meta name="apple-mobile-web-app-capable" content="yes">' +
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">' +
    '<meta name="apple-mobile-web-app-title" content="QC MAP">' +
    '<link rel="apple-touch-icon" sizes="180x180" href="' + icon + '">' +
    '<link rel="icon" type="image/png" href="' + icon + '"></head>');
  }
  return HtmlService.createHtmlOutput(html)
    .setTitle("Dashboard KPI QC - Peta Temuan")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function ujiAppleTouchIconV157() {
  if (typeof getDashboardHtmlPwaV157 !== "function" ||
      String(getDashboardHtmlPwaV157).indexOf("apple-touch-icon") < 0 ||
      String(getDashboardHtmlPwaV157).indexOf("apple-mobile-web-app-title") < 0) {
    throw new Error("V157 metadata ikon iPhone belum terpasang.");
  }
  console.log("V157 OK: metadata apple-touch-icon terpasang.");
}
