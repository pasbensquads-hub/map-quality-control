/*
 * QC MAP V87 - Moris interactive pet untuk tab Tanya AI.
 * UI-only: tidak mengubah proses Telegram, penyimpanan data, atau API AI.
 */

if (typeof DASHBOARD_HTML_TEMPLATE !== "undefined") {
  DASHBOARD_HTML_TEMPLATE = DASHBOARD_HTML_TEMPLATE
    .replace("</style>", `
/* V87 Moris AI Pet */
.moris-pet-zone { display:flex; flex-direction:column; align-items:center; justify-content:center; padding:12px 14px 5px; background:linear-gradient(180deg,#f0fdf4 0%,rgba(240,253,244,0) 100%); }
.moris-pet-bubble { position:relative; max-width:250px; margin:0 0 5px; padding:8px 14px; border:1px solid #bbf7d0; border-radius:16px 16px 16px 4px; background:#fff; color:#14532d; font-size:13px; font-weight:800; text-align:center; box-shadow:0 5px 15px rgba(20,83,45,.10); transition:opacity .2s ease,transform .2s ease; }
.moris-pet-bubble::after { content:""; position:absolute; left:23px; bottom:-7px; width:12px; height:12px; background:#fff; border-right:1px solid #bbf7d0; border-bottom:1px solid #bbf7d0; transform:rotate(45deg); }
.moris-pet-button { appearance:none; border:0; background:transparent; padding:0; margin:0; cursor:pointer; border-radius:28px; line-height:0; touch-action:manipulation; }
.moris-pet-button:focus-visible { outline:3px solid #22c55e; outline-offset:3px; }
.moris-pet-img { display:block; width:112px; height:auto; filter:drop-shadow(0 8px 7px rgba(15,23,42,.18)); transform-origin:50% 100%; transition:filter .2s ease; }
.moris-pet-button:hover .moris-pet-img { filter:drop-shadow(0 10px 10px rgba(15,23,42,.23)) saturate(1.08); }
.moris-pet-zone.is-tapped .moris-pet-img { animation:morisTapV87 .6s ease; }
.moris-pet-zone.is-thinking .moris-pet-img { animation:morisThinkV87 .9s ease-in-out infinite alternate; filter:drop-shadow(0 8px 9px rgba(124,58,237,.28)); }
.moris-pet-zone.is-answer .moris-pet-img { animation:morisAnswerV87 .8s ease; }
@keyframes morisTapV87 { 0%,100%{transform:translateY(0) rotate(0)} 35%{transform:translateY(-8px) rotate(-3deg)} 65%{transform:translateY(-3px) rotate(3deg)} }
@keyframes morisThinkV87 { from{transform:translateY(0) scale(1)} to{transform:translateY(-4px) scale(1.025)} }
@keyframes morisAnswerV87 { 0%,100%{transform:scale(1)} 35%{transform:scale(1.08)} 65%{transform:scale(.98)} }
body[data-theme="dark"] .moris-pet-zone { background:linear-gradient(180deg,#123423 0%,rgba(18,52,35,0) 100%); }
body[data-theme="dark"] .moris-pet-bubble { background:#1f2937; color:#bbf7d0; border-color:#2f855a; }
body[data-theme="dark"] .moris-pet-bubble::after { background:#1f2937; border-color:#2f855a; }
@media (max-width:640px) {
  .moris-pet-zone { padding:8px 8px 2px; }
  .moris-pet-img { width:92px; }
  .moris-pet-bubble { padding:7px 12px; font-size:12.5px; margin-bottom:3px; }
  #pane-ai .ai-shell { height:calc(100vh - 150px); min-height:510px; }
  #pane-ai .ai-messages { padding-top:10px; }
}
</style>`)
    .replace('<div class="ai-messages" id="aiMessages">', `<div class="moris-pet-zone" id="morisPetZoneV87" aria-live="polite">
  <div class="moris-pet-bubble" id="morisPetBubbleV87">hai tanya QC</div>
  <button class="moris-pet-button" id="morisPetButtonV87" type="button" aria-label="Moris, asisten QC. Tekan untuk menyapa.">
    <img class="moris-pet-img" id="morisPetImgV87" alt="Animasi Moris melambaikan tangan" src="data:image/webp;base64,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">
  </button>
</div>
<div class="ai-messages" id="aiMessages">`)
    .replace("</body>", `<script>
(function(){
  function zone(){ return document.getElementById('morisPetZoneV87'); }
  function bubble(){ return document.getElementById('morisPetBubbleV87'); }
  function say(text,state){
    var z=zone(),b=bubble(); if(!z||!b)return;
    b.textContent=text;
    z.classList.remove('is-tapped','is-thinking','is-answer');
    if(state)z.classList.add(state);
  }
  function greet(){
    say('hai tanya QC','is-tapped');
    setTimeout(function(){var z=zone();if(z)z.classList.remove('is-tapped');},700);
  }
  function bindMoris(){
    var z=zone(),b=bubble(),btn=document.getElementById('morisPetButtonV87');
    if(!z||!b||!btn||z.getAttribute('data-bound')==='1')return;
    z.setAttribute('data-bound','1'); btn.addEventListener('click',greet);
    var input=document.getElementById('aiInput');
    if(input){input.addEventListener('focus',function(){if(!z.classList.contains('is-thinking'))say('Silakan tanya tentang QC','');});}
    var typing=document.getElementById('aiTyping');
    if(typing){new MutationObserver(function(){
      var active=getComputedStyle(typing).display!=='none';
      if(active)say('Moris sedang berpikir...','is-thinking');
      else if(z.classList.contains('is-thinking')){say('Jawaban sudah siap','is-answer');setTimeout(function(){var q=zone();if(q)q.classList.remove('is-answer');},850);}
    }).observe(typing,{attributes:true,attributeFilter:['style','class']});}
    var messages=document.getElementById('aiMessages');
    if(messages){new MutationObserver(function(records){
      var bot=false;records.forEach(function(r){Array.prototype.forEach.call(r.addedNodes,function(n){if(n.nodeType===1&&n.classList.contains('bot'))bot=true;});});
      if(bot&&!z.classList.contains('is-thinking')){say('Ini jawaban QC untuk kamu','is-answer');setTimeout(function(){var q=zone();if(q)q.classList.remove('is-answer');},850);}
    }).observe(messages,{childList:true});}
    var tab=document.querySelector('[data-tab="ai"]');if(tab)tab.addEventListener('click',function(){setTimeout(greet,100);});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindMoris);else bindMoris();
  window.addEventListener('load',function(){setTimeout(bindMoris,300);});
})();
</script></body>`);
}

