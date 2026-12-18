/* V150: isi konfigurasi peta saat header estate atau GambarURL diedit. */
function qcV150Nilai_(sh,col,key){var r=cariBarisKunci(sh,key);return r?sh.getRange(r,col).getValue():"";}
function qcV150Tulis_(sh,col,data){Object.keys(data).forEach(function(k){sh.getRange(cariAtauBuatBarisKunci(sh,k),col).setValue(data[k]);});}
function qcV150GeoPdf_(blob){
  var raw=blob.getDataAsString("ISO-8859-1"),pg=raw.match(/\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/),vp=raw.match(/\/BBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\][\s\S]{0,500}?\/Measure\s+(\d+)\s+0\s+R/);
  if(!pg||!vp)return null;
  var m=raw.match(new RegExp("\\b"+vp[5]+"\\s+0\\s+obj\\s*<<([\\s\\S]*?)>>\\s*endobj"));if(!m)return null;
  var g=m[1].match(/\/GPTS\s*\[([^\]]+)\]/),l=m[1].match(/\/LPTS\s*\[([^\]]+)\]/);if(!g||!l)return null;
  var a=g[1].trim().split(/\s+/).map(Number),b=l[1].trim().split(/\s+/).map(Number);if(a.length<8||a.length!==b.length||a.some(function(n){return !isFinite(n);})||b.some(function(n){return !isFinite(n);}))return null;
  var w=Number(pg[3])-Number(pg[1]),h=Number(pg[4])-Number(pg[2]),x0=Number(vp[1]),yt=Number(vp[2]),x1=Number(vp[3]),yb=Number(vp[4]);if(!(w>0&&h>0&&x1>x0&&yt>yb))return null;
  var s=2200/w,p=[];for(var i=0;i<a.length;i+=2){var lx=b[i],ly=b[i+1],px=x0+lx*(x1-x0),py=yb+(1-ly)*(yt-yb);p.push({lat:a[i],long:a[i+1],lx:lx,ly:ly,x:px*s,y:(h-py)*s});}
  var tl=p.slice().sort(function(x,y){return x.lx+x.ly-y.lx-y.ly;})[0],br=p.slice().sort(function(x,y){return y.lx+y.ly-x.lx-x.ly;})[0];if(Math.abs(tl.x-br.x)<1||Math.abs(tl.y-br.y)<1||Math.abs(tl.lat-br.lat)<.000001||Math.abs(tl.long-br.long)<.000001)return null;
  return {lebar:2200,tinggi:Math.round(h*s),r1:tl,r2:br,minLat:Math.min.apply(null,p.map(function(x){return x.lat;})),maxLat:Math.max.apply(null,p.map(function(x){return x.lat;})),minLng:Math.min.apply(null,p.map(function(x){return x.long;})),maxLng:Math.max.apply(null,p.map(function(x){return x.long;}))};
}
function qcV150Provinsi_(estate,lama,lat,lng){
  if(lama)return lama;var e=normalisasiEstate_(estate);if(typeof QC_V4_ESTATE!=="undefined")for(var i=0;i<QC_V4_ESTATE.length;i++)if(normalisasiEstate_(QC_V4_ESTATE[i][1])===e)return QC_V4_ESTATE[i][0];
  if(lat>0&&lat<6&&lng>95&&lng<101)return "Sumatera Utara";if(lat>-1&&lat<3&&lng>99&&lng<104)return "Riau";if(lat>-5&&lat<1&&lng>104&&lng<108)return "Bangka";if(lat>-5&&lat<1&&lng>110&&lng<116)return "Kalimantan Tengah";return "";
}
function qcKalibrasiKolomPetaV150_(sh,col,paksa){
  var estate=String(sh.getRange(barisEstateHeader(sh),col).getValue()||"").trim(),url=String(qcV150Nilai_(sh,col,"GambarURL")||"").trim();if(!estate||!url)throw new Error("Nama Estate dan GambarURL wajib diisi.");
  var lama=ambilKonfigPetaUntukEstate(estate),full=["GambarLebar","GambarTinggi","Ref1_Lat","Ref1_Long","Ref1_PixelX","Ref1_PixelY","Ref2_Lat","Ref2_Long","Ref2_PixelX","Ref2_PixelY","BatasMinLat","BatasMaxLat","BatasMinLong","BatasMaxLong"].every(function(k){return lama[k]!==""&&lama[k]!==null&&typeof lama[k]!=="undefined";});if(full&&!paksa)return "LEWATI";
  var id=ekstrakFileIdDrive(url);if(!id)throw new Error("GambarURL bukan link Google Drive yang valid.");var blob=DriveApp.getFileById(id).getBlob(),geo=String(blob.getContentType()||"").toLowerCase()==="application/pdf"?qcV150GeoPdf_(blob):null,data,prov;
  if(geo){
    prov=qcV150Provinsi_(estate,lama.Provinsi,(geo.minLat+geo.maxLat)/2,(geo.minLng+geo.maxLng)/2);data={GambarLebar:geo.lebar,GambarTinggi:geo.tinggi,Ref1_Lat:geo.r1.lat,Ref1_Long:geo.r1.long,Ref1_PixelX:geo.r1.x,Ref1_PixelY:geo.r1.y,Ref2_Lat:geo.r2.lat,Ref2_Long:geo.r2.long,Ref2_PixelX:geo.r2.x,Ref2_PixelY:geo.r2.y,BatasMinLat:geo.minLat,BatasMaxLat:geo.maxLat,BatasMinLong:geo.minLng,BatasMaxLong:geo.maxLng,BatasCatatan:"Otomatis dari metadata geospasial PDF - WGS 1984",KalibrasiStatus:"OTOMATIS_PDF | Georeferensi PDF (GPTS/LPTS) terbaca."};
  }else{
    if(props.getProperty("AUTO_MAP_AI_ENABLED")!=="YA")throw new Error("Otomasi AI belum diaktifkan.");var media=qcSiapkanMediaPetaV112_(id),ai=qcAnalisisGridPetaV111_(media.blob,estate),d=media.dim,r1={lat:Number(ai.ref1.lat),long:Number(ai.ref1.long),x:Number(ai.ref1.x),y:Number(ai.ref1.y)},r2={lat:Number(ai.ref2.lat),long:Number(ai.ref2.long),x:Number(ai.ref2.x),y:Number(ai.ref2.y)},bb=qcBatasPetaV114_(d,r1,r2);prov=qcV150Provinsi_(estate,lama.Provinsi,(bb.BatasMinLat+bb.BatasMaxLat)/2,(bb.BatasMinLong+bb.BatasMaxLong)/2);data={GambarLebar:d.lebar,GambarTinggi:d.tinggi,Ref1_Lat:r1.lat,Ref1_Long:r1.long,Ref1_PixelX:r1.x*d.lebar,Ref1_PixelY:r1.y*d.tinggi,Ref2_Lat:r2.lat,Ref2_Long:r2.long,Ref2_PixelX:r2.x*d.lebar,Ref2_PixelY:r2.y*d.tinggi,BatasMinLat:bb.BatasMinLat,BatasMaxLat:bb.BatasMaxLat,BatasMinLong:bb.BatasMinLong,BatasMaxLong:bb.BatasMaxLong,BatasCatatan:"Otomatis dari grid peta - WGS 1984",KalibrasiStatus:"OTOMATIS_AI "+ai.confidence+(ai.catatan?" | "+ai.catatan:"")};
  }
  if(prov)data.Provinsi=prov;qcV150Tulis_(sh,col,data);return "OK: "+estate;
}
function autoKalibrasiPetaSaatEditV150(e){
  if(!e||!e.range||e.range.getSheet().getName()!=="Config_Peta")return;var sh=e.range.getSheet(),head=barisEstateHeader(sh),url=cariBarisKunci(sh,"GambarURL"),r0=e.range.getRow(),r1=r0+e.range.getNumRows()-1;if(!(r0<=head&&r1>=head)&&!(r0<=url&&r1>=url))return;
  var lock=LockService.getScriptLock();try{lock.waitLock(20000);for(var c=e.range.getColumn(),end=c+e.range.getNumColumns()-1;c<=end;c++){var estate=String(sh.getRange(head,c).getValue()||"").trim(),gambar=String(sh.getRange(url,c).getValue()||"").trim();if(!estate||!gambar){if(estate||gambar)sh.getRange(cariAtauBuatBarisKunci(sh,"KalibrasiStatus"),c).setValue("MENUNGGU: isi Nama Estate dan GambarURL.");continue;}try{qcKalibrasiKolomPetaV150_(sh,c,true);}catch(err){sh.getRange(cariAtauBuatBarisKunci(sh,"KalibrasiStatus"),c).setValue("PERLU MANUAL: "+err.message);logError("autoKalibrasiPetaSaatEditV150",err.message,e.range.getA1Notation());}}}finally{try{lock.releaseLock();}catch(ignore){}}
}
function aktifkanOtomasiPetaV150(){props.setProperty("AUTO_MAP_AI_ENABLED","YA");ScriptApp.getProjectTriggers().forEach(function(t){if(["autoKalibrasiPetaSaatEditV111","autoKalibrasiPetaSaatEditV150"].indexOf(t.getHandlerFunction())!==-1)ScriptApp.deleteTrigger(t);});ScriptApp.newTrigger("autoKalibrasiPetaSaatEditV150").forSpreadsheet(sheetID).onEdit().create();return "Otomasi peta V150 aktif.";}
function ujiOtomasiPetaV150(){if(qcV150Provinsi_("SMU","",3.5,98.2)!=="Sumatera Utara")throw new Error("Katalog SMU gagal.");return aktifkanOtomasiPetaV150();}