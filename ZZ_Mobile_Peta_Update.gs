/*
 * Update dashboard mobile: peta diperbesar dan kontrol titik dipindahkan
 * ke Pengaturan. Otomasi Telegram tidak disentuh.
 */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
/* Mobile: jadikan peta area utama dan bisa digeser horizontal. */
#pane-dashboard #btnKalibrasi,
#pane-dashboard .toolbar button[onclick="bukaKelolaSemuaTitik()"],
#pane-dashboard .manual-count,
#pane-dashboard #manualLegendHint,
#pane-dashboard #manualModeNote { display:none !important; }
.point-settings-panel { margin-top:16px; max-width:640px; }
.point-settings-panel .point-setting-actions { display:flex; flex-wrap:wrap; gap:9px; margin-top:12px; }
.point-settings-panel button { border:0; border-radius:9px; padding:9px 12px; font-size:12.5px; font-weight:700; cursor:pointer; background:var(--brand-green); color:#fff; }
.point-settings-panel button.secondary { background:#7c3aed; }
.point-settings-panel .point-setting-help { font-size:12.5px; color:var(--muted); line-height:1.55; margin:0; }
@media (max-width:700px) {
  .content { padding:10px 8px 28px !important; }
  #pane-dashboard .layout { display:block !important; }
  #pane-dashboard .map-wrap { width:100vw !important; min-width:0 !important; margin-left:calc(50% - 50vw); border-radius:0; box-shadow:none; overflow:auto !important; max-height:76svh; background:#eef2f1; -webkit-overflow-scrolling:touch; }
  #pane-dashboard .map-wrap img, #pane-dashboard .map-wrap canvas { width:auto !important; min-width:1040px !important; max-width:none !important; height:auto !important; display:block; }
  #pane-dashboard .legend { width:auto !important; min-width:0 !important; margin:12px 8px 0; }
  #pane-dashboard .legend-item { min-height:28px; }
  #pane-dashboard .toolbar { gap:7px; }
  #pane-dashboard .toolbar select { flex:1 1 calc(50% - 7px); min-width:0; }
  #pane-dashboard .toolbar .spacer { display:none; }
  #pane-dashboard .toolbar button { flex:1 1 calc(50% - 7px); }
  #pane-dashboard .marker { width:18px; height:18px; border-width:3px; }
  .point-settings-panel { margin-top:12px; }
}
</style>`)
    .replace("</body>", `<script>
/* Kontrol manual hanya untuk Admin dan ditempatkan pada Pengaturan. */
(function(){
  function pasangPanelTitik(){
    var pane=document.getElementById('pane-pengaturan');
    if(!pane || document.getElementById('pointSettingsPanel')) return;
    var panel=document.createElement('div');
    panel.id='pointSettingsPanel'; panel.className='panel point-settings-panel';
    panel.innerHTML='<h3>📍 Pengaturan Titik Peta</h3><p class="point-setting-help">Kelola kalibrasi peta dan koreksi posisi temuan dari sini. Pilih estate pada Dashboard terlebih dahulu, lalu kembali ke Pengaturan untuk memulai.</p><div class="point-setting-actions"><button type="button" id="openManualPoints">Kelola Semua Titik</button><button type="button" class="secondary" id="openCalibration">Mode Kalibrasi Peta</button></div>';
    pane.appendChild(panel);
    document.getElementById('openManualPoints').onclick=function(){
      if(!window.sesiInfo || sesiInfo.role!=='Admin') return alert('Hanya Admin yang dapat mengatur titik.');
      if(!document.getElementById('filterEstate').value) return alert('Pilih estate pada Dashboard terlebih dahulu.');
      if(typeof bukaKelolaSemuaTitik==='function') bukaKelolaSemuaTitik();
    };
    document.getElementById('openCalibration').onclick=function(){
      if(!window.sesiInfo || sesiInfo.role!=='Admin') return alert('Hanya Admin yang dapat melakukan kalibrasi.');
      if(!document.getElementById('filterEstate').value) return alert('Pilih estate pada Dashboard terlebih dahulu.');
      gantiTab('dashboard');
      setTimeout(function(){ if(typeof toggleModeKalibrasi==='function') toggleModeKalibrasi(); },120);
    };
  }
  window.addEventListener('load',function(){ setTimeout(pasangPanelTitik,300); });
})();
</script></body>`);
}


/* V84: zoom peta, marker kecil, kontrol titik di Pengaturan, media foto/video. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
.replace("</style>",`
.map-zoom-controls{display:flex;align-items:center;gap:5px;padding:3px;border:1px solid var(--line);border-radius:9px;background:#fff}.map-zoom-controls button{min-width:34px;padding:7px 9px!important;background:#fff!important;color:var(--brand-green-dark)!important;border:1px solid #d1d5db!important}.map-zoom-label{min-width:48px;text-align:center;font-size:12px;font-weight:700}#pane-dashboard .marker{width:10px!important;height:10px!important;border-width:2px!important;z-index:6}#pane-dashboard .marker:hover{transform:translate(-50%,-50%) scale(1.2)!important}#pane-dashboard #btnKalibrasi,#pane-dashboard button[onclick="bukaKelolaSemuaTitik()"],#pane-dashboard .manual-count,#pane-dashboard #manualLegendHint{display:none!important}.point-settings-panel-v84{margin-top:16px;max-width:680px}.point-settings-grid{display:grid;grid-template-columns:minmax(180px,1fr) auto auto;gap:9px;align-items:end;margin-top:13px}.point-settings-grid label{display:block;font-size:12px;color:var(--muted);margin-bottom:5px}.point-settings-grid select{width:100%;min-height:38px}.point-settings-grid button{min-height:38px;border:0;border-radius:8px;padding:8px 12px;color:#fff;background:var(--brand-green);font-weight:700}.point-settings-grid button.secondary{background:#7c3aed}.media-card-v84{border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:10px;background:#f8faf9}.media-card-v84 video,.media-card-v84 img{width:100%;max-height:300px;object-fit:contain;border-radius:8px;background:#111827;display:block}.media-meta-v84{font-size:12px;line-height:1.55;color:var(--muted);margin-top:8px;overflow-wrap:anywhere}.media-open-v84{display:inline-block;margin-top:7px;padding:7px 10px;border-radius:7px;background:var(--brand-green);color:#fff!important;text-decoration:none;font-size:12px;font-weight:700}@media(max-width:700px){.map-zoom-controls{order:10;width:100%;justify-content:center}.point-settings-grid{grid-template-columns:1fr}#pane-dashboard .marker{width:9px!important;height:9px!important;border-width:1.5px!important}}
</style>`)
.replace('<div class="spacer"></div>','<div class="spacer"></div><div class="map-zoom-controls"><button type="button">−</button><span class="map-zoom-label" id="mapZoomLabelV84">100%</span><button type="button">＋</button><button type="button">↺</button></div>')
.replace("</body>",`<script>
/* Audit: zoom dikelola tunggal oleh V91. */
function pilihEstateTitikV84(){var s=document.getElementById('pointEstateV84'),f=document.getElementById('filterEstate');if(!s||!f||!s.value)return false;if(f.value!==s.value){f.value=s.value;f.dispatchEvent(new Event('change'))}return true}function pasangPanelTitikV84(){var p=document.getElementById('pane-pengaturan');if(!p)return;var l=document.getElementById('pointSettingsPanel');if(l)l.remove();var q=document.getElementById('pointSettingsPanelV84');if(!q){q=document.createElement('div');q.id='pointSettingsPanelV84';q.className='panel point-settings-panel-v84';p.appendChild(q)}q.innerHTML='<h3>📍 Pengaturan Titik Peta</h3><p style="font-size:12.5px;color:var(--muted);line-height:1.55;margin:0">Kalibrasi dan koreksi titik hanya dikelola dari menu Pengaturan. Pilih estate, lalu pilih tindakan.</p><div class="point-settings-grid"><div><label>Estate peta</label><select id="pointEstateV84"><option value="">Pilih Estate</option></select></div><button type="button" id="kelolaTitikV84">Kelola Titik</button><button type="button" class="secondary" id="kalibrasiV84">Kalibrasi Peta</button></div>';var s=document.getElementById('filterEstate'),d=document.getElementById('pointEstateV84');if(s)Array.prototype.slice.call(s.options).forEach(function(o){if(o.value){var n=document.createElement('option');n.value=o.value;n.textContent=o.textContent;d.appendChild(n)}});if(s&&s.value)d.value=s.value;document.getElementById('kelolaTitikV84').onclick=function(){if(!pilihEstateTitikV84())return alert('Pilih estate terlebih dahulu.');if(typeof bukaKelolaSemuaTitik==='function')bukaKelolaSemuaTitik()};document.getElementById('kalibrasiV84').onclick=function(){if(!pilihEstateTitikV84())return alert('Pilih estate terlebih dahulu.');gantiTab('dashboard');setTimeout(function(){if(typeof toggleModeKalibrasi==='function')toggleModeKalibrasi()},180)}}
function amanAttrV84(v){return String(v||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}function formatUkuranV84(n){n=Number(n)||0;if(n>=1048576)return(n/1048576).toFixed(1)+' MB';if(n>=1024)return Math.round(n/1024)+' KB';return n?n+' B':'-'}function bukaModalFoto(d){var o=document.getElementById('modalOverlay'),c=(d.status||'').toLowerCase()==='open'?'status-open':'status-closed';document.getElementById('modalTitle').innerText=d.temuan||'-';document.getElementById('modalSub').innerHTML='Blok '+escapeHtml(d.blok||'-')+' · '+escapeHtml(d.estate||'-')+' Div '+escapeHtml(d.divisi||'-')+' · '+escapeHtml(d.tanggal||'-')+' · <span class="'+c+'">'+escapeHtml(d.status||'-')+'</span><br>Dilaporkan oleh: <b>'+escapeHtml(d.pengirim||'-')+'</b>';var b=document.getElementById('modalPhotos');b.innerHTML='<div class="modal-loading">Memuat foto/video...</div>';o.style.display='flex';var a=(d.foto||'').split('\n').map(function(x){return x.trim()}).filter(function(x){return x&&x!=='-'});if(!a.length){b.innerHTML='<div class="modal-loading">Tidak ada foto atau video.</div>';return}Promise.all(a.map(function(x){return fetch(URL_APP+'?action=foto&id='+encodeURIComponent(x)+'&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(h){h.linkAsli=x;return h})})).then(function(z){var h='';z.forEach(function(m){var l=amanAttrV84(m.linkAsli),n=escapeHtml(m.name||'Media laporan'),t=escapeHtml(m.mimeType||'');h+='<div class="media-card-v84">';if(m.isVideo)h+='<video controls preload="metadata" '+(m.dataUri?'poster="'+amanAttrV84(m.dataUri)+'" ':'')+'><source src="'+amanAttrV84(m.directUrl||m.linkAsli)+'" type="'+amanAttrV84(m.mimeType||'video/mp4')+'"></video>';else if(m.dataUri)h+='<img src="'+amanAttrV84(m.dataUri)+'">';h+='<div class="media-meta-v84"><b>'+(m.isVideo?'🎬 ':'📷 ')+n+'</b><br>'+t+' · '+formatUkuranV84(m.size)+'</div><a class="media-open-v84" href="'+l+'" target="_blank" rel="noopener">'+(m.isVideo?'Putar/Buka Video':'Buka Foto Penuh')+'</a></div>'});b.innerHTML=h||'<div class="modal-loading">Media gagal dimuat.</div>'}).catch(function(){b.innerHTML='<div class="modal-loading">Foto/video gagal dimuat.</div>'})}
window.addEventListener('load',function(){setTimeout(pasangPanelTitikV84,700)});
</script></body>`)}


/* V85: hotfix newline daftar media pada HTML hasil render. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE.replace(/split\('\s*'\)\.map/,"split(String.fromCharCode(10)).map");}

/* V104: peta aktif langsung di Pengaturan untuk geser/koreksi titik. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
.replace("</style>",`
.point-settings-panel-v84{max-width:none!important}
.point-map-workspace-v104{display:none;margin-top:16px;border:1px solid var(--line);border-radius:14px;background:#f8faf9;overflow:hidden}
.point-map-workspace-v104.active{display:block}
.point-map-head-v104{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;background:linear-gradient(135deg,#ecfdf3,#eff6ff);border-bottom:1px solid var(--line)}
.point-map-title-v104{font-weight:800;color:var(--brand-green-dark)}
.point-map-help-v104{font-size:12px;color:var(--muted);line-height:1.45;margin-top:3px}
.point-map-tools-v104{display:flex;align-items:center;gap:7px;flex-wrap:wrap;justify-content:flex-end}
.point-map-status-v104{margin:10px 12px 0;padding:9px 11px;border-radius:9px;background:#fff7ed;color:#9a3412;font-size:12px;line-height:1.45;border:1px solid #fed7aa}
#pointMapHostV104{padding:12px;background:#eef2f1;overflow:auto;-webkit-overflow-scrolling:touch}
#pointMapHostV104 .map-wrap{width:100%!important;min-width:0!important;margin:0!important;border-radius:10px!important;box-shadow:0 8px 24px rgba(15,74,42,.12);overflow:auto!important;max-height:72vh;background:#fff;touch-action:pan-x pan-y pinch-zoom}
#pointMapHostV104 .marker{z-index:24!important}
#pointMapZoomHostV104 .map-zoom-controls{margin:0!important}
@media(max-width:700px){.point-map-head-v104{align-items:flex-start;flex-direction:column}.point-map-tools-v104{width:100%;justify-content:flex-start}#pointMapHostV104{padding:0}#pointMapHostV104 .map-wrap{width:calc(100vw - 16px)!important;margin-left:calc(50% - 50vw + 8px)!important;border-radius:0!important;max-height:76svh!important}.point-map-status-v104{margin:9px}.point-map-workspace-v104{margin-left:-8px;margin-right:-8px;border-radius:10px}}
</style>`)
.replace("</body>",`<script>
(function(){
  var mapHome=null,mapNext=null,zoomHome=null,zoomNext=null,oldTab=null,oldPick=null;
  function panel(){return document.getElementById('pointSettingsPanelV84')}
  function workspace(){
    var p=panel(),w=document.getElementById('pointMapWorkspaceV104');if(!p)return null;
    if(!w){
      w=document.createElement('div');w.id='pointMapWorkspaceV104';w.className='point-map-workspace-v104';
      w.innerHTML='<div class="point-map-head-v104"><div><div class="point-map-title-v104">🗺️ Peta Koreksi Titik</div><div class="point-map-help-v104">Geser marker langsung pada peta. Untuk titik yang belum ada, pilih laporan lalu ketuk posisi pada peta.</div></div><div class="point-map-tools-v104" id="pointMapZoomHostV104"></div></div><div class="point-map-status-v104" id="pointMapStatusV104">Pilih estate, lalu tekan Kelola Titik.</div><div id="pointMapHostV104"></div>';
      p.appendChild(w);
    }
    return w;
  }
  function status(t){var n=document.getElementById('pointMapStatusV104');if(n)n.textContent=t}
  function dock(){
    var w=workspace(),host=document.getElementById('pointMapHostV104'),map=document.getElementById('mapWrap');if(!w||!host||!map)return false;
    if(!mapHome){mapHome=map.parentNode;mapNext=map.nextSibling}
    if(map.parentNode!==host)host.appendChild(map);
    var zoom=document.querySelector('.map-zoom-controls'),zh=document.getElementById('pointMapZoomHostV104');
    if(zoom&&zh){if(!zoomHome){zoomHome=zoom.parentNode;zoomNext=zoom.nextSibling}if(zoom.parentNode!==zh)zh.appendChild(zoom)}
    w.classList.add('active');
    status('Peta aktif. Admin dapat menyeret semua marker; titik tanpa marker dipilih melalui daftar lalu ditempatkan dengan sekali ketuk.');
    setTimeout(function(){try{if(typeof gambarTitikSaja==='function')gambarTitikSaja()}catch(e){}map.scrollIntoView({behavior:'smooth',block:'start'})},180);
    return true;
  }
  function restore(){
    var map=document.getElementById('mapWrap');if(map&&mapHome&&map.parentNode!==mapHome){if(mapNext&&mapNext.parentNode===mapHome)mapHome.insertBefore(map,mapNext);else mapHome.appendChild(map)}
    var zoom=document.querySelector('.map-zoom-controls');if(zoom&&zoomHome&&zoom.parentNode!==zoomHome){if(zoomNext&&zoomNext.parentNode===zoomHome)zoomHome.insertBefore(zoom,zoomNext);else zoomHome.appendChild(zoom)}
    var w=document.getElementById('pointMapWorkspaceV104');if(w)w.classList.remove('active');
  }
  function applyEstate(){
    var src=document.getElementById('filterEstate'),dst=document.getElementById('pointEstateV84');if(!src||!dst||!dst.value)return false;
    if(src.value!==dst.value){src.value=dst.value;src.dispatchEvent(new Event('change',{bubbles:true}))}
    return true;
  }
  function openManager(){
    if(!window.sesiInfo||sesiInfo.role!=='Admin')return alert('Hanya Admin yang dapat mengatur semua titik.');
    if(!applyEstate())return alert('Pilih estate terlebih dahulu.');
    dock();setTimeout(function(){if(typeof window.bukaKelolaSemuaTitik==='function')window.bukaKelolaSemuaTitik()},220);
  }
  function bind(){
    workspace();
    var btn=document.getElementById('kelolaTitikV84'),dst=document.getElementById('pointEstateV84');
    if(btn){btn.textContent='Tampilkan Peta & Kelola Titik';btn.onclick=openManager;btn.setAttribute('data-v104','1')}
    if(dst&&!dst.getAttribute('data-v104')){dst.setAttribute('data-v104','1');dst.addEventListener('change',function(){if(this.value){applyEstate();dock()}})}
    if(!oldPick&&typeof window.pilihTitikPresisiV3==='function'){
      oldPick=window.pilihTitikPresisiV3;window.pilihTitikPresisiV3=function(d){dock();oldPick.call(this,d);status('Temuan '+(d.temuan||'-')+' · Blok '+(d.blok||'-')+' dipilih. Ketuk lokasi yang benar pada peta.')};
    }
    if(!oldTab&&typeof window.gantiTab==='function'){
      oldTab=window.gantiTab;window.gantiTab=function(nama){if(nama!=='pengaturan')restore();return oldTab.apply(this,arguments)};
    }
  }
  window.qcDockMapSettingsV104=dock;window.qcRestoreMapSettingsV104=restore;
  window.addEventListener('load',function(){setTimeout(bind,1150)});
  document.addEventListener('click',function(e){var t=e.target&&e.target.closest?e.target.closest('[data-tab="pengaturan"]'):null;if(t)setTimeout(bind,100)});
})();
</script></body>`);}
