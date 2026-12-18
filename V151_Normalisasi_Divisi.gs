/* QC MAP V151 — samakan format divisi numerik di dashboard tanpa mengubah data Sheet. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace("</body>", `<script>
(function(){
  function normalisasiDivisiV151(nilai) {
    var teks = String(nilai == null ? "" : nilai).trim();
    var cocok = teks.match(/^(?:divisi\\s*)?0*(\\d+)$/i);
    return cocok ? String(Number(cocok[1])) : teks;
  }

  function normalisasiDataDivisiV151() {
    (window.semuaData || []).forEach(function(data) {
      data.divisi = normalisasiDivisiV151(data.divisi);
    });
  }

  function tanggalDivisiV151(nilai) {
    var teks = String(nilai || "").trim();
    var bagian = teks.split("/");
    if (bagian.length >= 3 && /^\\d{1,2}$/.test(bagian[0]) && /^\\d{1,2}$/.test(bagian[1]) && /^\\d{4}$/.test(bagian[2].slice(0, 4))) {
      return new Date(Number(bagian[2].slice(0, 4)), Number(bagian[1]) - 1, Number(bagian[0]));
    }
    var tanggal = new Date(teks);
    return isNaN(tanggal.getTime()) ? null : tanggal;
  }

  window.isiFilterDivisi = function() {
    var select = document.getElementById("filterDivisi");
    if (!select) return;
    var terpilih = normalisasiDivisiV151(select.value);
    var estate = document.getElementById("filterEstate").value;
    var divisi = {};
    normalisasiDataDivisiV151();
    semuaData.forEach(function(data) {
      if ((!estate || data.estate === estate) && data.divisi) divisi[data.divisi] = true;
    });
    select.innerHTML = '<option value="">Semua Divisi</option>';
    Object.keys(divisi).sort(function(a, b) {
      return /^\\d+$/.test(a) && /^\\d+$/.test(b) ? Number(a) - Number(b) : a.localeCompare(b, "id", { numeric: true });
    }).forEach(function(nilai) {
      var opsi = document.createElement("option");
      opsi.value = nilai;
      opsi.textContent = "Divisi " + nilai;
      select.appendChild(opsi);
    });
    select.value = divisi[terpilih] ? terpilih : "";
  };

  window.dataTerfilter = function(estates) {
    var estate = document.getElementById("filterEstate").value;
    var divisi = normalisasiDivisiV151(document.getElementById("filterDivisi").value);
    var temuan = document.getElementById("filterStatus").value;
    var awal = document.getElementById("filterTanggalAwal").value;
    var akhir = document.getElementById("filterTanggalAkhir").value;
    var dari = awal ? new Date(awal + "T00:00:00") : null;
    var sampai = akhir ? new Date(akhir + "T23:59:59") : null;
    return semuaData.filter(function(data) {
      if (Array.isArray(estates) ? estates.indexOf(data.estate) < 0 : estate && data.estate !== estate) return false;
      if (divisi && normalisasiDivisiV151(data.divisi) !== divisi) return false;
      if (temuan && String(data.temuan || "").toLowerCase() !== temuan.toLowerCase()) return false;
      var tanggal = tanggalDivisiV151(data.tanggal);
      if (dari && (!tanggal || tanggal < dari)) return false;
      if (sampai && (!tanggal || tanggal > sampai)) return false;
      return true;
    });
  };

  var renderSemuaLamaV151 = window.renderSemua;
  window.renderSemua = function() {
    normalisasiDataDivisiV151();
    return renderSemuaLamaV151.apply(this, arguments);
  };
})();
</script></body>`);
}
