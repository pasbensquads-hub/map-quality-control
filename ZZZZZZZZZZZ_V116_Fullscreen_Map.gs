/* V116 — Mode peta penuh, tanpa mengubah alur data/Telegram. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
#pane-dashboard.qc-full-v116{position:fixed!important;inset:0;z-index:9999;background:var(--bg,#f3f7f5);padding:8px!important;overflow:hidden!important}
#pane-dashboard.qc-full-v116 .kpi-row,#pane-dashboard.qc-full-v116 #geoLiquid,#pane-dashboard.qc-full-v116 .calib-hint,#pane-dashboard.qc-full-v116 .table-wrap{display:none!important}
#pane-dashboard.qc-full-v116 .toolbar{position:relative;z-index:3;margin:0 0 8px!important;padding:8px;background:rgba(255,255,255,.96);border-radius:10px;box-shadow:0 2px 12px rgba(0,0,0,.12)}
#pane-dashboard.qc-full-v116 .layout{display:block!important;position:relative;height:calc(100dvh - 76px);margin:0!important}
#pane-dashboard.qc-full-v116 .map-wrap{position:absolute!important;inset:0;width:100%!important;height:100%!important;max-height:none!important;margin:0!important;overflow:auto!important;border-radius:12px!important}
#pane-dashboard.qc-full-v116 .legend{position:absolute!important;right:12px;bottom:12px;z-index:4;width:min(280px,calc(100% - 24px))!important;max-height:42vh;overflow:auto;opacity:.96;margin:0!important}
body.qc-full-v116{overflow:hidden!important}
@media(max-width:700px){#pane-dashboard.qc-full-v116{padding:4px!important}#pane-dashboard.qc-full-v116 .toolbar{max-height:112px;overflow:auto}#pane-dashboard.qc-full-v116 .layout{height:calc(100dvh - 124px)}#pane-dashboard.qc-full-v116 .legend{left:8px;right:8px;bottom:8px;width:auto!important;max-height:28vh}}
</style>`)
    .replace("</body>", `<script>(function(){
function toggleFullMapV116(){var p=document.getElementById('pane-dashboard'),b=document.getElementById('qcFullMapBtnV116'),on=!p.classList.contains('qc-full-v116');p.classList.toggle('qc-full-v116',on);document.body.classList.toggle('qc-full-v116',on);b.textContent=on?'✕ Tutup Peta':'⛶ Peta Penuh';b.setAttribute('aria-pressed',String(on));}
window.addEventListener('load',function(){var t=document.querySelector('#pane-dashboard .toolbar');if(!t||document.getElementById('qcFullMapBtnV116'))return;var b=document.createElement('button');b.id='qcFullMapBtnV116';b.className='ghost';b.textContent='⛶ Peta Penuh';b.setAttribute('aria-pressed','false');b.onclick=toggleFullMapV116;t.appendChild(b);});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&document.getElementById('pane-dashboard').classList.contains('qc-full-v116'))toggleFullMapV116();});
})();</script></body>`);
}

function ujiModePetaPenuhV116(){
  if(typeof DASHBOARD_HTML_TEMPLATE==="undefined"||DASHBOARD_HTML_TEMPLATE.indexOf("qcFullMapBtnV116")<0||DASHBOARD_HTML_TEMPLATE.indexOf("qc-full-v116")<0)throw new Error("Mode peta penuh belum terpasang.");
  console.log("V116 OK: mode peta penuh terpasang.");
}
