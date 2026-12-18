/* V117 — tandai laporan tanpa titik dan gunakan alur peta + izin V88 yang sudah ada. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
.qc-missing-v117{box-shadow:inset 4px 0 #dc2626;background:#fff8f8}
.qc-missing-badge-v117{display:inline-block;margin-top:5px;padding:3px 7px;border-radius:999px;background:#fee2e2;color:#991b1b;font-size:11px;font-weight:800}
.qc-add-map-v117{display:block;margin-top:6px;padding:6px 9px!important;border:0;border-radius:8px;background:#166534!important;color:#fff!important;font-size:11px!important;font-weight:800;cursor:pointer}
.qc-missing-summary-v117{margin:10px 0;padding:9px 12px;border:1px solid #fecaca;border-radius:10px;background:#fff7f7;color:#991b1b;font-size:12px;font-weight:800}
</style>`)
    .replace("</body>", `<script>(function(){
var identV117=null,pendingV117=null,sessionLoadingV117=false;
function missingV117(d){return !(d.manualX!==null&&d.manualY!==null)&&!d.hasKoordinat}
function normV117(v){return String(v||'').toLowerCase().replace(/^@/,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\\s+/g,' ')}
function mineV117(d){if(!identV117)return false;if(String(identV117.role||'').toLowerCase()==='admin')return true;var raw=String(d.pengirim||'').toLowerCase(),u=normV117(identV117.username),n=normV117(identV117.nama),s=normV117(d.pengirim);return !!((u&&(s===u||raw.indexOf('@'+String(identV117.username||'').toLowerCase().replace(/^@/,''))!==-1))||(n&&(s===n||(n.length>=5&&s.indexOf(n)!==-1))))}
function sortedV117(){var key=urutanTabel.key,dir=urutanTabel.arah;return dataTerfilter().slice().sort(function(a,b){var x=(a[key]||'').toString(),y=(b[key]||'').toString();if(key==='tanggal'){x=x.split(' ')[0].split('/').reverse().join('')+(x.split(' ')[1]||'');y=y.split(' ')[0].split('/').reverse().join('')+(y.split(' ')[1]||'')}return x<y?-dir:x>y?dir:0})}
function chooseV117(d){var estate=document.getElementById('filterEstate');if(estate&&estate.value!==d.estate){estate.value=d.estate;estate.dispatchEvent(new Event('change'))}pendingV117=d;temuanDipilihManual=null;temuanDipilihPixel=null;var n=document.getElementById('manualModeNote');if(n){n.textContent='📍 Tambahkan ke peta: '+(d.temuan||'-')+' — Blok '+(d.blok||'-')+'. Klik posisi yang benar pada peta.';n.style.display='block'}document.getElementById('mapWrap').scrollIntoView({behavior:'smooth',block:'center'})}
function decorateV117(){sessionV117();var body=document.getElementById('detailTableBody');if(!body)return;var data=sortedV117(),rows=body.querySelectorAll('tr'),count=data.filter(missingV117).length,table=document.getElementById('detailTable'),sum=document.getElementById('qcMissingSummaryV117');if(!sum&&table){sum=document.createElement('div');sum.id='qcMissingSummaryV117';sum.className='qc-missing-summary-v117';table.parentNode.insertBefore(sum,table)}if(sum){sum.style.display=count?'block':'none';sum.textContent='⚠️ '+count+' temuan pada filter ini belum memiliki koordinat peta.'}Array.prototype.forEach.call(rows,function(row,i){var d=data[i];if(!d||!missingV117(d))return;row.classList.add('qc-missing-v117');var cells=Array.prototype.filter.call(row.cells,function(c){return !c.classList.contains('qc-no-v108')}),cell=cells[4];if(!cell)return;if(!cell.querySelector('.qc-missing-badge-v117')){var badge=document.createElement('span');badge.className='qc-missing-badge-v117';badge.textContent='📍 Belum ada koordinat';cell.appendChild(badge)}if(identV117&&mineV117(d)&&!cell.querySelector('.qc-add-map-v117')){var b=document.createElement('button');b.type='button';b.className='qc-add-map-v117';b.textContent='＋ Tambahkan ke Peta';b.onclick=function(e){e.preventDefault();e.stopPropagation();chooseV117(d)};cell.appendChild(b)}})}
function mapClickV117(ev){if(!pendingV117||modeKalibrasi)return;var media=document.getElementById('mapImg');if(!media)return;var r=media.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)return;ev.preventDefault();ev.stopImmediatePropagation();if(!confirm('Simpan titik temuan ini pada posisi yang dipilih?'))return;var d=pendingV117,x=(ev.clientX-r.left)/r.width,y=(ev.clientY-r.top)/r.height,p=kalibrasi?koordinatDariKlik(ev):{lat:null,long:null};fetch(URL_APP,{method:'POST',body:JSON.stringify({aksi:'simpanTitikPemilikV88',token:sesiToken,id:d.id,manualX:x,manualY:y,lat:p.lat,long:p.long})}).then(function(r){return r.json()}).then(function(h){if(!h.ok)throw Error(h.error);pendingV117=null;var n=document.getElementById('manualModeNote');if(n)n.style.display='none';muatData()}).catch(function(e){alert('❌ '+e.message)})}
function sessionV117(){if(identV117||sessionLoadingV117||!window.sesiToken)return;sessionLoadingV117=true;fetch(URL_APP+'?action=sessionV88&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(x){if(x.ok){identV117=x;decorateV117()}}).catch(function(){}).finally(function(){sessionLoadingV117=false})}
function installV117(){var body=document.getElementById('detailTableBody'),map=document.getElementById('mapWrap');if(!body||!map)return;new MutationObserver(decorateV117).observe(body,{childList:true});map.addEventListener('click',mapClickV117,true);decorateV117()}
if(document.readyState==='loading')window.addEventListener('load',function(){setTimeout(installV117,700)});else setTimeout(installV117,700);
document.addEventListener('qc:rendered',decorateV117);
})();</script></body>`);
}

function ujiKoordinatKosongV117() {
  if (typeof DASHBOARD_HTML_TEMPLATE === "undefined" ||
      DASHBOARD_HTML_TEMPLATE.indexOf("qc-missing-badge-v117") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("Tambahkan ke Peta") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("simpanTitikPemilikV88") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("sessionLoadingV117") < 0 ||
      /setInterval\s*\(/.test(DASHBOARD_HTML_TEMPLATE)) {
    throw new Error("V117 belum terpasang lengkap.");
  }
  console.log("V117 OK: fitur aktif tanpa polling setInterval.");
}
