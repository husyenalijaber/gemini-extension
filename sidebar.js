// ── Account Switcher ──────────────────────────────────────────────────────
const ACCT_COLORS = ['#4285F4','#EA4335','#FBBC05','#34A853','#9C27B0','#FF6D00'];
const DEFAULT_SLOTS = 10;
let currentAuthUser = 0, detectedEmails = {};

function geminiUrl(au){return au===0?'https://gemini.google.com/app':`https://gemini.google.com/app?authuser=${au}`;}
function updateAvatar(au){
  const e=detectedEmails[au],el=document.getElementById('acctAvatar');
  el.textContent=e?e[0].toUpperCase():String(au);
  el.style.background=`linear-gradient(135deg,${ACCT_COLORS[au%ACCT_COLORS.length]},${ACCT_COLORS[(au+2)%ACCT_COLORS.length]})`;
}
function loadFrame(au){
  currentAuthUser=au;const f=document.getElementById('geminiFrame');
  f.removeAttribute('src');setTimeout(()=>{f.src=geminiUrl(au);},50);
  updateAvatar(au);chrome.storage.local.set({geminiActiveAuthUser:au});renderAccountList();
}
function renderAccountList(){
  const list=document.getElementById('acctList');list.innerHTML='';
  const known=Object.keys(detectedEmails).map(Number);
  const n=known.length>0?Math.max(...known,currentAuthUser,DEFAULT_SLOTS-1)+1:DEFAULT_SLOTS;
  for(let i=0;i<n;i++){
    const email=detectedEmails[i],label=email||`Akun #${i}${i===0?' (default)':''}`;
    const item=document.createElement('div');item.className='acct-item'+(i===currentAuthUser?' selected':'');
    const av=document.createElement('div');av.className='acct-avatar-sm';
    av.style.background=`linear-gradient(135deg,${ACCT_COLORS[i%ACCT_COLORS.length]},${ACCT_COLORS[(i+2)%ACCT_COLORS.length]})`;
    av.textContent=email?email[0].toUpperCase():String(i);
    const sp=document.createElement('span');sp.className='acct-item-label';sp.title=label;sp.textContent=label;
    item.appendChild(av);item.appendChild(sp);
    if(i===currentAuthUser){const ck=document.createElement('span');ck.className='acct-check';ck.textContent='✓';item.appendChild(ck);}
    item.addEventListener('click',()=>{closeDropdown();loadFrame(i);});list.appendChild(item);
  }
}
function closeDropdown(){document.getElementById('acctDropdown').classList.remove('open');document.getElementById('acctBtn').classList.remove('active');}
document.getElementById('acctBtn').addEventListener('click',e=>{
  e.stopPropagation();
  const open=document.getElementById('acctDropdown').classList.toggle('open');
  document.getElementById('acctBtn').classList.toggle('active',open);
  if(open)renderAccountList();
});
document.addEventListener('click',e=>{if(!document.getElementById('acctWrapper').contains(e.target))closeDropdown();});
chrome.storage.onChanged.addListener((ch,area)=>{
  if(area!=='local'||!ch.geminiDetectedEmails)return;
  detectedEmails=ch.geminiDetectedEmails.newValue||{};updateAvatar(currentAuthUser);
  if(document.getElementById('acctDropdown').classList.contains('open'))renderAccountList();
});
chrome.storage.local.get(['geminiActiveAuthUser','geminiDetectedEmails'],({geminiActiveAuthUser:s,geminiDetectedEmails:e})=>{
  currentAuthUser=s??0;detectedEmails=e||{};updateAvatar(currentAuthUser);
  if(currentAuthUser!==0)document.getElementById('geminiFrame').src=geminiUrl(currentAuthUser);
});
document.getElementById('refreshBtn').addEventListener('click',()=>loadFrame(currentAuthUser));

// ── Helpers ───────────────────────────────────────────────────────────────
function setBtn(btn,html,off=true){btn.innerHTML=html;btn.disabled=off;btn.style.opacity=off?'0.5':'1';}
function resetBtn(btn,orig,ms=2500){setTimeout(()=>{btn.innerHTML=orig;btn.disabled=false;btn.style.opacity='1';},ms);}

function dataUrlToPngBlob(dataUrl){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
        const ctx=c.getContext('2d');if(!ctx){reject(new Error('canvas null'));return;}
        ctx.drawImage(img,0,0);
        c.toBlob(b=>b?resolve(b):reject(new Error('toBlob null')),'image/png');
      }catch(e){reject(e);}
    };
    img.onerror=()=>reject(new Error('Image load failed'));
    img.src=dataUrl;
  });
}

// ── Auto-send toggle ──────────────────────────────────────────────────────
// State disimpan ke storage supaya persist antar sesi.
// Kalau ON:
//   • ⌘V → paste ke Gemini → Enter otomatis
//   • Foto → screenshot → paste → Enter otomatis (1 klik full flow)
let autoSend = false;

function updateAutoSendUI(){
  const btn = document.getElementById('autoSendBtn');
  const lbl = document.getElementById('autoSendLabel');
  if(autoSend){
    btn.style.borderColor = '#34A853';
    btn.style.color       = '#34A853';
    btn.title = 'Auto-send: ON — klik Foto langsung screenshot+paste+kirim';
    lbl.textContent = 'Auto ●';
  } else {
    btn.style.borderColor = '';
    btn.style.color       = '';
    btn.title = 'Auto-send: OFF — aktifkan agar paste langsung kirim otomatis';
    lbl.textContent = 'Auto';
  }
}

chrome.storage.local.get('autoSend',({autoSend:saved})=>{
  autoSend = saved ?? false;
  updateAutoSendUI();
});

document.getElementById('autoSendBtn').addEventListener('click',()=>{
  autoSend = !autoSend;
  chrome.storage.local.set({autoSend});
  updateAutoSendUI();
});

// Helper: kirim postMessage ke iframe Gemini
function triggerGeminiPaste(shouldAutoSend){
  document.getElementById('geminiFrame').contentWindow.postMessage(
    { type: 'GEMINI_PASTE', autoSend: shouldAutoSend },
    'https://gemini.google.com'
  );
}

// ── Scrap Teks ────────────────────────────────────────────────────────────
document.getElementById('scrapeBtn').addEventListener('click',async()=>{
  const btn=document.getElementById('scrapeBtn'),orig=btn.innerHTML;
  setBtn(btn,'⌛ Scraping...');
  try{
    const tabs=await chrome.tabs.query({active:true,currentWindow:true});
    const tab=tabs.find(t=>t.id&&/^https?:\/\//.test(t.url||''));
    if(!tab)throw new Error('Tidak ada tab http aktif');
    const[res]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
      let out=document.body.innerText.trim(),idx=0;
      for(const fr of document.querySelectorAll('iframe')){
        try{const d=fr.contentDocument||fr.contentWindow?.document;if(!d?.body)continue;const t=d.body.innerText.trim();if(t)out+=`\n\n── iframe ${fr.title||fr.id||idx++} ──\n${t}`;}catch(_){}
      }
      const alts=[...document.querySelectorAll('img[alt]')].map(i=>i.alt.trim()).filter(s=>s.length>3);
      if(alts.length)out+=`\n\n── Alt text ──\n${alts.join('\n')}`;
      return out.slice(0,30000);
    }});
    const text=res?.result?.trim();if(!text)throw new Error('Halaman kosong');
    let ok=false;
    try{await navigator.clipboard.writeText(`Sumber: ${tab.title||''} — ${tab.url}\n\n${text}`);ok=true;}
    catch{const ta=Object.assign(document.createElement('textarea'),{value:`Sumber: ${tab.title||''} — ${tab.url}\n\n${text}`,style:'position:fixed;opacity:0'});document.body.appendChild(ta);ta.focus();ta.select();ok=document.execCommand('copy');document.body.removeChild(ta);}
    setBtn(btn,ok?'✓ Teks disalin!':'⚠ Gagal copy');
  }catch(e){setBtn(btn,'⚠ '+(e.message?.slice(0,24)||'Error'));}
  resetBtn(btn,orig);
});

// ── Foto → screenshot → copy ke clipboard ────────────────────────────────
// Kalau auto-send ON: setelah copy, otomatis trigger paste+send ke Gemini
// = cukup 1 klik Foto untuk full flow screenshot → jawab soal.
document.getElementById('screenshotBtn').addEventListener('click', async () => {
  const btn=document.getElementById('screenshotBtn'), orig=btn.innerHTML;
  setBtn(btn,'⌛ Mengambil...');

  // ClipboardItem dibuat SEBELUM await pertama (user gesture masih aktif)
  let resolveBlob, rejectBlob;
  const blobPromise = new Promise((res,rej)=>{ resolveBlob=res; rejectBlob=rej; });
  let clipboardOk = false;
  const clipWrite = navigator.clipboard
    .write([new ClipboardItem({'image/png': blobPromise})])
    .then(()=>{ clipboardOk=true; })
    .catch(e=>console.warn('[Gemini ext] clipboard.write:',e.message));

  try{
    const resp = await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Timeout')),10000);
      chrome.runtime.sendMessage({type:'TAKE_SCREENSHOT'},r=>{
        clearTimeout(timer);
        if(chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(r);
      });
    });
    if(!resp?.ok||!resp.dataUrl) throw new Error(resp?.error||'Screenshot kosong');

    setBtn(btn,'⌛ Memproses...');
    const blob = await dataUrlToPngBlob(resp.dataUrl);
    resolveBlob(blob);
    await clipWrite;

    if(autoSend){
      // Auto-send ON: paste ke Gemini + kirim otomatis
      setBtn(btn,'⌛ Mengirim...');
      setTimeout(()=>triggerGeminiPaste(true), 300);
      setBtn(btn,'✓ Terkirim!');
    } else {
      setBtn(btn, clipboardOk ? '✓ Foto disalin! Ctrl+V ke Gemini' : '⚠ Clipboard gagal');
    }

  }catch(e){
    rejectBlob(e);
    console.error('[Gemini ext] screenshot:',e.message);
    setBtn(btn,'⚠ '+(e.message?.slice(0,26)||'Error'));
  }
  resetBtn(btn,orig,3000);
});

// ── ⌘V: paste clipboard → Gemini input ───────────────────────────────────
// Kirim postMessage ke content script dalam iframe.
// autoSend flag menentukan apakah setelah paste langsung Enter atau tidak.
document.getElementById('pasteBtn').addEventListener('click',()=>{
  const btn=document.getElementById('pasteBtn'), orig=btn.innerHTML;
  try{
    triggerGeminiPaste(autoSend);
    setBtn(btn, autoSend ? '⌛ Paste + kirim...' : '✓ Paste!');
  }catch(e){
    console.error('[Gemini ext] postMessage gagal:',e.message);
    setBtn(btn,'⚠ Gagal');
  }
  resetBtn(btn,orig,1500);
});
