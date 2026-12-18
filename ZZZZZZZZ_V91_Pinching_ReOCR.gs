/* QC MAP V91 — pinch zoom dan koreksi koordinat dari foto asli. */

function qcReOcrFotoV91_(update) {
  var sesi=validasiAdmin(update.token);
  if(!sesi)return jsonResponse({ok:false,error:"Hanya Admin yang dapat membaca ulang koordinat foto."});
  var ids=(update.ids||[]).map(function(v){return parseInt(v,10)}).filter(function(v){return isFinite(v)&&v>=2}).slice(0,40);
  if(!ids.length)return jsonResponse({ok:false,error:"Tidak ada laporan yang dipilih."});
  var sh=SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  if(!sh)return jsonResponse({ok:false,error:'Sheet "QC" tidak ditemukan.'});
  var header=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  function col(names){for(var i=0;i<names.length;i++){var x=header.indexOf(names[i]);if(x>=0)return x+1}return 0}
  var cFoto=col(["Foto","Photo URL"]),cEstate=col(["Estate"]),cLat=col(["Lat","Latitude"]),cLng=col(["Long","Longitude"]),cSrc=col(["SumberKoordinat"]),cStat=col(["StatusKoordinat"]),manual=kolomManualPeta_(sh);
  if(!cFoto||!cEstate||!cLat||!cLng)return jsonResponse({ok:false,error:"Kolom QC Foto, Estate, Lat, atau Long belum lengkap."});
  var hasil={ok:true,total:ids.length,berhasil:0,gagal:0,ditolak:0,detail:[]};
  ids.forEach(function(row){
    try{
      if(row>sh.getLastRow())throw new Error("Baris tidak ditemukan");
      var foto=String(sh.getRange(row,cFoto).getDisplayValue()||""),estate=String(sh.getRange(row,cEstate).getDisplayValue()||"");
      var urls=foto.split(/\s+/).filter(function(u){return /drive\.google\.com/i.test(u)}),best=null;
      urls.slice(0,5).forEach(function(url){try{var id=ekstrakFileIdDrive(url);if(!id)return;var file=DriveApp.getFileById(id);if(String(file.getMimeType()).indexOf("image/")!==0)return;var o=ekstrakKoordinatFoto(file.getBlob());if(o&&o.lat!==null&&o.long!==null&&(!best||Number(o.confidence)>Number(best.confidence)))best=o}catch(ignore){}});
      if(!best)throw new Error("Koordinat tidak terbaca dari foto");
      var valid=validasiKoordinatEstate_(estate,Number(best.lat),Number(best.long));
      if(valid.status==="DI_LUAR_ESTATE"||valid.status==="TIDAK_VALID"){hasil.ditolak++;hasil.detail.push({row:row,status:valid.status});return}
      var lock=LockService.getScriptLock();lock.waitLock(10000);
      try{sh.getRange(row,cLat).setValue(Number(best.lat));sh.getRange(row,cLng).setValue(Number(best.long));sh.getRange(row,manual.x,1,2).clearContent();if(cSrc)sh.getRange(row,cSrc).setValue(best.sumber || "OCR stamp foto");if(cStat)sh.getRange(row,cStat).setValue(valid.status)}finally{lock.releaseLock()}
      hasil.berhasil++;hasil.detail.push({row:row,status:"OK",lat:Number(best.lat),long:Number(best.long)});
    }catch(e){hasil.gagal++;hasil.detail.push({row:row,status:"GAGAL",error:e.message})}
  });
  logError("ReOCR Foto V91","Berhasil="+hasil.berhasil+"; gagal="+hasil.gagal+"; ditolak="+hasil.ditolak,"Admin="+sesi.username);
  return jsonResponse(hasil);
}

/* Audit V100: route terpusat di Code.gs. */
/* Audit V100: route terpusat di Code.gs. */

if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
  DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
  .replace("</style>",`
#mapWrap{width:100%!important;box-sizing:border-box;overscroll-behavior:contain}.pinch-hint-v91{display:none;font-size:11.5px;color:var(--muted);padding:7px 10px;text-align:center}.reocr-v91{margin-top:10px!important;background:#0f766e!important}.reocr-status-v91{font-size:11.5px;color:var(--muted);margin-top:7px;line-height:1.45}
@media (min-width:768px){#mapWrap{overflow:visible!important;touch-action:auto!important;max-height:none!important;height:auto!important}#mapWrap #mapImg{display:block!important;width:100%!important;min-width:0!important;max-width:100%!important;height:auto!important}.map-zoom-controls{display:none!important}}
@media (max-width:767px){#mapWrap{overflow:auto!important;touch-action:pan-x pan-y}.pinch-hint-v91{display:block}.map-zoom-controls{display:flex!important}}
</style>`)
  .replace("</body>",`<script>
(function(){
var z=1,base=0,startDist=0,startZoom=1,mid=null,ident91=null,identLoading91=false;
function mobile(){return window.matchMedia&&window.matchMedia('(max-width:767px)').matches}
function media(){return document.getElementById('mapImg')}function wrap(){return document.getElementById('mapWrap')}
function prep(){var m=media();if(!m)return false;if(!base||m.dataset.pinchBaseV91!=='1'){m.style.removeProperty('width');base=Math.max(320,Math.round(m.getBoundingClientRect().width||m.clientWidth||320));m.dataset.pinchBaseV91='1';z=1}return true}
function apply(next,cx,cy){var m=media(),w=wrap();if(!m||!w)return;prep();var old=z;z=Math.max(.2,Math.min(8,next));var px=cx==null?w.clientWidth/2:cx,py=cy==null?w.clientHeight/2:cy,rx=z/old;m.style.setProperty('width',Math.round(base*z)+'px','important');m.style.setProperty('min-width','0','important');m.style.setProperty('max-width','none','important');w.scrollLeft=(w.scrollLeft+px)*rx-px;w.scrollTop=(w.scrollTop+py)*rx-py;var l=document.getElementById('mapZoomLabelV84');if(l)l.textContent=Math.round(z*100)+'%';requestAnimationFrame(function(){if(typeof gambarTitikSaja==='function')gambarTitikSaja()})}
function bind(){var w=wrap(),box=document.querySelector('.map-zoom-controls'),m=media();if(!w)return;if(!mobile()){if(m){m.style.removeProperty('width');m.style.removeProperty('min-width');m.style.removeProperty('max-width');m.style.removeProperty('height')}z=1;var dl=document.getElementById('mapZoomLabelV84');if(dl)dl.textContent='100%';return}if(!w.dataset.pinchV91){w.dataset.pinchV91='1';if(!document.querySelector('.pinch-hint-v91')){var hint=document.createElement('div');hint.className='pinch-hint-v91';hint.textContent='Gunakan dua jari untuk pinch zoom · maksimum 800%';w.parentNode.insertBefore(hint,w.nextSibling)}
w.addEventListener('touchstart',function(e){if(e.touches.length===2){prep();startDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);startZoom=z;var r=w.getBoundingClientRect();mid={x:(e.touches[0].clientX+e.touches[1].clientX)/2-r.left,y:(e.touches[0].clientY+e.touches[1].clientY)/2-r.top}}},{passive:true});
w.addEventListener('touchmove',function(e){if(e.touches.length===2&&startDist){e.preventDefault();var d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);apply(startZoom*d/startDist,mid.x,mid.y)}},{passive:false});w.addEventListener('touchend',function(e){if(e.touches.length<2)startDist=0},{passive:true})}
if(box&&!box.dataset.pinchV91){box.dataset.pinchV91='1';var b=box.querySelectorAll('button');if(b[0])b[0].onclick=function(){apply(z-.5)};if(b[1])b[1].onclick=function(){apply(z+.5)};if(b[2])b[2].onclick=function(){apply(1);w.scrollLeft=0;w.scrollTop=0}}
}
function loadIdent91(){if(ident91||identLoading91||!window.sesiToken)return;identLoading91=true;fetch(URL_APP+'?action=sessionV88&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(x){if(x&&x.ok)ident91=x}).catch(function(){}).finally(function(){identLoading91=false;reocrPanel()})}
function reocrPanel(){if(!ident91){loadIdent91();return}if(String(ident91.role||'').toLowerCase()!=='admin')return;var p=document.getElementById('pointSettingsPanelV84');if(!p||document.getElementById('reocrV91'))return;var b=document.createElement('button');b.id='reocrV91';b.className='reocr-v91';b.textContent='🔎 Baca Ulang Koordinat Foto';var s=document.createElement('div');s.id='reocrStatusV91';s.className='reocr-status-v91';s.textContent='Memproses maksimal 40 laporan sesuai filter Dashboard. Posisi manual lama akan dihapus bila OCR berhasil.';p.appendChild(b);p.appendChild(s);b.onclick=function(){var rows=dataTerfilter(),ids=rows.map(function(d){return d.id});if(!ids.length)return alert('Tidak ada laporan pada filter aktif.');if(!confirm('Baca ulang koordinat dari '+ids.length+' laporan pada filter aktif? Proses menggunakan OCR AI dan dapat memerlukan beberapa menit.'))return;b.disabled=true;s.textContent='Membaca foto asli... jangan tutup halaman.';fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'reocrFotoV91',token:sesiToken,ids:ids})}).then(function(r){return r.json()}).then(function(x){if(!x.ok)throw Error(x.error);s.textContent='Selesai: '+x.berhasil+' diperbaiki, '+x.gagal+' gagal dibaca, '+x.ditolak+' di luar estate.';muatData()}).catch(function(e){s.textContent='Gagal: '+e.message}).finally(function(){b.disabled=false})}}
function initV91(){bind();loadIdent91();reocrPanel()}
window.addEventListener('load',function(){setTimeout(initV91,900)});document.addEventListener('qc:rendered',initV91);
})();
</script></body>`)
}
