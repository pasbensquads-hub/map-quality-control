/* QC MAP V90 — filter jenis temuan dan rentang tanggal. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace(`<select id="filterStatus">
          <option value="">Semua Status</option>
          <option value="Open">Open</option>
          <option value="Closed">Closed</option>
        </select>`, `<select id="filterStatus" title="Filter jenis temuan"><option value="">Semua Temuan</option></select>
        <label class="date-filter-v90"><span>Dari</span><input type="date" id="filterTanggalAwal"></label>
        <label class="date-filter-v90"><span>Sampai</span><input type="date" id="filterTanggalAkhir"></label>
        <button type="button" class="ghost clear-filter-v90" id="resetTanggalV90">Hapus Tanggal</button>`)
    .replace("</style>", `
.date-filter-v90{display:flex;align-items:center;gap:5px;padding:4px 8px;border:1px solid #d1d5db;border-radius:7px;background:#fff;color:var(--muted);font-size:11px}
.date-filter-v90 input{border:0;background:transparent;color:var(--ink);font:inherit;min-height:25px;outline:none}
.clear-filter-v90{font-size:11px!important;padding:7px 9px!important}
@media(max-width:700px){.date-filter-v90{flex:1 1 calc(50% - 7px)}.date-filter-v90 input{width:100%;min-width:0}.clear-filter-v90{flex:1 1 100%!important}}
</style>`)
    .replace("</body>", `<script>
(function(){
function tanggalV90(v){var s=String(v||'').trim(),m=s.match(/^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})/);if(m)return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));var d=new Date(s);return isNaN(d.getTime())?null:d}
function refreshV90(){var f=document.getElementById('filterStatus');if(!f)return;var old=f.value,seen={};semuaData.forEach(function(d){var t=String(d.temuan||'').trim();if(t)seen[t]=1});f.innerHTML='<option value="">Semua Temuan</option>';Object.keys(seen).sort(function(a,b){return a.localeCompare(b,'id')}).forEach(function(t){var o=document.createElement('option');o.value=t;o.textContent=t;f.appendChild(o)});if(seen[old])f.value=old}
window.dataTerfilter=function(estates){var e=document.getElementById('filterEstate').value,dv=document.getElementById('filterDivisi').value,t=document.getElementById('filterStatus').value,a=document.getElementById('filterTanggalAwal').value,z=document.getElementById('filterTanggalAkhir').value;var da=a?new Date(a+'T00:00:00'):null,dz=z?new Date(z+'T23:59:59'):null;return semuaData.filter(function(d){if(Array.isArray(estates)?estates.indexOf(d.estate)<0:e&&d.estate!==e)return false;if(dv&&d.divisi!==dv)return false;if(t&&String(d.temuan||'').toLowerCase()!==t.toLowerCase())return false;var x=tanggalV90(d.tanggal);if(da&&(!x||x<da))return false;if(dz&&(!x||x>dz))return false;return true})};
function renderV90(){renderKPI();gambarTitikSaja();renderLegenda();renderTabel()}
var lama=window.renderSemua;window.renderSemua=function(){refreshV90();return lama.apply(this,arguments)};
['filterTanggalAwal','filterTanggalAkhir'].forEach(function(id){var n=document.getElementById(id);if(n)n.addEventListener('change',renderV90)});
var r=document.getElementById('resetTanggalV90');if(r)r.onclick=function(){document.getElementById('filterTanggalAwal').value='';document.getElementById('filterTanggalAkhir').value='';renderV90()};
})();
</script></body>`);
}
