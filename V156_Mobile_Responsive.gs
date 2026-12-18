/* V156 — tata letak dashboard yang ringkas dan nyaman disentuh di ponsel. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace("</style>", `
@media (max-width:700px) {
  html,body{max-width:100%;overflow-x:hidden}
  .header-bar{padding:10px 12px;gap:8px}
  .header-bar .title-block{gap:8px;min-width:0}
  .header-bar h1{font-size:14px}
  .header-bar .sub{font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:185px}
  .header-bar .user-chip{width:100%;justify-content:space-between;padding:5px 8px;font-size:11.5px}
  .tabs{padding:4px 8px 0;gap:2px}
  .tab-btn{padding:9px 10px;font-size:12px}
  .content{padding:10px 8px calc(24px + env(safe-area-inset-bottom))!important}
  .kpi-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
  .kpi-card{min-width:0;padding:10px 12px;border-radius:9px}
  .kpi-card .num{font-size:22px}
  .kpi-card .label{font-size:10.5px}
  #pane-dashboard .toolbar{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
  #pane-dashboard .toolbar select,#pane-dashboard .toolbar input,#pane-dashboard .toolbar button{width:100%;min-width:0;min-height:42px;margin:0;padding:8px;font-size:12px}
  #pane-dashboard .toolbar .spacer{display:none}
  #pane-dashboard .map-zoom-controls{grid-column:1/-1;display:flex!important;width:100%;justify-content:center;min-height:42px}
  #pane-dashboard .layout{display:block!important;margin:0!important}
  #pane-dashboard .map-wrap{width:100%!important;min-width:0!important;margin:0!important;max-height:62svh;border-radius:12px!important;box-shadow:0 1px 4px rgba(0,0,0,.12)!important;overflow:auto!important;background:#eef2f1}
  #pane-dashboard .map-wrap img,#pane-dashboard .map-wrap canvas{width:100%!important;min-width:0!important;max-width:none!important;height:auto!important}
  #pane-dashboard .legend{width:100%!important;min-width:0!important;margin:10px 0 0!important;padding:11px!important;border-radius:10px}
  #pane-dashboard .legend-item{min-height:26px;font-size:12px;margin-bottom:5px}
  #pane-dashboard .marker{width:10px!important;height:10px!important;border-width:2px!important}
  .table-wrap{margin-top:12px!important;border-radius:10px}
  .table-wrap h3{padding:12px 12px 0;font-size:13px}
  table.detail-table{min-width:780px;font-size:11.5px}
  table.detail-table th,table.detail-table td{padding:8px 9px}
  .modal-overlay{padding:10px}
  .modal-box{max-height:88svh;padding:14px}
}
</style>`);
}

function ujiMobileResponsifV156() {
  if (typeof DASHBOARD_HTML_TEMPLATE === "undefined" ||
      DASHBOARD_HTML_TEMPLATE.indexOf(".header-bar{padding:10px 12px") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("min-width:0!important") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("grid-template-columns:1fr 1fr") < 0) {
    throw new Error("V156 tata letak mobile belum terpasang lengkap.");
  }
  console.log("V156 OK: dashboard mobile memakai peta lebar penuh dan kontrol ringkas.");
}
