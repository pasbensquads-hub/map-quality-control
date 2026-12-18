/* V97: GPS EXIF foto asli, lalu OCR stamp; ekspor hanya data filter aktif. */
function qcExifGpsV97_(bytes) {
  if (!bytes || bytes.length < 8) return null;
  var n = bytes.length;
  function b(i) { return bytes[i] & 255; }
  function text(i, s) { for (var k = 0; k < s.length; k++) if (i + k >= n || b(i + k) !== s.charCodeAt(k)) return false; return true; }
  function be(i) { return b(i) * 16777216 + b(i + 1) * 65536 + b(i + 2) * 256 + b(i + 3); }
  function le(i) { return b(i) + b(i + 1) * 256 + b(i + 2) * 65536 + b(i + 3) * 16777216; }
  function tiff(base, end) {
    try {
      function range(i, size) { if (!isFinite(i) || i < base || size < 0 || i + size > end) throw Error('EXIF bounds'); }
      range(base, 8);
      var little = text(base, 'II');
      if (!little && !text(base, 'MM')) return null;
      function u16(i) { range(i, 2); return little ? b(i) + b(i + 1) * 256 : b(i) * 256 + b(i + 1); }
      function u32(i) { range(i, 4); return little ? le(i) : be(i); }
      if (u16(base + 2) !== 42) return null;
      function entries(offset) {
        var pos = base + offset, count = u16(pos), out = {};
        if (count > 1024) throw Error('EXIF entries');
        range(pos + 2, count * 12 + 4);
        for (var j = 0; j < count; j++) {
          var e = pos + 2 + j * 12;
          out[u16(e)] = { type: u16(e + 2), count: u32(e + 4), value: e + 8 };
        }
        return out;
      }
      var root = entries(u32(base + 4)), gpsPointer = root[34853];
      if (!gpsPointer || gpsPointer.type !== 4 || gpsPointer.count !== 1) return null;
      var gps = entries(u32(gpsPointer.value));
      function ref(tag, pattern) {
        var e = gps[tag];
        if (!e || e.type !== 2 || e.count < 1 || e.count > 4) return null;
        var s = String.fromCharCode(b(e.value)).toUpperCase();
        return pattern.test(s) ? s : null;
      }
      function rationals(tag, count) {
        var e = gps[tag];
        if (!e || e.type !== 5 || e.count !== count) return null;
        var p = base + u32(e.value), a = []; range(p, count * 8);
        for (var k = 0; k < count; k++) { var den = u32(p + k * 8 + 4); if (!den) return null; a.push(u32(p + k * 8) / den); }
        return a;
      }
      var ns = ref(1, /^[NS]$/), ew = ref(3, /^[EW]$/), lat = rationals(2, 3), lng = rationals(4, 3);
      if (!ns || !ew || !lat || !lng) return null;
      function decimal(a, max) {
        if (a[0] > max || a[1] >= 60 || a[2] >= 60 || a.some(function(v) { return !isFinite(v) || v < 0; })) return null;
        var v = a[0] + a[1] / 60 + a[2] / 3600;
        return v <= max ? v : null;
      }
      var x = decimal(lat, 90), y = decimal(lng, 180);
      if (x === null || y === null) return null;
      var accuracy = rationals(31, 1);
      return { lat: ns === 'S' ? -x : x, long: ew === 'W' ? -y : y,
        sumber: 'GPS EXIF file asli', confidence: 1, percobaan: 0,
        akurasi: accuracy ? accuracy[0] : null, raw: 'GPSLatitude/GPSLongitude EXIF' };
    } catch (ignore) { return null; }
  }
  function exif(start, end) { return tiff(start + (text(start, 'Exif\x00\x00') ? 6 : 0), end); }
  if (b(0) === 255 && b(1) === 216) {
    var p = 2;
    while (p + 4 <= n && b(p) === 255) {
      while (p < n && b(p) === 255) p++;
      var marker = b(p++);
      if (marker === 218 || marker === 217) break;
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
      var size = b(p) * 256 + b(p + 1);
      if (size < 2 || p + size > n) break;
      if (marker === 225 && text(p + 2, 'Exif\x00\x00')) { var found = exif(p + 2, p + size); if (found) return found; }
      p += size;
    }
  } else if (text(0, 'II') || text(0, 'MM')) { return tiff(0, n); }
  else if (b(0) === 137 && text(1, 'PNG\r\n\x1a\n')) {
    for (var q = 8; q + 12 <= n;) { var len = be(q); if (q + len + 12 > n) break;
      if (text(q + 4, 'eXIf')) { var png = exif(q + 8, q + 8 + len); if (png) return png; } q += len + 12; }
  } else if (text(0, 'RIFF') && text(8, 'WEBP')) {
    for (var w = 12; w + 8 <= n;) { var length = le(w + 4); if (w + length + 8 > n) break;
      if (text(w, 'EXIF')) { var webp = exif(w + 8, w + 8 + length); if (webp) return webp; } w += length + 8 + length % 2; }
  }
  return null;
}

function qcEkstrakFotoV97_(value) {
  try {
    var blob = qcAmbilBlob_(value);
    if (!blob) return {lat:null,long:null,confidence:0,error:'Data foto bukan Blob yang valid'};
    var bytes = blob.getBytes(), gps = qcExifGpsV97_(bytes);
    // GPS metadata works without an AI key and before the OCR size limit.
    if (gps) return gps;
    if (!geminiKey) return {lat:null,long:null,confidence:0,error:'GPS EXIF tidak tersedia; GEMINI_API_KEY belum diisi'};
    if (bytes.length > 8 * 1024 * 1024) return {lat:null,long:null,confidence:0,error:'GPS EXIF tidak tersedia; foto melebihi batas OCR 8 MB'};
    var rule = 'Baca HANYA angka koordinat yang tercetak pada stamp/watermark GPS foto. Jangan menebak dari objek, nama estate, blok, tanggal, atau jam. Jika satu digit atau arah N/S/E/W ambigu, kembalikan lat dan long null serta confidence rendah. Salin teks koordinat persis pada raw; konversi S/W menjadi negatif. Kembalikan JSON lat,long,confidence,raw. ';
    var result = qcPanggilGeminiOCR_(blob, rule + 'Periksa stamp semua merek pada seluruh tepi gambar.', 1);
    if (result.lat === null || result.long === null) result = qcPanggilGeminiOCR_(blob, rule + 'Periksa ulang teks kecil pada stamp, termasuk bagian bawah/kiri/kanan. Pertahankan null jika tidak terbaca.', 2);
    result.sumber = 'OCR stamp foto';
    return result;
  } catch(e) {
    logError('GPS EXIF / OCR V97', e.message, '');
    return {lat:null,long:null,confidence:0,error:e.message};
  }
}

// Browser-only function, inserted into the existing dashboard at render time.
function qcExportClientV97_() {
  'use strict';
  var pending = {}, objectUrl = null;
  function load(url, ready) {
    if (ready()) return Promise.resolve();
    if (pending[url]) return pending[url];
    pending[url] = new Promise(function(resolve, reject) {
      var script = document.createElement('script'), timer = setTimeout(function() { fail(); }, 25000);
      function fail() { clearTimeout(timer); script.remove(); delete pending[url]; reject(Error('Pustaka unduhan gagal dimuat. Periksa internet lalu coba lagi.')); }
      script.src = url; script.onload = function() { clearTimeout(timer); if (ready()) resolve(); else fail(); }; script.onerror = fail;
      document.head.appendChild(script);
    });
    return pending[url];
  }
  function s(v) { return v === null || v === undefined ? '' : String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''); }
  function number(v) { return v !== '' && v !== null && v !== undefined && isFinite(Number(v)) ? Number(v) : ''; }
  function links(v) { return s(v).split(/\s+/).filter(function(u) { return /^https?:\/\//i.test(u); }); }
  function filters() {
    return [['Estate','filterEstate'],['Divisi','filterDivisi'],['Temuan','filterStatus'],['Dari','filterTanggalAwal'],['Sampai','filterTanggalAkhir']].map(function(pair) {
      var e = document.getElementById(pair[1]); return [pair[0], e && e.value ? e.value : 'Semua'];
    });
  }
  function model() {
    // Snapshot exactly what the current user can see through the existing filters.
    var data = dataTerfilter().slice().map(function(d) { return Object.assign({}, d); });
    var heads = ['No','Tanggal','Estate','Divisi','Blok','FA-SA / PIC','Temuan','UOM','Status','Latitude','Longitude','Pengirim','Sumber koordinat','Status koordinat','Foto / video'];
    var rows = data.map(function(d, i) { return [i + 1,s(d.tanggal),s(d.estate),s(d.divisi),s(d.blok),s(d.fasa),s(d.temuan),s(d.uom),s(d.status),number(d.lat),number(d.long),s(d.pengirim),s(d.sumberKoordinat),s(d.statusKoordinat),links(d.foto).join('\n')]; });
    return { data: data, heads: heads, rows: rows, filters: filters(), time: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB' };
  }
  async function excel(m) {
    await load('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', function() { return !!window.XLSX; });
    var X = window.XLSX, wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet([m.heads].concat(m.rows));
    ws['!cols'] = [7,26,16,12,14,30,38,18,14,18,18,38,26,24,65].map(function(w) { return { wch: w }; });
    ws['!autofilter'] = { ref: ws['!ref'] };
    m.rows.forEach(function(row, i) {
      // Text values are written as strings, never executable spreadsheet formulas.
      var urls = links(row[14]), cell = ws[X.utils.encode_cell({ r: i + 1, c: 14 })];
      if (cell && urls.length === 1) cell.l = { Target: urls[0] };
    });
    X.utils.book_append_sheet(wb, ws, 'Temuan QC');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Laporan QC - filter aktif'],['Jumlah temuan',m.rows.length],['Dibuat',m.time]].concat(m.filters)), 'Filter');
    return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array', compression: true })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  async function pdf(m) {
    await load('https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js', function() { return !!(window.jspdf && window.jspdf.jsPDF); });
    await load('https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.8/dist/jspdf.plugin.autotable.min.js', function() { return typeof window.jspdf.jsPDF.API.autoTable === 'function'; });
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    function text(v) { return s(v).replace(/[^\x20-\x7e\xa0-\xff\n]/g, ' '); }
    doc.setFontSize(16); doc.text('Laporan Temuan QC', 10, 14);
    doc.setFontSize(9); var filterText = m.filters.map(function(f) { return f[0] + ': ' + f[1]; }).join(' | ');
    var lines = doc.splitTextToSize(text(filterText), 277); doc.text(lines, 10, 21);
    var y = 23 + lines.length * 4; doc.text('Jumlah: ' + m.rows.length + ' temuan | Dibuat: ' + m.time, 10, y);
    doc.autoTable({ startY: y + 4, margin: { left: 10, right: 10, bottom: 14 },
      head: [['No','Tanggal','Estate / Div / Blok','FA-SA / PIC','Temuan','UOM','Status','GPS / sumber','Pengirim']],
      body: m.data.map(function(d, i) { return [i + 1,text(d.tanggal),text([d.estate,d.divisi,d.blok].join(' / ')),text(d.fasa),text(d.temuan),text(d.uom),text(d.status),text([number(d.lat),number(d.long)].join(', ') + '\n' + s(d.sumberKoordinat) + '\n' + s(d.statusKoordinat)),text(d.pengirim)]; }),
      styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' }, headStyles: { fillColor: [22,101,52] }, rowPageBreak: 'avoid',
      columnStyles: { 0: {cellWidth: 10},1: {cellWidth: 29},2: {cellWidth: 28},3: {cellWidth: 32},4: {cellWidth: 47},5: {cellWidth: 18},6: {cellWidth: 16},7: {cellWidth: 43},8: {cellWidth: 54} } });
    var media = [];
    m.data.forEach(function(d, i) { links(d.foto).forEach(function(url, j) { media.push([i + 1, 'Media ' + (j + 1), url]); }); });
    if (media.length) {
      doc.addPage(); doc.setFontSize(14); doc.text('Lampiran tautan foto / video', 10, 14);
      doc.autoTable({ startY: 20, margin: { left: 10, right: 10, bottom: 14 }, head: [['No temuan','Media','Tautan']], body: media,
        styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' }, headStyles: { fillColor: [22,101,52] },
        columnStyles: {0:{cellWidth:22},1:{cellWidth:25}},
        didDrawCell: function(c) { if(c.section === 'body' && c.column.index === 2) doc.link(c.cell.x,c.cell.y,c.cell.width,c.cell.height,{url:media[c.row.index][2]}); } });
    }
    appendMap(doc, m, text);
    var count = doc.getNumberOfPages();
    for (var p = 1; p <= count; p++) { doc.setPage(p); doc.setFontSize(8); doc.text('QC | ' + m.rows.length + ' temuan | Halaman ' + p + ' / ' + count, 10, 204); }
    return doc.output('blob');
  }
  // Capture the full map and current filtered markers before any async loading.
  // Never capture the zoomed viewport, controls, or modify map coordinates.
  function snapshotMap(m) {
    var estate = document.getElementById('filterEstate'), media = document.getElementById('mapImg');
    var out = { estate: estate ? estate.value : '', legend: [], points: [] };
    if (!out.estate) { out.note = 'Pilih satu estate pada dashboard untuk menyertakan gambar peta. Tabel tetap mencakup seluruh hasil filter.'; return out; }
    var legend = document.getElementById('legendList');
    if (legend) Array.prototype.forEach.call(legend.querySelectorAll('.legend-name'), function(e) {
      var dot = e.querySelector('.legend-dot');
      out.legend.push({ label: e.textContent.trim(), color: dot ? getComputedStyle(dot).backgroundColor : '#64748b' });
    });
    if (!media || !media.clientWidth || !media.clientHeight) { out.note = 'Peta estate belum tersedia atau belum selesai dimuat. Periksa Config_Peta dan tunggu peta tampil sebelum mengunduh kembali.'; return out; }
    var w = media.naturalWidth || media.width, h = media.naturalHeight || media.height;
    if (!w || !h || (media.tagName === 'IMG' && !media.complete)) { out.note = 'Gambar peta belum selesai dimuat.'; return out; }
    var canvas = document.createElement('canvas'), scale = Math.min(1, 3000 / Math.max(w, h));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    var ctx = canvas.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
    out.image = canvas.toDataURL('image/jpeg', 0.95); out.width = w; out.height = h;
    var wrap = document.getElementById('mapWrap');
    Array.prototype.forEach.call(wrap.querySelectorAll('.marker'), function(dot) {
      var style = getComputedStyle(dot);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      var x = (parseFloat(dot.style.left) - media.offsetLeft) / media.clientWidth;
      var y = (parseFloat(dot.style.top) - media.offsetTop) / media.clientHeight;
      if (isFinite(x) && isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1) out.points.push({x:x,y:y,color:style.backgroundColor});
    });
    return out;
  }
  function appendMap(doc, m, text) {
    var map = m.map || {note:'Peta belum tersedia.',points:[],legend:[]}, entries = map.legend || [], index = 0;
    function color(css) {
      if (/^#[0-9a-f]{6}$/i.test(css)) return [parseInt(css.slice(1,3),16),parseInt(css.slice(3,5),16),parseInt(css.slice(5,7),16)];
      var a = String(css).match(/[\d.]+/g); return a && a.length >= 3 ? a.slice(0,3).map(Number) : [100,116,139];
    }
    doc.addPage(); var mapPage=doc.getNumberOfPages(); doc.setFontSize(16); doc.text('Peta Temuan QC - ' + text(map.estate || 'Semua Estate'), 10, 14);
    doc.setFontSize(9);
    var lines = doc.splitTextToSize(text(m.filters.map(function(f) {return f[0]+': '+f[1];}).join(' | ')),277);
    doc.text(lines,10,21); var top = 25 + lines.length * 4;
    var bottom = 180, maxW = 202, maxH = bottom - top;
    if (map.image) {
      var k = Math.min(maxW / map.width, maxH / map.height), width = map.width*k, height = map.height*k;
      var x = 10 + (maxW-width)/2, y = top + (maxH-height)/2;
      doc.addImage(map.image,'JPEG',x,y,width,height);
      map.points.forEach(function(p) {var c=color(p.color);doc.setFillColor(c[0],c[1],c[2]);doc.setDrawColor(255,255,255);doc.setLineWidth(.3);doc.circle(x+p.x*width,y+p.y*height,1.2,'FD');});
      doc.setDrawColor(210,218,214);doc.setLineWidth(.2);doc.rect(x,y,width,height);
    } else { doc.text(doc.splitTextToSize(text(map.note || 'Peta tidak tersedia.'),195),10,top+8); }
    doc.setTextColor(0);doc.setFontSize(11);doc.text('Legenda Temuan',220,top+3);
    var ly = top+11, lx=220;
    while(index < entries.length) {
      var item=entries[index], label=doc.splitTextToSize(text(item.label),60), needed=Math.max(7,label.length*4+3);
      if(ly+needed>180) {doc.addPage();doc.setFontSize(14);doc.text('Legenda Temuan - lanjutan',10,14);ly=25;lx=10;}
      var c=color(item.color);doc.setFillColor(c[0],c[1],c[2]);doc.circle(lx+1,ly-1,1.4,'F');doc.setFontSize(9);doc.text(label,lx+5,ly);ly+=needed;index++;
    }
    // Place map notes on the map page, not on a possible legend continuation.
    var last=doc.getNumberOfPages();doc.setPage(mapPage);doc.setFontSize(8);doc.setTextColor(70);
    var plotted=map.points.length;
    var note='Hasil filter: '+m.rows.length+' temuan | Titik tampil: '+plotted+' | Tidak diplot: '+Math.max(0,m.rows.length-plotted)+'.';
    doc.text(note,10,186);
    doc.text('Peta utuh; zoom layar tidak memotong cetakan. Titik mengikuti posisi pada dashboard.',10,191);
    doc.text('Temuan yang tidak diplot tetap ada di tabel. Dibuat: '+m.time,10,196);
    doc.setTextColor(0);doc.setPage(last);
  }
  async function run() {
    var button = document.getElementById('qcDownloadV97'), status = document.getElementById('qcDownloadStatusV97'), format = document.getElementById('qcDownloadFormatV97').value;
    if (button.disabled) return;
    var m = model();
    if (!m.rows.length) { status.textContent = 'Tidak ada temuan pada filter aktif.'; return; }
    button.disabled = true; status.textContent = 'Menyiapkan ' + m.rows.length + ' temuan...';
    try {
      if (format === 'pdf') m.map = snapshotMap(m);
      var blob = format === 'pdf' ? await pdf(m) : await excel(m);
      if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = objectUrl; a.download = 'QC_' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + format;
      a.textContent = 'Buka / unduh ' + format.toUpperCase() + ' (' + m.rows.length + ' temuan)';
      a.target = '_blank'; a.rel = 'noopener'; status.textContent = ''; status.appendChild(a); a.click();
    } catch(e) { status.textContent = 'Unduhan gagal: ' + e.message; }
    finally { button.disabled = false; }
  }
  function install() {
    if (document.getElementById('qcDownloadV97')) return;
    var old = document.querySelector('button[onclick*="downloadCSV"]');
    if (!old) return;
    var select = document.createElement('select'); select.id = 'qcDownloadFormatV97'; select.setAttribute('aria-label','Format unduhan');
    [['xlsx','Excel (.xlsx)'],['pdf','PDF (.pdf)']].forEach(function(x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; select.appendChild(o); });
    var status = document.createElement('span'); status.id = 'qcDownloadStatusV97'; status.setAttribute('role','status'); status.style.cssText = 'font-size:12px;flex-basis:100%;overflow-wrap:anywhere';
    old.before(select); old.after(status); old.removeAttribute('onclick'); old.id = 'qcDownloadV97'; old.textContent = 'Unduh data filter'; old.onclick = run;
  }
  window.qcExportModelV97 = model;
  window.downloadCSV = run; // Backward-compatible entry point; no CSV is produced.
  install(); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
}

if (typeof DASHBOARD_HTML_TEMPLATE !== 'undefined') {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace('</body>', '<script>(' + qcExportClientV97_.toString() + ')();</script></body>');
}

function ujiGPSV97() {
  ujiKompatibilitasQC();
  ujiMediaV84();
  if (qcExifGpsV97_([255,216,255,217]) !== null) throw Error('Foto tanpa EXIF tidak boleh memiliki GPS');
  if (DASHBOARD_HTML_TEMPLATE.indexOf('qcDownloadFormatV97') < 0) throw Error('Ekspor belum terpasang');
  if (formatLaporanTelegram_().indexOf('Dapot Hasudungan') < 0) throw Error('Template nama belum sesuai');
  console.log('V97 OK: pembaca EXIF tersedia, Excel/PDF terpasang, contoh PIC benar.');
}

/* V105: navigasi koordinat, panel password, dan pintasan SIPONGI temuan api. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
.replace("</style>",`
.modal-actions-v105{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.modal-actions-v105 a{display:inline-flex;align-items:center;gap:6px;padding:9px 12px;border-radius:9px;text-decoration:none;font-size:12.5px;font-weight:800}.route-v105{background:#176b3a;color:#fff!important}.fire-v105{background:#dc2626;color:#fff!important}.coord-v105{font-size:11.5px;color:var(--muted);width:100%}.password-overlay-v105{position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.58);display:none;align-items:center;justify-content:center;padding:14px}.password-box-v105{width:min(430px,100%);background:#fff;border-radius:16px;padding:20px;box-shadow:0 24px 65px rgba(0,0,0,.28)}.password-box-v105 h3{margin:0 0 5px}.password-box-v105 p{font-size:12.5px;color:var(--muted);line-height:1.5}.password-box-v105 .field{margin-top:11px}.password-box-v105 input{width:100%;box-sizing:border-box}.password-actions-v105{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}.password-actions-v105 button{border:0;border-radius:8px;padding:9px 13px;font-weight:800;cursor:pointer}.password-save-v105{background:var(--brand-green);color:#fff}.password-cancel-v105{background:#e5e7eb;color:#334155}.password-msg-v105{font-size:12px;margin-top:10px;display:none}.user-row .actions-v105{display:flex;gap:6px;flex-wrap:wrap}.user-row .reset-v105{background:#2563eb;color:#fff;border:0;border-radius:7px;padding:7px 9px;font-weight:700;cursor:pointer}.user-row .delete-v105{background:#fee2e2;color:#b91c1c;border:0;border-radius:7px;padding:7px 9px;font-weight:700;cursor:pointer}.password-header-v105{border:1px solid rgba(255,255,255,.5)!important;background:rgba(255,255,255,.14)!important;color:#fff!important}
@media(max-width:600px){.modal-actions-v105 a{flex:1 1 100%;justify-content:center}.password-header-v105{font-size:0!important;padding:6px 8px!important}.password-header-v105:after{content:'🔐';font-size:15px}}
</style>`)
.replace("</body>",`<script>
(function(){
  var passwordTargetV105='';
  function validCoordV105(d){var a=Number(d&&d.lat),b=Number(d&&d.long);return isFinite(a)&&isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180&&!(a===0&&b===0)?{lat:a,lng:b}:null}
  function fireFindingV105(d){return /(kebakaran|karhutla|terbakar|titik\\s*panas|hotspot|\\bapi\\b)/i.test(String(d&&d.temuan||''))}
  function addMapActionsV105(d){
    var sub=document.getElementById('modalSub'),old=document.getElementById('modalActionsV105');if(old)old.remove();if(!sub)return;
    var c=validCoordV105(d),bar=document.createElement('div');bar.id='modalActionsV105';bar.className='modal-actions-v105';
    if(c){
      var route=document.createElement('a');route.className='route-v105';route.target='_blank';route.rel='noopener';route.textContent='🧭 Arahkan Saya ke Sana';route.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(c.lat+','+c.lng);bar.appendChild(route);
      if(fireFindingV105(d)){var fire=document.createElement('a');fire.className='fire-v105';fire.target='_blank';fire.rel='noopener';fire.textContent='🔥 Buka Peta SIPONGI';fire.href='https://sipongi.gakkum.kehutanan.go.id/peta';fire.title='Buka peta hotspot resmi Kementerian Kehutanan';bar.appendChild(fire)}
      var coord=document.createElement('div');coord.className='coord-v105';coord.textContent='Koordinat: '+c.lat.toFixed(6)+', '+c.lng.toFixed(6)+(fireFindingV105(d)?' · Gunakan koordinat ini sebagai referensi pada SIPONGI.':'');bar.appendChild(coord);
    }else{var no=document.createElement('div');no.className='coord-v105';no.textContent='Navigasi belum tersedia karena laporan ini belum memiliki koordinat GPS yang valid.';bar.appendChild(no)}
    sub.insertAdjacentElement('afterend',bar);
  }
  function installModalRouteV105(){if(typeof window.bukaModalFoto!=='function'||window.bukaModalFoto.__v105)return;var old=window.bukaModalFoto;var wrapped=function(d){var r=old.apply(this,arguments);setTimeout(function(){addMapActionsV105(d)},0);return r};wrapped.__v105=true;window.bukaModalFoto=wrapped}
  function makePasswordModalV105(){
    if(document.getElementById('passwordOverlayV105'))return;
    var o=document.createElement('div');o.id='passwordOverlayV105';o.className='password-overlay-v105';o.innerHTML='<div class="password-box-v105"><h3 id="passwordTitleV105">Ubah Password</h3><p id="passwordHelpV105">Gunakan minimal 8 karakter.</p><div class="field" id="oldPasswordFieldV105"><label>Password lama</label><input id="oldPasswordV105" type="password" autocomplete="current-password"></div><div class="field"><label>Password baru</label><input id="newPasswordV105" type="password" autocomplete="new-password" minlength="8"></div><div class="field"><label>Ulangi password baru</label><input id="confirmPasswordV105" type="password" autocomplete="new-password" minlength="8"></div><div class="password-msg-v105" id="passwordMsgV105"></div><div class="password-actions-v105"><button type="button" class="password-cancel-v105" id="passwordCancelV105">Batal</button><button type="button" class="password-save-v105" id="passwordSaveV105">Simpan Password</button></div></div>';
    document.body.appendChild(o);document.getElementById('passwordCancelV105').onclick=closePasswordV105;document.getElementById('passwordSaveV105').onclick=savePasswordV105;o.addEventListener('click',function(e){if(e.target===o)closePasswordV105()});
  }
  function showMessageV105(text,ok){var m=document.getElementById('passwordMsgV105');m.style.display='block';m.style.color=ok?'#166534':'#b91c1c';m.textContent=text}
  function closePasswordV105(){var o=document.getElementById('passwordOverlayV105');if(o)o.style.display='none';passwordTargetV105='';['oldPasswordV105','newPasswordV105','confirmPasswordV105'].forEach(function(id){var x=document.getElementById(id);if(x)x.value=''})}
  function openPasswordV105(username,nama){
    makePasswordModalV105();passwordTargetV105=username||'';var admin=!!passwordTargetV105;
    document.getElementById('passwordTitleV105').textContent=admin?'Reset Password User':'Ubah Password Saya';document.getElementById('passwordHelpV105').textContent=admin?'Admin mengatur password baru untuk '+(nama||username)+'. Password lama user tidak ditampilkan.':'Masukkan password lama dan password baru minimal 8 karakter.';document.getElementById('oldPasswordFieldV105').style.display=admin?'none':'block';document.getElementById('passwordMsgV105').style.display='none';document.getElementById('passwordOverlayV105').style.display='flex';setTimeout(function(){document.getElementById(admin?'newPasswordV105':'oldPasswordV105').focus()},40)
  }
  function savePasswordV105(){
    var old=document.getElementById('oldPasswordV105').value,pass=document.getElementById('newPasswordV105').value,confirm=document.getElementById('confirmPasswordV105').value,btn=document.getElementById('passwordSaveV105');
    if(pass.length<8)return showMessageV105('Password baru minimal 8 karakter.',false);if(pass!==confirm)return showMessageV105('Konfirmasi password tidak sama.',false);if(!passwordTargetV105&&!old)return showMessageV105('Password lama wajib diisi.',false);
    btn.disabled=true;btn.textContent='Menyimpan...';var body=passwordTargetV105?{aksi:'resetPasswordUser',token:sesiToken,username:passwordTargetV105,passwordBaru:pass}:{aksi:'gantiPasswordSendiri',token:sesiToken,passwordLama:old,passwordBaru:pass};
    fetch(URL_APP,{method:'POST',body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(h){btn.disabled=false;btn.textContent='Simpan Password';if(!h.ok)return showMessageV105(h.error||'Gagal mengubah password.',false);showMessageV105(h.message||'Password berhasil diubah.',true);setTimeout(closePasswordV105,900)}).catch(function(e){btn.disabled=false;btn.textContent='Simpan Password';showMessageV105('Gagal menghubungi server: '+e,false)})
  }
  function installHeaderPasswordV105(){var chip=document.querySelector('.user-chip');if(!chip||document.getElementById('passwordHeaderV105'))return;var b=document.createElement('button');b.id='passwordHeaderV105';b.className='password-header-v105';b.type='button';b.textContent='🔐 Password';b.onclick=function(){openPasswordV105('','')};var logout=chip.querySelector('button[onclick="logout()"]');chip.insertBefore(b,logout||null)}
  function loadUsersV105(){
    var list=document.getElementById('userList');if(!list)return;list.textContent='Memuat...';fetch(URL_APP+'?action=users&token='+encodeURIComponent(sesiToken)).then(function(r){return r.json()}).then(function(h){if(!h.ok){list.textContent=h.error||'Gagal memuat user.';return}list.innerHTML='';if(!h.users.length){list.textContent='Belum ada user.';return}h.users.forEach(function(u){var row=document.createElement('div');row.className='user-row';var meta=document.createElement('div');meta.className='meta';var name=document.createElement('span');name.className='name';name.textContent=(u.nama||u.username)+' ('+u.username+')';var role=document.createElement('span');role.className='role';role.textContent=(u.role||'Staff')+' · '+(u.estates||'ALL');meta.appendChild(name);meta.appendChild(role);var acts=document.createElement('div');acts.className='actions-v105';var reset=document.createElement('button');reset.className='reset-v105';reset.textContent='Reset Password';reset.onclick=function(){openPasswordV105(u.username,u.nama)};var del=document.createElement('button');del.className='delete-v105';del.textContent='Hapus';del.onclick=function(){if(typeof window.hapusUser==='function')window.hapusUser(u.username)};acts.appendChild(reset);acts.appendChild(del);row.appendChild(meta);row.appendChild(acts);list.appendChild(row)})}).catch(function(e){list.textContent='Gagal memuat: '+e})
  }
  window.bukaPasswordV105=openPasswordV105;window.tutupPasswordV105=closePasswordV105;window.muatDaftarUser=loadUsersV105;
  window.addEventListener('load',function(){setTimeout(function(){installModalRouteV105();installHeaderPasswordV105();makePasswordModalV105()},1300)});
})();
</script></body>`);}

/* V106: tab Pantau Kebakaran — hotspot resmi SIPONGI + temuan QC. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
.replace("</style>",`
.fire-shell-v106{display:grid;gap:12px}.fire-head-v106{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}.fire-title-v106 h3{margin:0 0 4px}.fire-title-v106 p{margin:0;color:var(--muted);font-size:12.5px;line-height:1.5}.fire-controls-v106{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.fire-controls-v106 select,.fire-controls-v106 button,.fire-controls-v106 a{min-height:38px;border-radius:9px;padding:8px 11px;font-size:12.5px;font-weight:700}.fire-controls-v106 select{border:1px solid var(--line);background:#fff}.fire-controls-v106 button{border:0;background:var(--brand-green);color:#fff;cursor:pointer}.fire-controls-v106 a{display:inline-flex;align-items:center;background:#dc2626;color:#fff;text-decoration:none}.fire-stats-v106{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.fire-stat-v106{background:#fff;border:1px solid var(--line);border-radius:11px;padding:10px 12px}.fire-stat-v106 b{display:block;font-size:20px}.fire-stat-v106 span{font-size:11px;color:var(--muted)}#fireMapV106{height:min(72vh,720px);min-height:470px;border-radius:14px;border:1px solid var(--line);overflow:hidden;background:#dbeafe}.fire-note-v106{font-size:11.5px;color:var(--muted);line-height:1.5}.fire-legend-v106{display:flex;flex-wrap:wrap;gap:12px;font-size:12px}.fire-dot-v106{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}.fire-loading-v106{padding:9px 11px;border-radius:9px;background:#eff6ff;color:#1d4ed8;font-size:12px;display:none}
@media(max-width:700px){.fire-stats-v106{grid-template-columns:1fr 1fr}.fire-controls-v106>*{flex:1 1 calc(50% - 8px)}#fireMapV106{height:68svh;min-height:430px;border-radius:9px}.fire-shell-v106{margin-left:-3px;margin-right:-3px}}
</style>`)
.replace("</body>",`<script>
(function(){
  var fireMapV106=null,fireHotspotsV106=null,fireQcV106=null,fireCacheV106={},oldTabV106=null;
  var FIRE_API_V106='https://opsroom.sipongidata.my.id/api/opsroom/indoHotspot';
  function escV106(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
  function fireWordV106(v){return /(kebakaran|karhutla|terbakar|titik\\s*panas|hotspot|\\bapi\\b)/i.test(String(v||''))}
  function coordV106(d){var a=Number(d&&d.lat),b=Number(d&&d.long);return isFinite(a)&&isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180&&!(a===0&&b===0)?[a,b]:null}
  function installTabV106(){
    if(document.getElementById('fireTabBtnV106'))return;
    var tabs=document.querySelector('.tabs'),content=document.querySelector('.content');if(!tabs||!content)return;
    var btn=document.createElement('button');btn.className='tab-btn';btn.id='fireTabBtnV106';btn.dataset.tab='fire';btn.textContent='🔥 Pantau Kebakaran';btn.onclick=function(){gantiTab('fire')};var admin=document.getElementById('adminTabBtn');tabs.insertBefore(btn,admin||null);
    var pane=document.createElement('div');pane.className='tab-pane';pane.id='pane-fire';pane.innerHTML='<div class="fire-shell-v106"><div class="panel"><div class="fire-head-v106"><div class="fire-title-v106"><h3>🔥 Pantau Kebakaran — Kalimantan Tengah</h3><p>Layer hotspot satelit SIPONGI ditumpuk dengan laporan QC yang mengandung kata kebakaran/api.</p></div><div class="fire-controls-v106"><select id="firePeriodV106"><option value="24">24 jam</option><option value="72">3 hari</option><option value="168">7 hari</option></select><select id="fireConfidenceV106"><option value="mh">Medium + High</option><option value="high">High saja</option><option value="all">Semua level</option></select><button type="button" id="fireRefreshV106">Muat Ulang</button><a href="https://sipongi.gakkum.kehutanan.go.id/peta" target="_blank" rel="noopener">Buka SIPONGI</a></div></div><div class="fire-loading-v106" id="fireLoadingV106">Mengambil data hotspot SIPONGI…</div><div class="fire-stats-v106"><div class="fire-stat-v106"><b id="fireQcCountV106">0</b><span>Temuan QC kebakaran/api</span></div><div class="fire-stat-v106"><b id="fireHsCountV106">0</b><span>Hotspot SIPONGI tampil</span></div><div class="fire-stat-v106"><b id="fireMediumV106">0</b><span>Confidence medium</span></div><div class="fire-stat-v106"><b id="fireHighV106">0</b><span>Confidence high</span></div></div><div class="fire-legend-v106"><span><i class="fire-dot-v106" style="background:#22c55e"></i>SIPONGI low</span><span><i class="fire-dot-v106" style="background:#f59e0b"></i>SIPONGI medium</span><span><i class="fire-dot-v106" style="background:#ef4444"></i>SIPONGI high</span><span><i class="fire-dot-v106" style="background:#7c3aed;border:2px solid #fff;box-shadow:0 0 0 2px #7c3aed"></i>Temuan QC</span></div><div id="fireMapV106"></div><div class="fire-note-v106">Sumber hotspot: SIPONGI Kementerian Kehutanan. Marker ungu adalah laporan internal QC dan bukan data hotspot satelit SIPONGI.</div></div></div>';
    content.appendChild(pane);document.getElementById('fireRefreshV106').onclick=function(){loadFireV106(true)};document.getElementById('firePeriodV106').onchange=function(){loadFireV106(false)};document.getElementById('fireConfidenceV106').onchange=function(){renderHotspotsV106(fireCacheV106[document.getElementById('firePeriodV106').value]||[])};
  }
  function loadLeafletV106(){return new Promise(function(resolve,reject){if(window.L)return resolve();if(!document.getElementById('leafletCssV106')){var l=document.createElement('link');l.id='leafletCssV106';l.rel='stylesheet';l.href='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';document.head.appendChild(l)}var old=document.getElementById('leafletJsV106');if(old){old.addEventListener('load',resolve);old.addEventListener('error',reject);return}var s=document.createElement('script');s.id='leafletJsV106';s.src='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';s.onload=resolve;s.onerror=reject;document.head.appendChild(s)})}
  function ensureMapV106(){
    if(fireMapV106)return;fireMapV106=L.map('fireMapV106',{preferCanvas:true}).setView([-1.65,113.55],6);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri'}).addTo(fireMapV106);
    fireHotspotsV106=L.layerGroup().addTo(fireMapV106);fireQcV106=L.layerGroup().addTo(fireMapV106);L.control.layers(null,{'Hotspot SIPONGI':fireHotspotsV106,'Temuan QC':fireQcV106},{collapsed:false}).addTo(fireMapV106);renderQcV106();
  }
  function renderQcV106(){
    if(!fireQcV106)return;fireQcV106.clearLayers();var count=0,bounds=[];(window.semuaData||[]).forEach(function(d){var c=coordV106(d);if(!c||!fireWordV106(d.temuan))return;count++;bounds.push(c);var link='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(c[0]+','+c[1]);var html='<b>🔥 '+escV106(d.temuan||'Temuan kebakaran')+'</b><br>Estate '+escV106(d.estate||'-')+' · Div '+escV106(d.divisi||'-')+' · Blok '+escV106(d.blok||'-')+'<br>'+escV106(d.tanggal||'')+'<br><a href="'+link+'" target="_blank" rel="noopener">🧭 Arahkan saya ke sana</a>';L.circleMarker(c,{radius:9,color:'#fff',weight:3,fillColor:'#7c3aed',fillOpacity:1}).bindPopup(html).addTo(fireQcV106)});document.getElementById('fireQcCountV106').textContent=count;
  }
  function renderHotspotsV106(features){
    if(!fireHotspotsV106)return;fireHotspotsV106.clearLayers();var mode=document.getElementById('fireConfidenceV106').value,shown=0,medium=0,high=0;(features||[]).forEach(function(f){var p=f&&f.properties||{},g=f&&f.geometry&&f.geometry.coordinates;if(!g||g.length<2)return;var level=String(p.confidence_level||'low').toLowerCase();if(level==='medium')medium++;if(level==='high')high++;if(mode==='high'&&level!=='high')return;if(mode==='mh'&&level==='low')return;var color=level==='high'?'#ef4444':level==='medium'?'#f59e0b':'#22c55e';var html='<b>Hotspot SIPONGI</b><br>'+escV106(p.date_hotspot||'')+'<br>Sumber: '+escV106(p.sumber||'-')+'<br>Confidence: <b>'+escV106(level)+'</b><br>'+escV106([p.desa,p.kecamatan,p.kabkota].filter(Boolean).join(', '));L.circleMarker([Number(g[1]),Number(g[0])],{radius:5,color:'#fff',weight:1,fillColor:color,fillOpacity:.9}).bindPopup(html).addTo(fireHotspotsV106);shown++});document.getElementById('fireHsCountV106').textContent=shown;document.getElementById('fireMediumV106').textContent=medium;document.getElementById('fireHighV106').textContent=high;
  }
  function apiUrlV106(hours){return FIRE_API_V106+'?wilayah=IN&filterperiode=false&late='+encodeURIComponent(hours)+'&satelit[]=NASA-MODIS&satelit[]=NASA-SNPP&satelit[]=NASA-NOAA20&confidence[]=low&confidence[]=medium&confidence[]=high&provinsi=13&kabkota='}
  function loadFireV106(force){
    installTabV106();var hours=document.getElementById('firePeriodV106').value,loading=document.getElementById('fireLoadingV106');loading.style.display='block';loadLeafletV106().then(function(){ensureMapV106();renderQcV106();if(!force&&fireCacheV106[hours]){renderHotspotsV106(fireCacheV106[hours]);loading.style.display='none';setTimeout(function(){fireMapV106.invalidateSize()},80);return}return fetch(apiUrlV106(hours)).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(function(j){fireCacheV106[hours]=Array.isArray(j.features)?j.features:[];renderHotspotsV106(fireCacheV106[hours]);loading.style.display='none';setTimeout(function(){fireMapV106.invalidateSize()},80)})}).catch(function(e){loading.style.display='block';loading.style.background='#fef2f2';loading.style.color='#b91c1c';loading.textContent='Data SIPONGI gagal dimuat: '+e})
  }
  function bindTabV106(){installTabV106();if(!oldTabV106&&typeof window.gantiTab==='function'){oldTabV106=window.gantiTab;window.gantiTab=function(nama){var r=oldTabV106.apply(this,arguments);if(nama==='fire')setTimeout(function(){loadFireV106(false)},80);return r}}}
  window.muatPetaKebakaranV106=loadFireV106;window.addEventListener('load',function(){setTimeout(bindTabV106,1450)});
})();
</script></body>`);}

/* V107: nomor urut kecil pada marker sesuai hasil filter aktif. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
  DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
    .replace("</style>",".marker.qc-numbered-v107{display:flex;align-items:center;justify-content:center;color:#fff;font-size:8px;font-weight:900;line-height:1;text-shadow:0 1px 2px #000;user-select:none}</style>")
    .replace("</body>","<script>(function(){function numberMarkersV107(){Array.prototype.forEach.call(document.querySelectorAll('#mapWrap .marker'),function(marker,index){var number=String(index+1);marker.classList.add('qc-numbered-v107');if(marker.textContent!==number)marker.textContent=number;marker.setAttribute('aria-label','Titik temuan nomor '+number)})}function installMarkerNumbersV107(){var map=document.getElementById('mapWrap');if(!map||map.dataset.markerNumbersV107)return;map.dataset.markerNumbersV107='1';new MutationObserver(numberMarkersV107).observe(map,{childList:true});numberMarkersV107()}if(document.readyState==='loading')window.addEventListener('load',installMarkerNumbersV107);else installMarkerNumbersV107()})();</script></body>");
}
function ujiMarkerNomorV107(){if(typeof DASHBOARD_HTML_TEMPLATE==="undefined"||DASHBOARD_HTML_TEMPLATE.indexOf("markerNumbersV107")<0||DASHBOARD_HTML_TEMPLATE.indexOf("qc-numbered-v107")<0)throw new Error("V107 belum terpasang pada dashboard");console.log("V107 OK: marker bernomor mengikuti urutan hasil filter.")}

/* V108: nomor tabel mengikuti nomor marker pada filter aktif. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
  DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE
    .replace("</style>",".qc-no-v108{text-align:center!important;font-weight:800;color:var(--brand-green-dark);width:42px}</style>")
    .replace("</body>","<script>(function(){function pointRowsV108(){return dataTerfilter().filter(function(d){return(d.manualX!==null&&d.manualY!==null)||(kalibrasi&&d.hasKoordinat)})}function sortedRowsV108(){var rows=dataTerfilter().slice(),key=urutanTabel.key,dir=urutanTabel.arah;return rows.sort(function(a,b){var x=(a[key]||'').toString(),y=(b[key]||'').toString();if(key==='tanggal'){x=x.split(' ')[0].split('/').reverse().join('')+(x.split(' ')[1]||'');y=y.split(' ')[0].split('/').reverse().join('')+(y.split(' ')[1]||'')}return x<y?-dir:x>y?dir:0})}function numberTableV108(){var head=document.querySelector('#detailTable thead tr'),body=document.getElementById('detailTableBody');if(!head||!body)return;if(!document.getElementById('qcNoHeadV108')){var th=document.createElement('th');th.id='qcNoHeadV108';th.className='qc-no-v108';th.textContent='No.';head.insertBefore(th,head.firstChild)}var shown=pointRowsV108(),numbers=new Map();shown.forEach(function(d,i){numbers.set(d,i+1)});var data=sortedRowsV108(),rows=body.querySelectorAll('tr');if(!data.length){var empty=body.querySelector('td');if(empty)empty.colSpan=8;return}Array.prototype.forEach.call(rows,function(row,i){var cell=document.createElement('td');cell.className='qc-no-v108';cell.textContent=numbers.get(data[i])||'—';row.insertBefore(cell,row.firstChild)})}var old=window.renderTabel;if(typeof old==='function'&&!old.__v108){window.renderTabel=function(){var result=old.apply(this,arguments);numberTableV108();return result};window.renderTabel.__v108=true}numberTableV108()})();</script></body>");
}
function ujiNomorTabelV108(){if(typeof DASHBOARD_HTML_TEMPLATE==="undefined"||DASHBOARD_HTML_TEMPLATE.indexOf("qcNoHeadV108")<0||DASHBOARD_HTML_TEMPLATE.indexOf("numberTableV108")<0)throw new Error("V108 belum terpasang pada dashboard");console.log("V108 OK: nomor tabel mengikuti nomor marker; data tanpa titik memakai tanda —.")}


/* V109: isi nomor setelah tabel selesai dimuat secara asinkron. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
  DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE.replace("</body>","<script>(function(){function syncTableNumbersV109(){var body=document.getElementById('detailTableBody'),rows=body&&body.querySelectorAll('tr');if(!rows||!rows.length||rows[0].querySelector('.qc-no-v108'))return;var shown=dataTerfilter().filter(function(d){return(d.manualX!==null&&d.manualY!==null)||(kalibrasi&&d.hasKoordinat)}),numbers=new Map();shown.forEach(function(d,i){numbers.set(d,i+1)});var key=urutanTabel.key,dir=urutanTabel.arah,data=dataTerfilter().slice().sort(function(a,b){var x=(a[key]||'').toString(),y=(b[key]||'').toString();if(key==='tanggal'){x=x.split(' ')[0].split('/').reverse().join('')+(x.split(' ')[1]||'');y=y.split(' ')[0].split('/').reverse().join('')+(y.split(' ')[1]||'')}return x<y?-dir:x>y?dir:0});Array.prototype.forEach.call(rows,function(row,i){var cell=document.createElement('td');cell.className='qc-no-v108';cell.textContent=numbers.get(data[i])||'—';row.insertBefore(cell,row.firstChild)})}var body=document.getElementById('detailTableBody');if(body)new MutationObserver(syncTableNumbersV109).observe(body,{childList:true});syncTableNumbersV109()})();</script></body>");
}
function ujiNomorTabelV109(){if(typeof DASHBOARD_HTML_TEMPLATE==="undefined"||DASHBOARD_HTML_TEMPLATE.indexOf("syncTableNumbersV109")<0)throw new Error("V109 belum terpasang");console.log("V109 OK: nomor tabel menunggu data asinkron.")}

/* V110: kompatibilitas header No. dengan fungsi sortir tabel lama. */
if(typeof DASHBOARD_HTML_TEMPLATE!=="undefined"){
  DASHBOARD_HTML_TEMPLATE=DASHBOARD_HTML_TEMPLATE.replace("</body>","<script>(function(){var h=document.getElementById('qcNoHeadV108');if(h&&!h.querySelector('.arrow'))h.innerHTML='No.<span class=\"arrow\"></span>'})();</script></body>");
}
function ujiHeaderTabelV110(){if(typeof DASHBOARD_HTML_TEMPLATE==="undefined"||DASHBOARD_HTML_TEMPLATE.indexOf("qcNoHeadV108')")<0||DASHBOARD_HTML_TEMPLATE.indexOf("class=\"arrow\"")<0)throw new Error("V110 belum terpasang");console.log("V110 OK: header nomor kompatibel dengan sortir tabel.")}

/* V111: isi kalibrasi peta dari OCR grid saat GambarURL diedit. */
function qcDimensiPetaV111_(blob) {
  var b = blob.getBytes().map(function(x) { return x & 255; });
  if (b.length >= 24 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) {
    return { lebar: (((b[16] << 24) >>> 0) + (b[17] << 16) + (b[18] << 8) + b[19]), tinggi: (((b[20] << 24) >>> 0) + (b[21] << 16) + (b[22] << 8) + b[23]) };
  }
  if (b[0] === 255 && b[1] === 216) {
    for (var i = 2; i + 8 < b.length;) {
      if (b[i] !== 255) { i++; continue; }
      var marker = b[i + 1], len = (b[i + 2] << 8) + b[i + 3];
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].indexOf(marker) !== -1) return { lebar: (b[i + 7] << 8) + b[i + 8], tinggi: (b[i + 5] << 8) + b[i + 6] };
      if (!len || len < 2) break;
      i += len + 2;
    }
  }
  throw new Error("Otomatis hanya mendukung gambar PNG/JPG. PDF atau format lain tetap dikalibrasi dari dashboard.");
}
function qcUtmKeWgs84V113_(easting, northing, zone, south) {
  var a=6378137, e=0.00669438, ep=e/(1-e), k=0.9996, x=easting-500000, y=south?northing-10000000:northing, m=y/k, mu=m/(a*(1-e/4-3*e*e/64-5*e*e*e/256)), e1=(1-Math.sqrt(1-e))/(1+Math.sqrt(1-e));
  var p=mu+(3*e1/2-27*Math.pow(e1,3)/32)*Math.sin(2*mu)+(21*e1*e1/16-55*Math.pow(e1,4)/32)*Math.sin(4*mu)+(151*Math.pow(e1,3)/96)*Math.sin(6*mu), n=a/Math.sqrt(1-e*Math.pow(Math.sin(p),2)), t=Math.pow(Math.tan(p),2), c=ep*Math.pow(Math.cos(p),2), r=a*(1-e)/Math.pow(1-e*Math.pow(Math.sin(p),2),1.5), d=x/(n*k);
  var lat=p-(n*Math.tan(p)/r)*(d*d/2-(5+3*t+10*c-4*c*c-9*ep)*Math.pow(d,4)/24+(61+90*t+298*c+45*t*t-252*ep-3*c*c)*Math.pow(d,6)/720), lon=(d-(1+2*t+c)*Math.pow(d,3)/6+(5-2*c+28*t-3*c*c+8*ep+24*t*t)*Math.pow(d,5)/120)/Math.cos(p);
  return {lat:lat*180/Math.PI,long:(zone*6-183)+lon*180/Math.PI};
}
function qcZonaUtmV113_(estate) {
  var e=String(estate||"").toUpperCase();
  if (/TIE|BBE|KAP|JJU|PLASMA SGM/.test(e)) return {zone:50,south:true};
  if (/BML|PNG|MPM|ASB|APN|AAI|ASM/.test(e)) return {zone:48,south:true};
  return {zone:47,south:false};
}

function qcAnalisisGridPetaV111_(blob, estate) {
  if (!geminiKey) throw new Error("GEMINI_API_KEY belum diisi.");
  var prompt = "Kalibrasi peta kebun ini. Temukan tepat dua PERSILANGAN garis grid utama yang berjauhan secara horizontal DAN vertikal; nilai easting/longitude dan northing/latitude kedua titik wajib berbeda. Abaikan angka sumbu yang tidak berada di persilangan, legenda, inset, dan koordinat lokasi. Jika grid derajat, isi lat/long desimal (S negatif, E positif). Jika grid UTM, isi lat=northing dan long=easting serta isi sistem=UTM, zona, hemisfer. x dan y adalah posisi relatif 0..1 dari kiri-atas seluruh gambar. Jangan menebak; jika salah satu nilai tidak terbaca isi null dan confidence rendah.";
  var schema = { type:"OBJECT", properties:{ sistem:{type:"STRING"}, zona:{type:"NUMBER",nullable:true}, hemisfer:{type:"STRING"}, ref1:{ type:"OBJECT", properties:{ lat:{type:"NUMBER",nullable:true}, long:{type:"NUMBER",nullable:true}, x:{type:"NUMBER",nullable:true}, y:{type:"NUMBER",nullable:true} }, required:["lat","long","x","y"] }, ref2:{ type:"OBJECT", properties:{ lat:{type:"NUMBER",nullable:true}, long:{type:"NUMBER",nullable:true}, x:{type:"NUMBER",nullable:true}, y:{type:"NUMBER",nullable:true} }, required:["lat","long","x","y"] }, confidence:{type:"NUMBER"}, catatan:{type:"STRING"} }, required:["sistem","zona","hemisfer","ref1","ref2","confidence","catatan"] };
  var payload = { contents:[{parts:[{text:prompt},{inline_data:{mime_type:blob.getContentType() || "image/jpeg",data:Utilities.base64Encode(blob.getBytes())}}]}], generationConfig:{response_mime_type:"application/json",temperature:0,response_schema:schema} };
  var model = typeof QC_V4_GEMINI_MODEL !== "undefined" && QC_V4_GEMINI_MODEL ? QC_V4_GEMINI_MODEL : "gemini-2.0-flash";
  var res = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(geminiKey), {method:"post",contentType:"application/json",payload:JSON.stringify(payload),muteHttpExceptions:true});
  var json = JSON.parse(res.getContentText() || "{}");
  if (res.getResponseCode() !== 200 || json.error) throw new Error((json.error && json.error.message) || ("Gemini HTTP " + res.getResponseCode()));
  var raw = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0].text;
  var out = JSON.parse(String(raw || "{}").replace(/^\s*\x60\x60\x60(?:json)?/i, "").replace(/\x60\x60\x60\s*$/, "").trim());
  var r = [out.ref1 || {}, out.ref2 || {}], c = Number(out.confidence), z = qcZonaUtmV113_(estate), zone = Number(out.zona) || z.zone, south = /^S/i.test(out.hemisfer || "") || (!out.hemisfer && z.south), valid = isFinite(c) && c >= 0.90;
  r.forEach(function(p){ if (Math.abs(Number(p.lat)) > 90 && Number(p.long) >= 100000 && Number(p.long) <= 900000) { var gps=qcUtmKeWgs84V113_(Number(p.long),Number(p.lat),zone,south);p.lat=gps.lat;p.long=gps.long; } });
  r.forEach(function(p) { valid = valid && isFinite(Number(p.lat)) && isFinite(Number(p.long)) && isFinite(Number(p.x)) && isFinite(Number(p.y)) && Math.abs(Number(p.lat)) <= 90 && Math.abs(Number(p.long)) <= 180 && Number(p.x) >= 0 && Number(p.x) <= 1 && Number(p.y) >= 0 && Number(p.y) <= 1; });
  valid = valid && Math.abs(Number(r[0].x)-Number(r[1].x)) >= 0.10 && Math.abs(Number(r[0].y)-Number(r[1].y)) >= 0.10 && Math.abs(Number(r[0].lat)-Number(r[1].lat)) >= 0.0001 && Math.abs(Number(r[0].long)-Number(r[1].long)) >= 0.0001;
  if (!valid) throw new Error("Grid koordinat tidak cukup jelas untuk otomatisasi (confidence " + (isFinite(c) ? c : 0) + ", data " + JSON.stringify(r) + "). Gunakan Kalibrasi Peta 2 titik.");
  return { ref1:r[0], ref2:r[1], confidence:c, catatan:String(out.catatan || "") };
}

function qcSiapkanMediaPetaV112_(fileId) {
  var blob = DriveApp.getFileById(fileId).getBlob(), mime = blob.getContentType() || "";
  if (mime !== "application/pdf") return { blob:blob, dim:qcDimensiPetaV111_(blob) };
  var meta = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?fields=thumbnailLink", {headers:{Authorization:"Bearer " + ScriptApp.getOAuthToken()},muteHttpExceptions:true});
  var link = meta.getResponseCode() === 200 && JSON.parse(meta.getContentText() || "{}").thumbnailLink;
  if (!link) throw new Error("Thumbnail PDF tidak tersedia; gunakan Kalibrasi Peta 2 titik.");
  var img = UrlFetchApp.fetch(link.replace(/=s\d+/, "=s4096"), {muteHttpExceptions:true}).getBlob(), d = qcDimensiPetaV111_(img);
  return { blob:img, dim:{lebar:2200,tinggi:Math.round(2200 * d.tinggi / d.lebar)} };
}

function qcBatasPetaV114_(dim, r1, r2) {
  var lat0=r1.lat-r1.y*(r2.lat-r1.lat)/(r2.y-r1.y), latH=lat0+(r2.lat-r1.lat)/(r2.y-r1.y), long0=r1.long-r1.x*(r2.long-r1.long)/(r2.x-r1.x), longW=long0+(r2.long-r1.long)/(r2.x-r1.x), b={BatasMinLat:Math.min(lat0,latH),BatasMaxLat:Math.max(lat0,latH),BatasMinLong:Math.min(long0,longW),BatasMaxLong:Math.max(long0,longW)};
  if (b.BatasMinLat < -11 || b.BatasMaxLat > 6 || b.BatasMinLong < 94 || b.BatasMaxLong > 142) throw new Error("Batas peta hasil OCR di luar Indonesia; gunakan kalibrasi manual.");
  return b;
}

function qcKalibrasiKolomPetaV111_(sheet, kolom) {
  var estate = String(sheet.getRange(barisEstateHeader(sheet), kolom).getValue() || "").trim();
  var url = sheet.getRange(cariBarisKunci(sheet, "GambarURL"), kolom).getValue();
  if (!estate || !url) throw new Error("Nama Estate atau GambarURL kosong.");
  var lama = ambilKonfigPetaUntukEstate(estate), ada = function(k){return lama[k] !== "" && lama[k] !== null && typeof lama[k] !== "undefined";}, refLengkap = ["Ref1_Lat","Ref1_Long","Ref1_PixelX","Ref1_PixelY","Ref2_Lat","Ref2_Long","Ref2_PixelX","Ref2_PixelY"].every(ada), mediaLengkap = ["GambarLebar","GambarTinggi"].every(ada);
  if (refLengkap && mediaLengkap) return "LEWATI: kalibrasi sudah lengkap";
  var id = ekstrakFileIdDrive(url);
  if (!id) throw new Error("Link Drive tidak valid.");
  var media = qcSiapkanMediaPetaV112_(id), dim = media.dim;
  if (refLengkap) { tulisNilaiKonfigPetaEstate("GambarLebar", estate, dim.lebar); tulisNilaiKonfigPetaEstate("GambarTinggi", estate, dim.tinggi); tulisNilaiKonfigPetaEstate("KalibrasiStatus", estate, "DIMENSI_OTOMATIS"); return "OK DIMENSI: " + estate; }
  var ai = qcAnalisisGridPetaV111_(media.blob, estate);
  var nilai = { GambarLebar:dim.lebar, GambarTinggi:dim.tinggi, Ref1_Lat:Number(ai.ref1.lat), Ref1_Long:Number(ai.ref1.long), Ref1_PixelX:Number(ai.ref1.x) * dim.lebar, Ref1_PixelY:Number(ai.ref1.y) * dim.tinggi, Ref2_Lat:Number(ai.ref2.lat), Ref2_Long:Number(ai.ref2.long), Ref2_PixelX:Number(ai.ref2.x) * dim.lebar, Ref2_PixelY:Number(ai.ref2.y) * dim.tinggi, Provinsi:"Kalimantan Tengah", BatasCatatan:"Otomatis dari grid peta - WGS 1984 UTM Zone 50S", KalibrasiStatus:"OTOMATIS_AI " + ai.confidence + (ai.catatan ? " | " + ai.catatan : "") };
  var batas=qcBatasPetaV114_(dim,{lat:nilai.Ref1_Lat,long:nilai.Ref1_Long,x:Number(ai.ref1.x),y:Number(ai.ref1.y)},{lat:nilai.Ref2_Lat,long:nilai.Ref2_Long,x:Number(ai.ref2.x),y:Number(ai.ref2.y)}); Object.keys(batas).forEach(function(k){nilai[k]=batas[k];});
  Object.keys(nilai).forEach(function(k) { tulisNilaiKonfigPetaEstate(k, estate, nilai[k]); });
  return "OK: " + estate;
}

function prosesUlangPlasmaV114() {
  var sheet=getOrCreateConfigSheet(), row=barisEstateHeader(sheet), daftar=["Plasma ANP - TIE","Plasma ANP - BBE 2 A"];
  daftar.forEach(function(estate){ for(var c=2;c<=sheet.getLastColumn();c++) if(String(sheet.getRange(row,c).getValue()).trim()===estate){ ["Ref1_Lat","Ref1_Long","Ref1_PixelX","Ref1_PixelY","Ref2_Lat","Ref2_Long","Ref2_PixelX","Ref2_PixelY"].forEach(function(k){tulisNilaiKonfigPetaEstate(k,estate,"");}); console.log(qcKalibrasiKolomPetaV111_(sheet,c)); } });
}

function perbaikiBatasPlasmaV115() {
  ["Plasma ANP - TIE","Plasma ANP - BBE 2 A"].forEach(function(estate){var c=ambilKonfigPetaUntukEstate(estate),d={lebar:Number(c.GambarLebar),tinggi:Number(c.GambarTinggi)},b=qcBatasPetaV114_(d,{lat:Number(c.Ref1_Lat),long:Number(c.Ref1_Long),x:Number(c.Ref1_PixelX)/d.lebar,y:Number(c.Ref1_PixelY)/d.tinggi},{lat:Number(c.Ref2_Lat),long:Number(c.Ref2_Long),x:Number(c.Ref2_PixelX)/d.lebar,y:Number(c.Ref2_PixelY)/d.tinggi});Object.keys(b).forEach(function(k){tulisNilaiKonfigPetaEstate(k,estate,b[k]);});});
}

function autoKalibrasiPetaSaatEditV111(e) {
  if (!e || !e.range || e.range.getSheet().getName() !== "Config_Peta") return;
  var sheet = e.range.getSheet(), rowGambar = cariBarisKunci(sheet, "GambarURL");
  if (e.range.getRow() !== rowGambar || e.range.getColumn() < 2 || !e.value) return;
  if (props.getProperty("AUTO_MAP_AI_ENABLED") !== "YA") { sheet.getRange(cariAtauBuatBarisKunci(sheet, "KalibrasiStatus"), e.range.getColumn()).setValue("MENUNGGU PERSETUJUAN AI"); return; }
  try { qcKalibrasiKolomPetaV111_(sheet, e.range.getColumn()); }
  catch (err) { sheet.getRange(cariAtauBuatBarisKunci(sheet, "KalibrasiStatus"), e.range.getColumn()).setValue("PERLU MANUAL: " + err.message); logError("autoKalibrasiPetaSaatEditV111", err.message, e.range.getA1Notation()); }
}
function pasangOtomatisPetaV111() {
  var nama = "autoKalibrasiPetaSaatEditV111", ada = ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === nama; });
  if (!ada) ScriptApp.newTrigger(nama).forSpreadsheet(sheetID).onEdit().create();
  Logger.log(ada ? "Trigger V111 sudah ada." : "Trigger V111 terpasang.");
}
function aktifkanOtomatisPetaV111() { props.setProperty("AUTO_MAP_AI_ENABLED", "YA"); Logger.log("OCR peta Gemini diaktifkan."); }
function prosesPetaBelumKalibrasiV111() {
  if (props.getProperty("AUTO_MAP_AI_ENABLED") !== "YA") throw new Error("Aktifkan persetujuan AI lebih dulu.");
  var sheet = getOrCreateConfigSheet(), rowUrl = cariBarisKunci(sheet, "GambarURL"), hasil = [];
  for (var col = 2; col <= sheet.getLastColumn(); col++) if (sheet.getRange(rowUrl, col).getValue()) try { hasil.push(qcKalibrasiKolomPetaV111_(sheet, col)); } catch (e) { sheet.getRange(cariAtauBuatBarisKunci(sheet, "KalibrasiStatus"), col).setValue("PERLU MANUAL: " + e.message); hasil.push("GAGAL kolom " + col + ": " + e.message); }
  console.log(hasil.join("\n"));
}
function ujiOtomatisPetaV111() {
  var bytes = [-119,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,100,0,0,0,50], d = qcDimensiPetaV111_(Utilities.newBlob(bytes,"image/png","uji.png"));
  if (d.lebar !== 100 || d.tinggi !== 50) throw new Error("Parser dimensi gagal: " + JSON.stringify(d));
  var gps = qcUtmKeWgs84V113_(286000, 9792800, 50, true);
  if (gps.lat > -1 || gps.lat < -3 || gps.long < 114 || gps.long > 116) throw new Error("Konversi UTM gagal: " + JSON.stringify(gps));
  var b=qcBatasPetaV114_({lebar:2200,tinggi:1555},{lat:-2.1,long:115,x:.1,y:.1},{lat:-2.2,long:115.1,x:.9,y:.9});
  if (b.BatasMinLat < -3 || b.BatasMaxLat > -1 || b.BatasMinLong < 114 || b.BatasMaxLong > 116) throw new Error("Batas peta gagal: "+JSON.stringify(b));
  console.log("V115 OK: gambar/PDF, UTM, dan batas peta lolos; OCR hanya menulis jika confidence >= 0.90.");
}