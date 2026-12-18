/*
 * QC MAP V88
 * - Moris AI memakai masker dan tetap bereaksi saat AI berpikir/menjawab.
 * - Admin dapat menggeser semua marker.
 * - Staff hanya dapat menggeser marker laporan miliknya sendiri.
 * - Hak akses diperiksa kembali di server sebelum posisi disimpan.
 */

function qcNormIdentitasV88_(v) {
  return String(v || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function qcPemilikV88_(sesi,pengirim) {
  if(!sesi)return false;
  if(String(sesi.role||'').toLowerCase()==='admin')return true;
  var raw=String(pengirim||'').trim(),handle=raw.match(/\(@([a-z0-9_]+)\)\s*$/i),username=String(sesi.username||'').trim().replace(/^@/,'').toLowerCase();
  if(handle)return !!username&&handle[1].toLowerCase()===username;
  var sender=qcNormIdentitasV88_(raw);
  return !!sender&&((username&&sender===qcNormIdentitasV88_(username))||(sesi.nama&&sender===qcNormIdentitasV88_(sesi.nama)));
}

function qcSessionV88_(tokenSesi) {
  var sesi = validasiToken(tokenSesi);
  if (!sesi) return jsonResponse({ ok:false, error:"Sesi tidak valid atau kadaluarsa." });
  return jsonResponse({ ok:true, username:sesi.username || "", nama:sesi.nama || "", role:sesi.role || "Staff" });
}

function qcCariKolomV88_(header, aliases) {
  var norm = header.map(function(h){ return String(h || "").toLowerCase().replace(/[^a-z0-9]/g, ""); });
  for (var a=0; a<aliases.length; a++) {
    var key = String(aliases[a]).toLowerCase().replace(/[^a-z0-9]/g, "");
    var i = norm.indexOf(key); if (i !== -1) return i + 1;
  }
  return 0;
}

function qcSimpanTitikPemilikV88_(update) {
  var sesi = validasiToken(update.token);
  if (!sesi) return jsonResponse({ ok:false, error:"Sesi tidak valid. Silakan login ulang." });
  var row = parseInt(update.id, 10), x = Number(update.manualX), y = Number(update.manualY);
  var lat = update.lat == null || update.lat === "" ? NaN : Number(update.lat), lng = update.long == null || update.long === "" ? NaN : Number(update.long);
  if (update.manualX == null || update.manualY == null || update.manualX === "" || update.manualY === "" || !isFinite(row) || row < 2 || !isFinite(x) || !isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    return jsonResponse({ ok:false, error:"Posisi titik tidak valid." });
  }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var sh = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
    if (!sh || row > sh.getLastRow()) return jsonResponse({ ok:false, error:"Laporan tidak ditemukan." });
    var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var cPengirim = qcCariKolomV88_(header, ["ID Pengirim", "Pengirim"]);
    var cEstate = qcCariKolomV88_(header, ["Estate"]);
    var pengirim = cPengirim ? sh.getRange(row, cPengirim).getDisplayValue() : "";
    var estate = cEstate ? String(sh.getRange(row, cEstate).getDisplayValue()).toUpperCase().trim() : "";
    var admin = String(sesi.role || "").toLowerCase() === "admin";
    if (!admin && sesi.estates && sesi.estates.indexOf("ALL") === -1 && sesi.estates.indexOf(estate) === -1) {
      return jsonResponse({ ok:false, error:"Anda tidak memiliki akses ke estate laporan ini." });
    }
    if (!qcPemilikV88_(sesi, pengirim)) {
      return jsonResponse({ ok:false, error:"Titik ini milik pengguna lain dan tidak dapat Anda geser." });
    }
    var c = kolomManualPeta_(sh);
    sh.getRange(row, c.x, 1, 2).setValues([[x, y]]);
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      header.forEach(function(h,i){var k=String(h||"").trim().toLowerCase();if(k==="lat"||k==="latitude")sh.getRange(row,i+1).setValue(lat);if(k==="long"||k==="longitude")sh.getRange(row,i+1).setValue(lng);if(k==="sumberkoordinat")sh.getRange(row,i+1).setValue("Koreksi manual peta");});
    }
    logError("geserTitik V88", "Posisi diubah oleh " + sesi.username, "QC row=" + row + "; pemilik=" + pengirim + "; x=" + x + "; y=" + y);
    return jsonResponse({ ok:true, manualX:x, manualY:y, lat:isFinite(lat)?lat:null, long:isFinite(lng)?lng:null });
  } catch (e) {
    logError("geserTitik V88", e.message, "QC row=" + row);
    return jsonResponse({ ok:false, error:"Gagal menyimpan posisi: " + e.message });
  } finally { try { lock.releaseLock(); } catch (ignore) {} }
}

/* Audit V100: route terpusat di Code.gs. */
/* Audit V100: route terpusat di Code.gs. */

/* Audit V100: route terpusat di Code.gs. */
/* Audit V100: route terpusat di Code.gs. */

if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
/* V88: marker milik sendiri dapat digeser, marker lain terkunci. */
#pane-dashboard .marker.qc-own-v88{cursor:grab!important;box-shadow:0 0 0 3px rgba(22,107,58,.28),0 2px 5px rgba(0,0,0,.3)!important;touch-action:none;pointer-events:auto!important;z-index:40!important}\n#pane-dashboard .marker.qc-own-v88:before{content:"";position:absolute;inset:-12px;border-radius:50%;background:transparent}\n@media(max-width:767px){#pane-dashboard .marker.qc-own-v88:before{inset:-17px}}
#pane-dashboard .marker.qc-own-v88:active{cursor:grabbing!important}
#pane-dashboard .marker.qc-locked-v88{cursor:not-allowed!important;opacity:.76}
.qc-owner-note-v88{margin:9px 0;padding:9px 12px;border:1px solid #bfdbfe;border-radius:10px;background:#eff6ff;color:#1e40af;font-size:12px;line-height:1.45}
.qc-toast-v88{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:300;background:#153e2b;color:#fff;padding:10px 14px;border-radius:999px;font-size:12.5px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.25);display:none}
.moris-pet-zone:not(.is-thinking):not(.has-answer) .moris-pet-img{animation:morisMaskIdleV88 3.2s ease-in-out infinite!important}
@keyframes morisMaskIdleV88{0%,100%{transform:translateY(0) rotate(-1deg)}50%{transform:translateY(-7px) rotate(1deg)}}
</style>`)
    .replace("</body>", `<div class="qc-toast-v88" id="qcToastV88"></div><script>
(function(){
var MASK_V88='data:image/webp;base64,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',ident=null,drag=null,oldDraw=null;
function norm(v){return String(v||'').toLowerCase().replace(/^@/,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\\s+/g,' ')}
function mine(d){if(!ident)return false;if(String(ident.role||'').toLowerCase()==='admin')return true;var raw=String(d.pengirim||'').trim(),match=raw.match(/\\(@([a-z0-9_]+)\\)\\s*$/i),u=String(ident.username||'').trim().replace(/^@/,'').toLowerCase();if(match)return !!u&&match[1].toLowerCase()===u;var sender=norm(raw);return !!sender&&((u&&sender===norm(u))||(ident.nama&&sender===norm(ident.nama)));}
function toast(t,bad){var e=document.getElementById('qcToastV88');if(!e)return;e.textContent=t;e.style.background=bad?'#991b1b':'#153e2b';e.style.display='block';clearTimeout(e._t);e._t=setTimeout(function(){e.style.display='none'},2600)}
function visible(){var media=document.getElementById('mapImg');if(!media)return[];return dataTerfilter().filter(function(d){return (d.manualX!==null&&d.manualY!==null)||(kalibrasi&&d.hasKoordinat)})}
function latLng(x,y){if(!kalibrasi||!mediaAsli||!mediaAsli.lebar||!isFinite(kalibrasi.scaleX)||!isFinite(kalibrasi.scaleY)||Math.abs(kalibrasi.scaleX)<0.000001||Math.abs(kalibrasi.scaleY)<0.000001)return{lat:null,long:null};var px=x*mediaAsli.lebar,py=y*mediaAsli.tinggi;var lat=kalibrasi.ref1.lat+(py-kalibrasi.ref1.y)/kalibrasi.scaleY,lng=kalibrasi.ref1.long+(px-kalibrasi.ref1.x)/kalibrasi.scaleX;return isFinite(lat)&&isFinite(lng)?{lat:lat,long:lng}:{lat:null,long:null}}
function dragPos(ev){var media=document.getElementById('mapImg');if(!media)return null;var r=media.getBoundingClientRect();if(!r.width||!r.height)return null;return{x:Math.max(0,Math.min(1,(ev.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(ev.clientY-r.top)/r.height)),media:media}}
function moveDrag(ev){if(!drag||ev.pointerId!==drag.id)return;var dx=ev.clientX-drag.x0,dy=ev.clientY-drag.y0;if(Math.hypot(dx,dy)>3)drag.moved=true;if(!drag.moved)return;var p=dragPos(ev);if(!p)return;ev.preventDefault();ev.stopPropagation();drag.x=p.x;drag.y=p.y;drag.dot.style.left=(p.x*p.media.clientWidth)+'px';drag.dot.style.top=(p.y*p.media.clientHeight)+'px'}
function saveDrag(q){var p=latLng(q.x,q.y);toast('Menyimpan posisi titik...');fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'simpanTitikPemilikV88',token:sesiToken,id:q.d.id,manualX:q.x,manualY:q.y,lat:p.lat,long:p.long})}).then(function(r){return r.json()}).then(function(h){if(!h.ok)throw Error(h.error);q.d.manualX=q.x;q.d.manualY=q.y;if(h.lat!==null&&h.long!==null){q.d.lat=h.lat;q.d.long=h.long;q.d.hasKoordinat=true}toast('✅ Posisi titik tersimpan');}).catch(function(e){toast('❌ '+e.message,true);if(typeof gambarTitikSaja==='function')gambarTitikSaja()})}
function endDrag(ev,cancelled){if(!drag||ev.pointerId!==drag.id)return;var q=drag,p=dragPos(ev);if(p&&!cancelled){q.x=p.x;q.y=p.y;q.dot.style.left=(p.x*p.media.clientWidth)+'px';q.dot.style.top=(p.y*p.media.clientHeight)+'px'}drag=null;if(!q.moved)return;q.dot._movedV88=true;ev.preventDefault();ev.stopPropagation();if(cancelled){if(typeof gambarTitikSaja==='function')gambarTitikSaja();return}saveDrag(q)}
function bindGlobal(){var root=document.documentElement;if(root.dataset.dragGlobalV103)return;root.dataset.dragGlobalV103='1';document.addEventListener('pointermove',moveDrag,{capture:true,passive:false});document.addEventListener('pointerup',function(ev){endDrag(ev,false)},{capture:true,passive:false});document.addEventListener('pointercancel',function(ev){endDrag(ev,true)},{capture:true,passive:false})}
function bind(){bindGlobal();if(!ident)return;var wrap=document.getElementById('mapWrap'),media=document.getElementById('mapImg');if(!wrap||!media)return;var dots=Array.prototype.slice.call(wrap.querySelectorAll('.marker')),rows=visible();dots.forEach(function(dot,i){var d=rows[i];if(!d||dot.dataset.v88)return;dot.dataset.v88='1';dot.dataset.qcRow=String(d.id);var own=mine(d);dot.title=own?'Tahan lalu geser titik ini':'Titik milik pengguna lain';dot.classList.add(own?'qc-own-v88':'qc-locked-v88');if(!own)return;dot.addEventListener('pointerdown',function(ev){if(ev.button!==undefined&&ev.button!==0)return;var p=dragPos(ev);if(!p)return;ev.stopPropagation();drag={dot:dot,d:d,id:ev.pointerId,moved:false,x0:ev.clientX,y0:ev.clientY,x:p.x,y:p.y};try{dot.setPointerCapture(ev.pointerId)}catch(ignore){}});dot.addEventListener('click',function(ev){if(ev.detail===0)return;if(dot._movedV88){ev.preventDefault();ev.stopImmediatePropagation();dot._movedV88=false}},true)});}
function wrapDraw(){if(typeof window.gambarTitikSaja!=='function'||window.gambarTitikSaja._v88)return;oldDraw=window.gambarTitikSaja;window.gambarTitikSaja=function(){var r=oldDraw.apply(this,arguments);requestAnimationFrame(bind);return r};window.gambarTitikSaja._v88=true;requestAnimationFrame(bind)}
function note(){var w=document.getElementById('mapWrap');if(!w||document.getElementById('qcOwnerNoteV88'))return;var n=document.createElement('div');n.id='qcOwnerNoteV88';n.className='qc-owner-note-v88';n.innerHTML=String(ident&&ident.role).toLowerCase()==='admin'?'🔓 <b>Mode Admin:</b> semua titik dapat digeser.':'🔐 Geser hanya titik laporan Anda sendiri. Titik pengguna lain terkunci.';w.parentNode.insertBefore(n,w)}
function session(){if(ident||!window.sesiToken)return;fetch(URL_APP+'?action=sessionV88&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(x){if(!x.ok)return;ident=x;note();wrapDraw();if(typeof gambarTitikSaja==='function')gambarTitikSaja()}).catch(function(){})}
function pet(){var im=document.getElementById('morisPetImgV87');if(im)im.src=MASK_V88}
function initV88(){pet();session();wrapDraw()}
window.addEventListener('load',function(){setTimeout(initV88,650)});document.addEventListener('qc:rendered',initV88);
})();
</script></body>`);
}
