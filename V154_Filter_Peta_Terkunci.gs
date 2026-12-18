/* V154 — respons peta lama tidak boleh menimpa estate yang sedang difilter. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE.replace("</body>", `<script>
(function(){
  var nomorPermintaanPetaV154 = 0;
  var estateTerakhirDimintaV154 = "";

  window.muatPetaUntukEstate = function(estate, paksaMuatUlang) {
    var mapWrap = document.getElementById("mapWrap");
    var btnKalibrasi = document.getElementById("btnKalibrasi");
    var nomor = ++nomorPermintaanPetaV154;
    estateTerakhirDimintaV154 = estate;
    function masihTerpilih() {
      var filter = document.getElementById("filterEstate");
      return nomor === nomorPermintaanPetaV154 && filter && filter.value === estate;
    }

    if (!estate) {
      estateAktif = "";
      konfigPeta = null;
      kalibrasi = null;
      mapWrap.innerHTML = '<div class="empty-note">Pilih salah satu Estate di filter atas untuk menampilkan peta temuannya.</div>';
      btnKalibrasi.disabled = true;
      return;
    }

    if (estate === estateAktif && !paksaMuatUlang) {
      gambarTitikSaja();
      return;
    }

    mapWrap.innerHTML = '<div class="empty-note">Memuat peta estate ' + estate + '...</div>';
    fetch(URL_APP + "?action=config&estate=" + encodeURIComponent(estate) + "&token=" + encodeURIComponent(sesiToken))
      .then(function(respons) {
        if (!respons.ok) throw new Error("HTTP " + respons.status);
        return respons.text();
      })
      .then(function(teks) {
        if (teks.trim().charAt(0) === "<") throw new Error("URL Web App mengembalikan halaman HTML. Deploy sebagai Web app dengan akses yang benar, lalu buka URL /exec terbaru.");
        var config = JSON.parse(teks);
        if (config.ok === false) throw new Error(config.error || "Gagal membaca konfigurasi");
        if (!masihTerpilih()) return;
        konfigPeta = config;
        estateAktif = estate;
        if (sesiInfo.role === "Admin") btnKalibrasi.disabled = false;
        renderPetaGambar();
      })
      .catch(function(err) {
        if (!masihTerpilih()) return;
        mapWrap.innerHTML = '<div class="empty-note">⚠️ Gagal memuat peta estate ' + estate + ': ' + err +
          '<br><br>Cek sheet "Config_Peta": harus ada kolom berjudul persis <b>' + estate + '</b> dengan baris GambarURL terisi link Drive yang valid.</div>';
      });
  };

  function sinkronPetaDenganFilterV154() {
    var filter = document.getElementById("filterEstate");
    var estate = filter && filter.value;
    if (estate && estate !== estateTerakhirDimintaV154) window.muatPetaUntukEstate(estate);
  }

  var renderSemuaLamaV154 = window.renderSemua;
  window.renderSemua = function() {
    var hasil = renderSemuaLamaV154.apply(this, arguments);
    sinkronPetaDenganFilterV154();
    return hasil;
  };
  document.addEventListener("change", function(event) {
    if (event.target && event.target.id === "filterEstate") setTimeout(sinkronPetaDenganFilterV154, 0);
  });
  setTimeout(sinkronPetaDenganFilterV154, 0);
})();
</script></body>`);
}

function ujiFilterPetaTerkunciV154() {
  if (typeof DASHBOARD_HTML_TEMPLATE === "undefined" ||
      DASHBOARD_HTML_TEMPLATE.indexOf("nomorPermintaanPetaV154") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("filter.value === estate") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("if (!masihTerpilih()) return;") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("sinkronPetaDenganFilterV154") < 0) {
    throw new Error("V154 pengaman filter peta belum terpasang lengkap.");
  }
  console.log("V154 OK: hanya respons peta estate aktif yang dirender.");
}
