/* Hotfix terpadu Telegram QC V81. */
function normalisasiTeksQC_(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    if (typeof value.caption === "string") return value.caption;
    if (typeof value.text === "string") return value.text;
    if (value.message) return normalisasiTeksQC_(value.message);
  }
  return String(value);
}
function ekstrakField_(value, fieldName) {
  var lines = normalisasiTeksQC_(value).replace(/\r/g, "").split("\n");
  var target = String(fieldName || "").trim().toLowerCase();
  for (var i = 0; i < lines.length; i++) {
    var line = String(lines[i] || "").trim().replace(/^#QC\s*/i, "");
    var separator = line.indexOf(":");
    if (separator < 0) continue;
    var label = line.substring(0, separator).trim().toLowerCase();
    if (label === target) return line.substring(separator + 1).trim();
  }
  return "";
}
function ekstrakField(value, keyword) { return ekstrakField_(value, keyword) || "-"; }
function qcAmbilBlob_(value) {
  if (!value) return null;
  if (typeof value.getBytes === "function") return value;
  if (value.blob && typeof value.blob.getBytes === "function") return value.blob;
  if (typeof value.getBlob === "function") {
    var blob = value.getBlob();
    if (blob && typeof blob.getBytes === "function") return blob;
  }
  return null;
}
function qcDmsKeDesimal_(derajat, menit, detik, arah) {
  var d = Number(String(derajat || "0").replace(",", "."));
  var m = Number(String(menit || "0").replace(",", "."));
  var s = Number(String(detik || "0").replace(",", "."));
  if (!isFinite(d) || !isFinite(m) || !isFinite(s) || m >= 60 || s >= 60) return null;
  var hasil = Math.abs(d) + m / 60 + s / 3600;
  if (d < 0 || /[SW]/i.test(String(arah || ""))) hasil *= -1;
  return hasil;
}
function cariKoordinatDariTeks_(value) {
  var text = normalisasiTeksQC_(value).replace(/[º˚]/g, "°").replace(/[′’]/g, "'").replace(/[″”]/g, '"').replace(/\s+/g, " ");
  var latField = text.match(/(?:lat(?:itude)?)[\s:=]+(-?\d{1,2}(?:[.,]\d+)?)/i);
  var lngField = text.match(/(?:lon(?:g|gitude)?|lng)[\s:=]+(-?\d{1,3}(?:[.,]\d+)?)/i);
  if (latField && lngField) {
    var lf = Number(latField[1].replace(",", "."));
    var gf = Number(lngField[1].replace(",", "."));
    if (isFinite(lf) && isFinite(gf) && Math.abs(lf) <= 90 && Math.abs(gf) <= 180) return { lat: lf, long: gf, raw: latField[0] + " | " + lngField[0], format: "DECIMAL_LABEL" };
  }
  var dms = /(\d{1,3}(?:[.,]\d+)?)\s*°\s*(\d{1,2}(?:[.,]\d+)?)?\s*['\s]?\s*(\d{1,2}(?:[.,]\d+)?)?\s*\"?\s*([NS])\s*[,;|/ ]+\s*(\d{1,3}(?:[.,]\d+)?)\s*°\s*(\d{1,2}(?:[.,]\d+)?)?\s*['\s]?\s*(\d{1,2}(?:[.,]\d+)?)?\s*\"?\s*([EW])/i.exec(text);
  if (dms) {
    var latDms = qcDmsKeDesimal_(dms[1], dms[2], dms[3], dms[4]);
    var lngDms = qcDmsKeDesimal_(dms[5], dms[6], dms[7], dms[8]);
    if (latDms !== null && lngDms !== null && Math.abs(latDms) <= 90 && Math.abs(lngDms) <= 180) return { lat: latDms, long: lngDms, raw: dms[0], format: "DMS" };
  }
  var decimal = /(-?\d{1,2}(?:[.,]\d{4,}))\s*[,;|/ ]+\s*(-?\d{1,3}(?:[.,]\d{4,}))/i.exec(text);
  if (decimal) {
    var lat = Number(decimal[1].replace(",", ".")); var lng = Number(decimal[2].replace(",", "."));
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: lat, long: lng, raw: decimal[0], format: "DECIMAL" };
  }
  return null;
}
function koordinatDariCaption_(text) {
  var hasil = cariKoordinatDariTeks_(text);
  return hasil ? { lat: hasil.lat, long: hasil.long, sumber: "Keterangan foto", akurasi: null, confidence: 1, raw: hasil.raw } : null;
}
function simpanBlobKeDrive(value, ext, fileName) {
  try {
    var blob = qcAmbilBlob_(value);
    if (!blob) throw new Error("Data foto bukan Blob yang valid.");
    var extension = String(ext || "jpg").replace(/^\./, "").toLowerCase();
    var finalFileName = String(fileName || ("QC_" + Date.now())) + "." + extension;
    blob.setName(finalFileName);
    var file = DriveApp.getFolderById(folderID).createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
    catch (shareErr) { logError("simpanBlobKeDrive - Sharing Permission", shareErr.message, finalFileName); }
    return file.getUrl();
  } catch (e) {
    logError("simpanBlobKeDrive V81", e.message, String(fileName || ""));
    return "-";
  }
}
function qcPanggilGeminiOCR_(blob, instruksi, percobaan) {
  var bytes = blob.getBytes();
  var mime = blob.getContentType() || "image/jpeg";
  if (mime === "application/octet-stream") mime = "image/jpeg";
  var payload = { contents: [{ parts: [{ text: instruksi }, { inline_data: { mime_type: mime, data: Utilities.base64Encode(bytes) } }] }], generationConfig: { response_mime_type: "application/json", temperature: 0, response_schema: { type: "OBJECT", properties: { lat: { type: "NUMBER", nullable: true }, long: { type: "NUMBER", nullable: true }, confidence: { type: "NUMBER" }, raw: { type: "STRING" } }, required: ["lat", "long", "confidence", "raw"] } } };
  var model = typeof QC_V4_GEMINI_MODEL !== "undefined" && QC_V4_GEMINI_MODEL ? QC_V4_GEMINI_MODEL : "gemini-2.0-flash";
  var url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(geminiKey);
  var res = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", payload: JSON.stringify(payload), muteHttpExceptions: true });
  var json = JSON.parse(res.getContentText() || "{}");
  if (json.error) throw new Error(json.error.message || JSON.stringify(json.error));
  var rawResponse = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0].text;
  var out = JSON.parse(String(rawResponse || "{}").replace(/^\s*\x60\x60\x60(?:json)?/i, "").replace(/\x60\x60\x60\s*$/, "").trim());
  var parsed = cariKoordinatDariTeks_(out.raw || "");
  var lat = parsed ? parsed.lat : (out.lat === null || out.lat === "" || out.lat === undefined ? NaN : Number(out.lat));
  var lng = parsed ? parsed.long : (out.long === null || out.long === "" || out.long === undefined ? NaN : Number(out.long));
  var confidence = Number(out.confidence);

  var valid = !!parsed && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && isFinite(confidence) && confidence >= 0.85;
  var hasil = { lat: valid ? lat : null, long: valid ? lng : null, confidence: isFinite(confidence) ? confidence : 0, raw: out.raw || "", percobaan: percobaan };
  if (!valid) logError("OCR Gemini V81 percobaan " + percobaan, "Koordinat tidak valid", JSON.stringify(hasil));
  return hasil;
}
function ekstrakKoordinatFoto(value) { return qcEkstrakFotoV97_(value); }
function pilihKoordinat_(text, chatId, value, estate, userId) {
  var p = null;
  if (value) {
    var ocr = ekstrakKoordinatFoto(value);
    if (ocr.lat !== null && ocr.long !== null) p = { lat: ocr.lat, long: ocr.long, sumber: ocr.sumber || "OCR stamp foto", akurasi: ocr.akurasi == null ? null : ocr.akurasi, confidence: ocr.confidence, raw: ocr.raw || "" };
  }
  if (!p) p = koordinatDariCaption_(text);
  if (!p && typeof lokasiTelegramTerbaru_ === "function") p = lokasiTelegramTerbaru_(chatId, userId);
  if (!p) return { lat: "", long: "", sumber: "Tidak tersedia", akurasi: "", status: "TIDAK_ADA" };
  var valid = validasiKoordinatEstate_(estate, p.lat, p.long);
  p.status = valid.status; p.pesan = valid.pesan; return p;
}
function ujiKompatibilitasQC() {
  var contoh = "#QC\nEstate: TIE\nDivisi: 3\nBlok: AC";
  var blob = Utilities.newBlob([1, 2, 3], "image/jpeg", "uji.jpg");
  if (ekstrakField({ caption: contoh }, "Estate") !== "TIE") throw new Error("Parser objek gagal");
  if (ekstrakField(contoh, "Blok") !== "AC") throw new Error("Parser teks gagal");
  if (qcAmbilBlob_(blob) !== blob || qcAmbilBlob_({ blob: blob }) !== blob) throw new Error("Normalisasi Blob gagal");
  var dms = cariKoordinatDariTeks_('Tue, 22 Sep 2026 2°5\'14"S, 115°52\'E');
  if (!dms || Math.abs(dms.lat - (-2.0872222222)) > 0.000001 || Math.abs(dms.long - 115.8666666667) > 0.000001) throw new Error("Parser koordinat DMS TimeMark gagal: " + JSON.stringify(dms));
  console.log("Kompatibilitas QC V81 OK"); return true;
}
function qcIsiKolomAlias_(row, index, aliases, value) {
  aliases.forEach(function(alias) { var key = String(alias).trim().toLowerCase(); (index[key] || []).forEach(function(col) { row[col - 1] = value; }); });
}
function simpanLaporanV81_(message,text,chatId,fotoInfo,photoUrl) {
  var sh=SpreadsheetApp.openById(sheetID).getSheetByName('QC');if(!sh)throw Error('Sheet QC tidak ditemukan.');
  var fields={estate:ekstrakField_(text,'Estate'),divisi:ekstrakField_(text,'Divisi'),blok:ekstrakField_(text,'Blok'),fasa:ekstrakField_(text,'FA-SA'),temuan:ekstrakField_(text,'Temuan'),uom:ekstrakField_(text,'UOM'),status:ekstrakField_(text,'Status')};
  if(!fields.estate)throw Error('Estate wajib diisi.');
  var koor=pilihKoordinat_(text,chatId,fotoInfo,fields.estate,message&&message.from&&message.from.id);
  var sender=ambilInfoPengirim(message),key=message&&message.message_id!=null?'tg:'+chatId+':'+message.message_id:'';
  var saved=qcCommitRowsAudit_(sh,function(headers,start){
    var index={};headers.forEach(function(h,i){var k=String(h||'').trim().toLowerCase();if(k)(index[k]||(index[k]=[])).push(i+1);});
    var row=Array(headers.length).fill('');
    var pairs=[[['NO','No'],start-1],[['Timestamp','Tanggal'],new Date()],[['Estate'],fields.estate],[['Divisi'],fields.divisi],[['Blok'],fields.blok],[['FA-SA'],fields.fasa],[['Temuan'],fields.temuan],[['UOM'],fields.uom],[['Status'],fields.status],[['Photo URL','Foto'],photoUrl||'-'],[['Latitude','Lat'],koor.lat],[['Longitude','Long'],koor.long],[['ID Pengirim','Pengirim'],sender],[['SumberKoordinat'],koor.sumber],[['AkurasiMeter'],koor.akurasi==null?'':koor.akurasi],[['StatusKoordinat'],koor.status]];
    pairs.forEach(function(p){qcIsiKolomAlias_(row,index,p[0],p[1]);});return [row];
  },key);
  return {fields:fields,koor:koor,row:saved.row,duplicate:saved.duplicate};
}
/* Audit V100: prosesData memakai satu implementasi di ZZ_QC_Parser_Hotfix.gs. */



/* ---------- Perintah Telegram stabil V82 ---------- */
function qcKolomAlias_(headers, aliases) {
  var wanted = aliases.map(function(x) { return String(x).trim().toLowerCase(); });
  var cols = [];
  headers.forEach(function(h, i) { if (wanted.indexOf(String(h || "").trim().toLowerCase()) !== -1) cols.push(i); });
  return cols;
}
function qcNilaiAlias_(row, cols) {
  for (var i = 0; i < cols.length; i++) { var v = row[cols[i]]; if (v !== "" && v !== null && v !== undefined) return v; }
  return "";
}
function qcUrutStat_(obj, limit) {
  return Object.keys(obj).map(function(k) { return [k, obj[k]]; }).sort(function(a, b) { return b[1] - a[1]; }).slice(0, limit || 5);
}
function qcAmanTelegram_(value) { return String(value || "-").replace(/([_*\[])/g, "\\$1"); }
function buatRekapQC_(estateFilter, divisiFilter, semuaWaktu) {
  var sh = SpreadsheetApp.openById(sheetID).getSheetByName("QC");
  if (!sh || sh.getLastRow() < 2) return "📊 Rekap QC\nBelum ada data laporan.";
  var data = sh.getDataRange().getValues(), h = data[0];
  var col = { tanggal: qcKolomAlias_(h, ["Timestamp", "Tanggal"]), estate: qcKolomAlias_(h, ["Estate"]), divisi: qcKolomAlias_(h, ["Divisi"]), temuan: qcKolomAlias_(h, ["Temuan"]), status: qcKolomAlias_(h, ["Status"]), lat: qcKolomAlias_(h, ["Latitude", "Lat"]), lng: qcKolomAlias_(h, ["Longitude", "Long"]), statusKoor: qcKolomAlias_(h, ["StatusKoordinat"]) };
  var batas = new Date(); batas.setDate(batas.getDate() - 30);
  var total = 0, open = 0, close = 0, lokasi = 0, tanpaLokasi = 0;
  var perEstate = {}, perTemuan = {}, perDivisi = {};
  var estateTarget = String(estateFilter || "").trim().toUpperCase(), divisiTarget = String(divisiFilter || "").trim().toUpperCase();
  data.slice(1).forEach(function(row) {
    var estate = String(qcNilaiAlias_(row, col.estate) || "").trim().toUpperCase();
    var divisi = String(qcNilaiAlias_(row, col.divisi) || "").trim().toUpperCase();
    var temuan = String(qcNilaiAlias_(row, col.temuan) || "").trim();
    if (!estate && !temuan) return;
    if (estateTarget && estate !== estateTarget) return;
    if (divisiTarget && divisi !== divisiTarget) return;
    if (!semuaWaktu) { var rawDate = qcNilaiAlias_(row, col.tanggal); var dt = qcParseTanggalAudit_(rawDate); if (!dt || dt < batas) return; }
    total++;
    var status = String(qcNilaiAlias_(row, col.status) || "").trim().toLowerCase();
    if (status.indexOf("open") !== -1 || status.indexOf("buka") !== -1) open++; else if (status.indexOf("close") !== -1 || status.indexOf("selesai") !== -1) close++;
    var lat = qcNilaiAlias_(row, col.lat), lng = qcNilaiAlias_(row, col.lng), sk = String(qcNilaiAlias_(row, col.statusKoor) || "").toUpperCase();
    if (lat !== "" && lng !== "" && lat != null && lng != null && isFinite(Number(lat)) && isFinite(Number(lng)) && Math.abs(Number(lat))<=90 && Math.abs(Number(lng))<=180) lokasi++; else tanpaLokasi++;
    perEstate[estate || "-"] = (perEstate[estate || "-"] || 0) + 1;
    perTemuan[temuan || "-"] = (perTemuan[temuan || "-"] || 0) + 1;
    var dk = (estate || "-") + " / Div " + (divisi || "-"); perDivisi[dk] = (perDivisi[dk] || 0) + 1;
  });
  var periode = semuaWaktu ? "semua waktu" : "30 hari terakhir";
  var filter = estateTarget ? "\nFilter: " + estateTarget + (divisiTarget ? " / Divisi " + divisiTarget : "") : "";
  var lines = ["📊 Rekap QC — " + periode + filter, "", "Total laporan: " + total, "Open: " + open + " | Close: " + close, "Ada koordinat: " + lokasi + " | Tanpa koordinat: " + tanpaLokasi];
  if (!total) return lines.concat(["", "Tidak ada data yang cocok dengan filter."]).join("\n");
  lines.push("", "🏢 Estate terbanyak:"); qcUrutStat_(perEstate, 5).forEach(function(x) { lines.push("• " + qcAmanTelegram_(x[0]) + ": " + x[1]); });
  lines.push("", "📍 Divisi terbanyak:"); qcUrutStat_(perDivisi, 5).forEach(function(x) { lines.push("• " + qcAmanTelegram_(x[0]) + ": " + x[1]); });
  lines.push("", "🔎 Temuan terbanyak:"); qcUrutStat_(perTemuan, 5).forEach(function(x) { lines.push("• " + qcAmanTelegram_(x[0]) + ": " + x[1]); });
  return lines.join("\n").substring(0, 3900);
}
function kirimBantuanCommand_(chatId, replyTo) {
  var msg = "🤖 Perintah bot QC:\n/format — format laporan\n/cek [Estate] [Divisi] — 5 laporan terakhir\n/rekap — rekap 30 hari\n/rekap TIE 7 — filter estate dan divisi\n/rekap semua — seluruh periode\n/tanya [pertanyaan] — analisis AI\n/ringkasan — ringkasan AI\n/aiprovider — status provider AI";
  sendMessage(chatId, msg, replyTo);
}
function handleCommand(message, text, chatId) {
  var normalized = normalisasiTeksQC_(text).trim(), args = normalized.split(/\s+/), command = String(args[0] || "").split("@")[0].toLowerCase();
  if (command === "/start" || command === "/help") kirimBantuanCommand_(chatId, message.message_id);
  else if (command === "/format") sendMessage(chatId, formatLaporanTelegram_(), message.message_id);
  else if (command === "/cek") { if (args.length < 3) return sendMessage(chatId, "⚠️ Gunakan: /cek [Estate] [Divisi]\nContoh: /cek TIE 7", message.message_id); var f=qcCommandFilterAudit_(args);if(!f.divisi)return sendMessage(chatId,"⚠️ Tambahkan divisi setelah nama estate. Contoh: /cek BBE 1 3",message.message_id);cekDataTemuan(chatId, f.estate, f.divisi, message.message_id); }
  else if (command === "/rekap") { sendMessage(chatId, "⏳ Menyiapkan rekap data QC…", message.message_id); var filter=qcCommandFilterAudit_(args),semua=filter.semua,estate=filter.estate,divisi=filter.divisi; sendMessage(chatId, buatRekapQC_(estate, divisi, semua), message.message_id); }
  else if (command === "/tanya") { if (args.length < 2) return sendMessage(chatId, "⚠️ Gunakan: /tanya [pertanyaan]", message.message_id); sendMessage(chatId, "🤖 Sedang menganalisis data…", message.message_id); jawabPertanyaanAI(chatId, normalized.substring(args[0].length).trim(), message.message_id); }
  else if (command === "/ringkasan") { sendMessage(chatId, "🤖 Sedang membuat ringkasan AI…", message.message_id); buatRingkasanAI(chatId, message.message_id); }
  else if (command === "/aiprovider") { if (args.length < 2) { var current = String(props.getProperty("AI_PROVIDER_TEKS") || "gemini").toLowerCase(); return sendMessage(chatId, "🤖 Provider AI: " + current + "\nGemini: " + (geminiKey ? "aktif" : "belum diisi") + "\nDeepSeek: " + (deepseekKey ? "aktif" : "belum diisi"), message.message_id); } if(!qcAdminTelegramAudit_(message))return sendMessage(chatId,"⛔ Hanya admin grup atau Telegram Admin ID terdaftar yang boleh mengganti provider AI.",message.message_id);var pilihan = String(args[1]).toLowerCase(); if (["gemini", "deepseek"].indexOf(pilihan) === -1) return sendMessage(chatId, "⚠️ Gunakan: /aiprovider gemini atau /aiprovider deepseek", message.message_id); props.setProperty("AI_PROVIDER_TEKS", pilihan); sendMessage(chatId, "✅ Provider AI diganti ke " + pilihan + ".", message.message_id); }
  else { sendMessage(chatId, "⚠️ Perintah tidak dikenal: " + qcAmanTelegram_(command), message.message_id); kirimBantuanCommand_(chatId, message.message_id); }
}
function ujiRekapV82() {
  var out = buatRekapQC_("", "", true);
  if (out.indexOf("Total laporan:") === -1) throw new Error("Rekap tidak terbentuk");
  console.log(out.substring(0, 1000)); return out;
}


// V83: template /format siap salin untuk caption Telegram.
// FA-SA adalah nama Field Assistant/Senior Assistant selaku PIC divisi.
function formatLaporanTelegram_() {
  return "📝 *FORMAT LAPORAN QC*\n\n" +
    "Tekan lama teks di dalam kotak lalu pilih *Salin/Copy*. Isi datanya dan kirim sebagai caption foto.\n\n" +
    "```\n" +
    "#QC\n" +
    "Estate: \n" +
    "Divisi: \n" +
    "Blok: \n" +
    "FA-SA: \n" +
    "Temuan: \n" +
    "UOM: \n" +
    "Status: Open\n" +
    "```\n\n" +
    "👤 *FA-SA* diisi nama *Field Assistant* atau *Senior Assistant* yang menjadi PIC divisi tersebut.\n" +
    "Contoh: `FA-SA: Dapot Hasudungan`\n\n" +
    "📍 Koordinat GPS dari metadata (EXIF) file foto asli dibaca terlebih dahulu. Kirim sebagai File/Dokumen untuk menjaga metadata. Jika GPS tidak tersedia, sistem membaca tulisan koordinat pada stamp foto. Jika perlu, kirim lokasi Telegram sebelum foto atau tambahkan `Lat:` dan `Long:` pada caption.\n" +
    "Status yang digunakan: `Open` atau `Close`.";
}

function ujiFormatV83() {
  var out = formatLaporanTelegram_();
  if (out.indexOf("#QC") === -1 || out.indexOf("FA-SA: " ) === -1) {
    throw new Error("Template laporan tidak lengkap");
  }
  console.log(out);
  return out;
}


/* V84: dukungan informasi foto/video dashboard dan laporan video Telegram. */
function getFotoJSON(inputUrl,tokenSesi) {
  try {
    if(!validasiToken(tokenSesi))return jsonResponse({ok:false,error:'Sesi tidak valid.',dataUri:null});
    var fileId=ekstrakFileIdDrive(inputUrl);if(!fileId)throw Error('ID file Drive tidak valid.');
    var rows=JSON.parse(getDataJSON(tokenSesi).getContent());
    if(!Array.isArray(rows)||!rows.some(function(r){return String(r.foto||'').split(/\s+/).some(function(url){return ekstrakFileIdDrive(url)===fileId;});}))return jsonResponse({ok:false,error:'Media tidak ditemukan dalam laporan yang boleh Anda akses.',dataUri:null});
    var file=DriveApp.getFileById(fileId),mimeType=String(file.getMimeType()||'application/octet-stream'),isVideo=mimeType.indexOf('video/')===0;
    return jsonResponse({ok:true,dataUri:ambilThumbnailBase64ViaAPI(fileId,900),mimeType:mimeType,isVideo:isVideo,name:file.getName(),size:file.getSize(),directUrl:isVideo?'https://drive.google.com/uc?export=download&id='+fileId:''});
  }catch(e){return jsonResponse({ok:false,error:e.message,dataUri:null});}
}
function qcMediaTelegramV84_(message){var media=message.video||message.animation||message.document||null;if(message.photo&&message.photo.length)return{fileId:message.photo[message.photo.length-1].file_id,jenis:"foto",thumbnailId:""};if(!media)return{fileId:"",jenis:"tanpa media",thumbnailId:""};var mime=String(media.mime_type||"").toLowerCase(),isVideo=!!message.video||!!message.animation||mime.indexOf("video/")===0,thumb=media.thumbnail||media.thumb||null;return{fileId:media.file_id||"",jenis:isVideo?"video":"dokumen/foto",thumbnailId:thumb&&thumb.file_id?thumb.file_id:""}}
function prosesData(message,text,chatId){try{var media=qcMediaTelegramV84_(message||{});sendMessage(chatId,"🔄 Menyimpan laporan"+(media.jenis!=="tanpa media"?" dan "+media.jenis:"")+" serta membaca koordinat…",message.message_id);var mediaInfo=null,ocrInfo=null,mediaUrl="-";if(media.fileId){mediaInfo=ambilFotoBlob(media.fileId);if(!mediaInfo)throw new Error("Media Telegram gagal diambil; laporan belum disimpan. Kirim ulang file.");if(mediaInfo)mediaUrl=simpanBlobKeDrive(mediaInfo,mediaInfo.ext,"QC_"+Date.now());if(media.jenis==="video"&&media.thumbnailId)ocrInfo=ambilFotoBlob(media.thumbnailId);else if(media.jenis!=="video")ocrInfo=mediaInfo}var hasil=simpanLaporanV81_(message,text,chatId,ocrInfo,mediaUrl),msg="✅ Laporan *"+hasil.fields.temuan+"* di Blok *"+hasil.fields.blok+"* tersimpan pada baris "+hasil.row+"."+"\n📎 Media: "+media.jenis+" | 📍 Sumber: "+hasil.koor.sumber+" | Status: *"+hasil.koor.status+"*";if(hasil.koor.lat!=="")msg+="\n"+Number(hasil.koor.lat).toFixed(6)+", "+Number(hasil.koor.long).toFixed(6);sendMessage(chatId,msg,message.message_id)}catch(e){logError("prosesData V84",e.message,normalisasiTeksQC_(text));sendMessage(chatId,"❌ Laporan gagal disimpan: "+e.message,message.message_id)}}
function ujiMediaV84(){var p=qcMediaTelegramV84_({video:{file_id:"video-1",mime_type:"video/mp4",thumbnail:{file_id:"thumb-1"}}});if(p.jenis!=="video"||p.fileId!=="video-1"||p.thumbnailId!=="thumb-1")throw new Error("Parser video V84 gagal");var f=qcMediaTelegramV84_({photo:[{file_id:"kecil"},{file_id:"besar"}]});if(f.jenis!=="foto"||f.fileId!=="besar")throw new Error("Parser foto V84 gagal");console.log("Parser media V84 OK");return true}
