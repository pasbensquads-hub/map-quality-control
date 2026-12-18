/* QC MAP V152 — opsi ingat akun aman di browser/perangkat ini, tanpa menyimpan kata sandi. */
if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
.login-remember-v152{display:flex;align-items:center;gap:8px;margin:4px 0 12px;color:var(--muted);font-size:12.5px;cursor:pointer}
.login-remember-v152 input{width:auto;margin:0;accent-color:var(--brand-green)}
</style>`)
    .replace('<button class="btn-primary" id="btnLogin" onclick="cobaLogin()">Masuk</button>', '<label class="login-remember-v152"><input type="checkbox" id="ingatAkunV152"> Ingat akun di perangkat ini hingga sesi berakhir</label><button class="btn-primary" id="btnLogin" onclick="cobaLogin()">Masuk</button>')
    .replace("</body>", `<script>
(function(){
  var KUNCI_INGAT = "qcmap_remember_login";
  var KUNCI_USER = "qcmap_remember_username";
  var box = document.getElementById("ingatAkunV152");
  var inputUser = document.getElementById("loginUser");
  var userTersimpan = localStorage.getItem(KUNCI_USER);
  if (box && userTersimpan) { box.checked = true; inputUser.value = userTersimpan; }

  /* Token versi lama tanpa pilihan eksplisit tidak boleh melanjutkan login otomatis. */
  if (localStorage.getItem(KUNCI_INGAT) !== "1" && window.sesiToken) {
    fetch(URL_APP, { method: "POST", body: JSON.stringify({ aksi: "logout", token: sesiToken }) }).catch(function(){});
    localStorage.removeItem("qcmap_token");
    localStorage.removeItem("qcmap_info");
    sesiToken = null;
    sesiInfo = null;
    document.getElementById("appScreen").style.display = "none";
    document.getElementById("loginScreen").style.display = "flex";
  }

  window.cobaLogin = function() {
    var username = document.getElementById("loginUser").value.trim();
    var password = document.getElementById("loginPass").value;
    var pesan = document.getElementById("loginError");
    var tombol = document.getElementById("btnLogin");
    var ingat = !!(box && box.checked);
    pesan.style.display = "none";
    if (!username || !password) {
      pesan.textContent = "Isi username dan password.";
      pesan.style.display = "block";
      return;
    }
    tombol.disabled = true;
    tombol.textContent = "Memproses...";
    fetch(URL_APP, { method: "POST", body: JSON.stringify({ aksi: "login", username: username, password: password }) })
      .then(function(respons){ return respons.json(); })
      .then(function(hasil) {
        tombol.disabled = false;
        tombol.textContent = "Masuk";
        if (!hasil.ok) {
          pesan.textContent = hasil.error || "Login gagal.";
          pesan.style.display = "block";
          return;
        }
        sesiToken = hasil.token;
        sesiInfo = { nama: hasil.nama, role: hasil.role, estates: hasil.estates };
        if (ingat) {
          localStorage.setItem("qcmap_token", sesiToken);
          localStorage.setItem("qcmap_info", JSON.stringify(sesiInfo));
          localStorage.setItem(KUNCI_INGAT, "1");
          localStorage.setItem(KUNCI_USER, username);
        } else {
          localStorage.removeItem("qcmap_token");
          localStorage.removeItem("qcmap_info");
          localStorage.removeItem(KUNCI_INGAT);
          localStorage.removeItem(KUNCI_USER);
        }
        document.getElementById("loginPass").value = "";
        masukKeApp();
      })
      .catch(function(error) {
        tombol.disabled = false;
        tombol.textContent = "Masuk";
        pesan.textContent = "Gagal menghubungi server: " + error;
        pesan.style.display = "block";
      });
  };

  var logoutLamaV152 = window.logout;
  window.logout = function() {
    localStorage.removeItem(KUNCI_INGAT);
    localStorage.removeItem(KUNCI_USER);
    return logoutLamaV152.apply(this, arguments);
  };
})();
</script></body>`);
}
