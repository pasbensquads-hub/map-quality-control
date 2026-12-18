/* V153 — lengkapi daftar temuan dengan foto, umur, dan kualitas data tanpa mengubah struktur Sheet. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
.qc-photo-v153{display:flex;align-items:center;gap:7px;min-width:104px}
.qc-photo-v153 img{width:42px;height:42px;object-fit:cover;border-radius:7px;background:#eef3ee;border:1px solid var(--line)}
.qc-photo-v153 .no-photo{width:42px;height:42px;display:grid;place-items:center;border-radius:7px;background:#f3f4f6;color:var(--muted);font-size:18px}
.qc-detail-v153{padding:5px 7px!important;border:1px solid var(--brand-green)!important;border-radius:6px!important;background:#fff!important;color:var(--brand-green-dark)!important;font-size:11px!important;font-weight:700!important}
.qc-detail-v153:hover{background:var(--brand-green-pale)!important}
.qc-age-v153{display:block;margin-top:3px;color:var(--muted);font-size:10.5px}
.qc-quality-v153{display:flex;flex-wrap:wrap;gap:4px;min-width:130px;max-width:190px}
.qc-quality-badge-v153{display:inline-block;padding:2px 6px;border-radius:999px;background:#edf5ff;color:#1d4ed8;font-size:10.5px;font-weight:700;white-space:normal}
.qc-quality-badge-v153.warn{background:#fff1f2;color:#be123c}
.qc-quality-badge-v153.manual{background:#f3e8ff;color:#7e22ce}
@media(max-width:700px){.qc-photo-v153 img,.qc-photo-v153 .no-photo{width:36px;height:36px}.qc-quality-v153{min-width:120px}.qc-detail-v153{padding:4px 6px!important}}
</style>`)
    .replace("</body>", `<script>
(function(){
  function urutBarisV153() {
    var key = urutanTabel.key, arah = urutanTabel.arah;
    return dataTerfilter().slice().sort(function(a, b) {
      var kiri = (a[key] || "").toString(), kanan = (b[key] || "").toString();
      if (key === "tanggal") {
        kiri = kiri.split(" ")[0].split("/").reverse().join("") + (kiri.split(" ")[1] || "");
        kanan = kanan.split(" ")[0].split("/").reverse().join("") + (kanan.split(" ")[1] || "");
      }
      return kiri < kanan ? -arah : kiri > kanan ? arah : 0;
    });
  }

  function usiaV153(tanggal) {
    var cocok = String(tanggal || "").match(/^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})/);
    if (!cocok) return "";
    var mulai = new Date(Number(cocok[3]), Number(cocok[2]) - 1, Number(cocok[1]));
    var hari = Math.max(0, Math.floor((new Date() - mulai) / 86400000));
    return hari === 0 ? "Hari ini" : hari + " hari";
  }

  function fotoV153(nilai) {
    var url = String(nilai || "").split(/\\r?\\n/)[0].trim();
    var id = url.match(/drive\\.google\\.com\\/file\\/d\\/([^/?]+)/);
    return id ? "https://drive.google.com/thumbnail?id=" + id[1] + "&sz=w160" : url;
  }

  function badgeV153(teks, kelas) {
    var el = document.createElement("span");
    el.className = "qc-quality-badge-v153" + (kelas ? " " + kelas : "");
    el.textContent = teks;
    return el;
  }

  function kualitasV153(data) {
    var box = document.createElement("div");
    box.className = "qc-quality-v153";
    var sumber = String(data.sumberKoordinat || "").trim();
    var akurasi = Number(data.akurasiMeter);
    if (data.manualX !== null && data.manualY !== null) {
      box.appendChild(badgeV153("📍 Titik peta manual", "manual"));
    } else if (!data.hasKoordinat) {
      box.appendChild(badgeV153("⚠️ Koordinat belum ada", "warn"));
    } else if (/ocr/i.test(sumber)) {
      box.appendChild(badgeV153("🤖 OCR foto"));
    } else if (/exif|telegram|gps/i.test(sumber)) {
      box.appendChild(badgeV153("📡 " + (sumber || "GPS foto")));
    } else {
      box.appendChild(badgeV153("📍 " + (sumber || "Koordinat tersedia")));
    }
    if (isFinite(akurasi) && akurasi >= 0) box.appendChild(badgeV153("± " + akurasi + " m"));
    if (data.statusKoordinat) box.appendChild(badgeV153(String(data.statusKoordinat), /tidak/i.test(data.statusKoordinat) ? "warn" : ""));
    return box;
  }

  function pasangHeaderV153() {
    var baris = document.querySelector("#detailTable thead tr");
    if (!baris || document.getElementById("qcFotoHeadV153")) return;
    [["qcFotoHeadV153", "Foto / Detail"], ["qcKualitasHeadV153", "Kualitas Data"]].forEach(function(item) {
      var kepala = document.createElement("th");
      kepala.id = item[0];
      kepala.textContent = item[1];
      baris.appendChild(kepala);
    });
  }

  function lengkapiTabelV153() {
    pasangHeaderV153();
    var body = document.getElementById("detailTableBody");
    if (!body || !body.rows.length || body.rows[0].cells.length < 7) return;
    var data = urutBarisV153();
    Array.prototype.forEach.call(body.rows, function(baris, indeks) {
      var temuan = data[indeks];
      if (!temuan || baris.querySelector(".qc-photo-v153")) return;
      var tanggal = baris.cells[baris.cells.length > 7 ? 1 : 0];
      if (tanggal) {
        var umur = document.createElement("span");
        umur.className = "qc-age-v153";
        umur.textContent = usiaV153(temuan.tanggal);
        tanggal.appendChild(umur);
      }

      var fotoCell = document.createElement("td"), fotoBox = document.createElement("div");
      fotoBox.className = "qc-photo-v153";
      var url = fotoV153(temuan.foto);
      if (url && url !== "-") {
        var gambar = document.createElement("img");
        gambar.src = url;
        gambar.alt = "Foto temuan";
        gambar.onerror = function(){ this.replaceWith(Object.assign(document.createElement("span"), { className: "no-photo", textContent: "📷" })); };
        fotoBox.appendChild(gambar);
      } else {
        var kosong = document.createElement("span");
        kosong.className = "no-photo";
        kosong.textContent = "—";
        fotoBox.appendChild(kosong);
      }
      var tombol = document.createElement("button");
      tombol.type = "button";
      tombol.className = "qc-detail-v153";
      tombol.textContent = "Detail";
      tombol.addEventListener("click", function(e){ e.stopPropagation(); bukaModalFoto(temuan); });
      fotoBox.appendChild(tombol);
      fotoCell.appendChild(fotoBox);
      baris.appendChild(fotoCell);

      var kualitasCell = document.createElement("td");
      kualitasCell.appendChild(kualitasV153(temuan));
      baris.appendChild(kualitasCell);
    });
  }

  var renderTabelLamaV153 = window.renderTabel;
  window.renderTabel = function() {
    var hasil = renderTabelLamaV153.apply(this, arguments);
    lengkapiTabelV153();
    return hasil;
  };
  setTimeout(lengkapiTabelV153, 0);
})();
</script></body>`);
}

function ujiDaftarTemuanV153() {
  if (typeof DASHBOARD_HTML_TEMPLATE === "undefined" ||
      DASHBOARD_HTML_TEMPLATE.indexOf("qcFotoHeadV153") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("qc-quality-badge-v153") < 0 ||
      DASHBOARD_HTML_TEMPLATE.indexOf("renderTabelLamaV153") < 0) {
    throw new Error("V153 daftar temuan belum terpasang lengkap.");
  }
  console.log("V153 OK: daftar temuan mendukung foto, umur, detail, dan kualitas koordinat.");
}
