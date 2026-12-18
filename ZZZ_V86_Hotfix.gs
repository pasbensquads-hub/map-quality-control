/*
 * QC MAP V86
 * - zoom stabil untuk gambar/PDF tanpa memperbesar marker
 * - pilihan estate Pengaturan selalu mengikuti header/filter Dashboard
 * - album Telegram dipisah menjadi beberapa baris berdasarkan kelompok koordinat
 */

if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
/* V86 */
#mapWrap { overflow:auto !important; -webkit-overflow-scrolling:touch; }
#mapWrap #mapImg { max-width:none !important; transform:none !important; transform-origin:top left; }
#pane-dashboard .marker { width:9px !important; height:9px !important; border-width:1.5px !important; z-index:8 !important; }
.point-settings-panel-v84 .point-settings-grid select:disabled { opacity:.65; cursor:not-allowed; }
.point-estate-note-v86 { margin-top:7px; font-size:11.5px; color:var(--muted); }
</style>`)
    .replace("</body>", `<script>
(function(){
  /* Zoom exclusively handled by V91. */
  function refreshEstate(){
    var src=document.getElementById('filterEstate'),dst=document.getElementById('pointEstateV84');if(!src||!dst)return;
    var wanted=src.value||dst.value,signature=Array.prototype.map.call(src.options,function(o){return o.value+'|'+o.textContent;}).join(';;');
    if(dst.getAttribute('data-estates-v86')!==signature){
      dst.innerHTML='<option value="">Pilih Estate dari header peta</option>';
      Array.prototype.forEach.call(src.options,function(o){if(!o.value)return;var n=document.createElement('option');n.value=o.value;n.textContent=o.textContent;dst.appendChild(n);});
      dst.setAttribute('data-estates-v86',signature);
    }
    dst.value=wanted&&Array.prototype.some.call(dst.options,function(o){return o.value===wanted;})?wanted:'';
    dst.disabled=dst.options.length<=1;
    var panel=document.getElementById('pointSettingsPanelV84');
    if(panel&&!panel.querySelector('.point-estate-note-v86')){var note=document.createElement('div');note.className='point-estate-note-v86';note.textContent='Daftar ini diambil langsung dari pilihan Estate pada header Dashboard.';dst.parentNode.appendChild(note);}
  }
  function applyEstate(){
    var src=document.getElementById('filterEstate'),dst=document.getElementById('pointEstateV84');if(!src||!dst||!dst.value)return false;
    if(src.value!==dst.value){src.value=dst.value;src.dispatchEvent(new Event('change',{bubbles:true}));}
    return true;
  }
  function bindSettings(){
    refreshEstate();var src=document.getElementById('filterEstate'),dst=document.getElementById('pointEstateV84');
    if(src&&!src.getAttribute('data-v86-observed')){src.setAttribute('data-v86-observed','1');new MutationObserver(refreshEstate).observe(src,{childList:true,subtree:true});src.addEventListener('change',refreshEstate);}
    if(dst&&!dst.getAttribute('data-v86-bound')){dst.setAttribute('data-v86-bound','1');dst.addEventListener('change',applyEstate);}
    var kelola=document.getElementById('kelolaTitikV84'),kal=document.getElementById('kalibrasiV84');
    if(kelola){kelola.onclick=function(){if(!applyEstate())return alert('Pilih estate dari daftar header peta.');if(typeof window.bukaKelolaSemuaTitik==='function')window.bukaKelolaSemuaTitik();};}
    if(kal){kal.onclick=function(){if(!applyEstate())return alert('Pilih estate dari daftar header peta.');window.gantiTab('dashboard');setTimeout(function(){if(typeof window.toggleModeKalibrasi==='function')window.toggleModeKalibrasi();},180);};}
  }
  window.addEventListener('load',function(){
    setTimeout(bindSettings,850);
    var tab=document.querySelector('[data-tab="pengaturan"]');if(tab)tab.addEventListener('click',function(){setTimeout(bindSettings,80);});
  });
})();
</script></body>`);
}

/* ---------- Album Telegram: kelompokkan foto menurut koordinat ---------- */
function qcJarakMeterV86_(a, b) {
  var r = 6371000, p1 = Number(a.lat) * Math.PI / 180, p2 = Number(b.lat) * Math.PI / 180;
  var dp = (Number(b.lat) - Number(a.lat)) * Math.PI / 180;
  var dl = (Number(b.long) - Number(a.long)) * Math.PI / 180;
  var x = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * r * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function qcKelompokKoordinatV86_(media,ambangMeter) {
  var groups=[],unknown=[];
  media.forEach(function(m){
    if(!m.koor||m.koor.lat===null||m.koor.long===null||m.koor.lat===''||m.koor.long===''||!isFinite(Number(m.koor.lat))||!isFinite(Number(m.koor.long))){unknown.push(m);return;}
    var best=null,distance=Infinity;
    groups.forEach(function(g){var d=qcJarakMeterV86_(g,m.koor);if(d<distance){distance=d;best=g;}});
    if(!best||distance>ambangMeter){best={lat:Number(m.koor.lat),long:Number(m.koor.long),jumlahKoor:0,media:[],sumber:m.koor.sumber||'OCR stamp foto'};groups.push(best);}
    if(best.sumber!==(m.koor.sumber||'OCR stamp foto'))best.sumber='GPS EXIF / OCR stamp foto';
    best.lat=(best.lat*best.jumlahKoor+Number(m.koor.lat))/(best.jumlahKoor+1);best.long=(best.long*best.jumlahKoor+Number(m.koor.long))/(best.jumlahKoor+1);best.jumlahKoor++;best.media.push(m);
  });
  if(unknown.length)groups.push({lat:null,long:null,jumlahKoor:0,media:unknown,sumber:'Tidak tersedia'});
  return groups;
}

function qcBarisAlbumV86_(headers, nomor, fields, group, sender, fallback) {
  var index = {};
  headers.forEach(function(h, i) { var k=String(h||"").trim().toLowerCase();if(k){if(!index[k])index[k]=[];index[k].push(i+1);} });
  var row=Array(headers.length).fill(""), lat=group.lat, lng=group.long, sumber=group.sumber, statusKoor="TIDAK_ADA", akurasi="";
  if (lat === null || lng === null) {
    if (fallback) { lat=fallback.lat;lng=fallback.long;sumber=fallback.sumber;akurasi=fallback.akurasi||""; }
  }
  if (lat !== null && lat !== "" && lng !== null && lng !== "") statusKoor=validasiKoordinatEstate_(fields.estate,lat,lng).status;
  qcIsiKolomAlias_(row,index,["NO","No"],nomor);qcIsiKolomAlias_(row,index,["Timestamp","Tanggal"],new Date());
  qcIsiKolomAlias_(row,index,["Estate"],fields.estate);qcIsiKolomAlias_(row,index,["Divisi"],fields.divisi);qcIsiKolomAlias_(row,index,["Blok"],fields.blok);
  qcIsiKolomAlias_(row,index,["FA-SA"],fields.fasa);qcIsiKolomAlias_(row,index,["Temuan"],fields.temuan);qcIsiKolomAlias_(row,index,["UOM"],fields.uom);qcIsiKolomAlias_(row,index,["Status"],fields.status);
  qcIsiKolomAlias_(row,index,["Photo URL","Foto"],group.media.map(function(m){return m.url;}).filter(function(u){return u&&u!=="-";}).join("\n")||"-");
  qcIsiKolomAlias_(row,index,["Latitude","Lat"],lat===null?"":lat);qcIsiKolomAlias_(row,index,["Longitude","Long"],lng===null?"":lng);
  qcIsiKolomAlias_(row,index,["ID Pengirim","Pengirim"],sender);qcIsiKolomAlias_(row,index,["SumberKoordinat"],sumber);qcIsiKolomAlias_(row,index,["AkurasiMeter"],akurasi);qcIsiKolomAlias_(row,index,["StatusKoordinat"],statusKoor);
  return row;
}

function finalisasiAlbum(groupId, items) {
  try {
    var caption="";items.forEach(function(it){if(String(it.row[3]||"").trim())caption=String(it.row[3]);});
    if (!caption || !/#QC\b/i.test(caption)) { logError("finalisasiAlbum V86","Album tanpa caption #QC valid",groupId);return true; }
    var chatId=items[0].row[1],replyTo=items[0].row[2],sender=items[0].row[6]||"-";
    var fields={estate:ekstrakField_(caption,"Estate"),divisi:ekstrakField_(caption,"Divisi"),blok:ekstrakField_(caption,"Blok"),fasa:ekstrakField_(caption,"FA-SA"),temuan:ekstrakField_(caption,"Temuan"),uom:ekstrakField_(caption,"UOM"),status:ekstrakField_(caption,"Status")};
    if(!fields.estate)throw new Error("Estate wajib diisi.");
    sendMessage(chatId,"🔄 Memilah "+items.length+" foto berdasarkan GPS EXIF / stamp…",replyTo);
    var stamp=Utilities.formatDate(new Date(),"Asia/Jakarta","ddMMyyyy_HHmmss"),media=[];
    items.forEach(function(it,idx){
      var info=ambilFotoBlob(it.row[4]);if(!info)throw new Error("Media album gagal diambil; buffer dipertahankan.");
      var url=simpanBlobKeDrive(info,info.ext,"QC_"+fields.estate+"_"+fields.blok+"_"+stamp+"_"+(idx+1));
      var ocrInfo=it.row[8]==="video"?(it.row[9]?ambilFotoBlob(it.row[9]):null):info;
      var ocr=ocrInfo?ekstrakKoordinatFoto(ocrInfo):null;
      media.push({url:url,koor:ocr&&ocr.lat!==null&&ocr.long!==null?{lat:Number(ocr.lat),long:Number(ocr.long),sumber:ocr.sumber || "OCR stamp foto"}:null});
    });
    if(!media.length)throw new Error("Tidak ada foto album yang berhasil dibaca.");
    var groups=qcKelompokKoordinatV86_(media,20);
    var fallback=koordinatDariCaption_(caption);if(!fallback&&typeof lokasiTelegramTerbaru_==="function")fallback=lokasiTelegramTerbaru_(chatId,items[0].row[7]);
    var sh=SpreadsheetApp.openById(sheetID).getSheetByName("QC");if(!sh)throw new Error('Sheet "QC" tidak ditemukan.');
    var sourceKey="album:"+groupId+":"+items.map(function(it){return it.row[2];}).sort().join(",");
    var saved=qcCommitRowsAudit_(sh,function(headers,start){return groups.map(function(g,i){return qcBarisAlbumV86_(headers,start+i-1,fields,g,sender,fallback);});},sourceKey);
    var summary=groups.map(function(g,i){var c=(g.lat!==null&&g.long!==null)?Number(g.lat).toFixed(6)+", "+Number(g.long).toFixed(6):(fallback?Number(fallback.lat).toFixed(6)+", "+Number(fallback.long).toFixed(6):"tanpa koordinat");return (i+1)+". "+g.media.length+" foto — "+c;}).join("\n");
    try{sendMessage(chatId,"✅ Album dipisah menjadi *"+groups.length+" temuan* dari "+media.length+" media.\n"+summary,replyTo);}catch(notifyError){logError("Notifikasi album",notifyError.message,groupId);}
    return true;
  } catch(e) { logError("finalisasiAlbum V86",e.message,groupId);try{sendMessage(items[0].row[1],"❌ Album gagal diproses: "+e.message,items[0].row[2]);}catch(ignore){} return false; }
}

function ujiAlbumGroupingV86() {
  var groups=qcKelompokKoordinatV86_([{koor:{lat:-2,long:115}},{koor:{lat:-2.00003,long:115.00003}},{koor:{lat:-2.01,long:115.01}},{koor:{lat:-2.01002,long:115.01002}},{koor:null}],20);
  if(groups.length!==3||groups[0].media.length!==2||groups[1].media.length!==2||groups[2].lat!==null)throw Error('Pengelompokan album gagal.');
  console.log('Album: dua lokasi berbeda + foto tanpa koordinat terpisah OK');
}
