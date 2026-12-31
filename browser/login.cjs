const {ipcRenderer}=require('electron')
if(process.isMainFrame&&['https://penyedia.inaproc.id','https://akun.inaproc.id'].includes(location.origin)){
 // Inspect only messages already displayed in this tab. No request or form submission.
 let timer,reported=false
 function scheduleCheck(){
  if(timer||reported||document.hidden)return
  timer=setTimeout(()=>{
   timer=null
   if(document.hidden||!document.body)return
   if(/Akun Telah Keluar|Anda terdeteksi keluar dari salah satu platform pengadaan|sesi (?:login )?(?:Anda )?(?:telah |sudah )?(?:berakhir|kedaluwarsa|kadaluarsa|habis)|silakan (?:login|masuk) (?:ulang|kembali)/i.test(document.body.innerText)){
    reported=true
    ipcRenderer.send('session-ended')
   }
  },500)
 }
 ipcRenderer.on('check-session-message',()=>{reported=false;scheduleCheck()})
 document.addEventListener('visibilitychange',scheduleCheck)
 window.addEventListener('DOMContentLoaded',()=>{
  new MutationObserver(scheduleCheck).observe(document.body,{childList:true,characterData:true,subtree:true})
  scheduleCheck()
 },{once:true})
}
const passwordPortal=location.origin==='https://login-akun.inaproc.id'
if(process.isMainFrame&&(passwordPortal||location.origin==='https://daftar-akun.inaproc.id')){
 const touched=new WeakSet(),attempts=new WeakMap()
 let timer,busy=false,again=false,manual=false,last='',ready=false
 const valid=()=>passwordPortal?/^\/u\/login\/?$/.test(location.pathname):/^\/(?:id\/|en\/)?login(?:\/(?:password|kata-sandi))?\/?$/.test(location.pathname)
 function status(code){
  if(code!==last){last=code;ipcRenderer.send('fill-status',code)}
 }
 function visible(i){
  return i.isConnected&&i.getClientRects().length>0&&getComputedStyle(i).visibility==='visible'
 }
 // Named form controls (e.g. the submit button named "action") can shadow form.action.
 const getAction=Object.getOwnPropertyDescriptor(HTMLFormElement.prototype,'action').get
 function sameOriginForm(input){
  if(!input.form)return true
  try{return new URL(getAction.call(input.form)||location.href).origin===location.origin}
  catch{return false}
 }
 function usable(i){
  if(!visible(i)||i.disabled||i.readOnly)return false
  if(!sameOriginForm(i))return false
  return !/otp|one-time-code|new-password|confirm|konfirmasi|verifikasi|\bpin\b/i.test(
   [i.autocomplete,i.name,i.id,i.placeholder,i.getAttribute('aria-label')].join(' '))
 }
 function identities(){
  return [...document.querySelectorAll('input')].filter(i=>i.type==='email'||
   (['text','hidden','tel'].includes(i.type)&&/email|e-mail|username|namapengguna@gmail\.com/i.test(
    [i.name,i.id,i.placeholder,i.autocomplete,i.getAttribute('aria-label'),...Array.from(i.labels||[],l=>l.textContent)].join(' '))))
 }
 function identityMatches(input,email){
  const expected=email.trim().toLowerCase()
  const all=identities().filter(i=>i.value.trim())
  const shown=all.filter(visible)
  const relevant=shown.length?shown:all.filter(i=>i.form===input.form)
  if(relevant.some(i=>i.value.trim().toLowerCase()!==expected))return false
  return !passwordPortal||relevant.length>0
 }
 async function fill(force){
  if(!valid())return
  const passwords=[...document.querySelectorAll('input[type=password]')].filter(visible)
  const emailFields=identities().filter(usable)
  const isPass=passwords.length>0&&!(emailFields.length===1&&!emailFields[0].value)
  const field=isPass?'password':'email'
  const targets=isPass?passwords:emailFields
  if(targets.length!==1){status(targets.length?'multiple':'waiting');return}
  const input=targets[0]
  if(input.value){status(isPass?'filled':'email');return}
  if(!usable(input)){status('blocked');return}
  if(!force&&(touched.has(input)||(attempts.get(input)||0)>=3)){status('manual');return}
  const data=await ipcRenderer.invoke('login-fill',field)
  if(!valid()||!input.isConnected||input.value||(!force&&touched.has(input)))return
  if(!data?.[field]){status(data?.reason||'inactive');return}
  if(!usable(input)||(isPass?input.type!=='password':!identities().includes(input))){status('blocked');return}
  if(isPass&&!identityMatches(input,data.email)){status('mismatch');return}
  attempts.set(input,(attempts.get(input)||0)+1)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,data[field])
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.dispatchEvent(new Event('change',{bubbles:true}))
  status(input.value?(isPass?'filled':'email'):'manual')
  if(input.isConnected)setTimeout(schedule,650)
 }
 function schedule(){
  if(!ready||timer)return
  timer=setTimeout(async()=>{
   timer=null
   if(busy){again=true;return}
   busy=true
   const force=manual
   manual=false
   try{await fill(force)}catch{status('failed')}
   finally{busy=false;if(again){again=false;schedule()}}
  },140)
 }
 ipcRenderer.on('fill-now',(_,force)=>{manual=manual||!!force;last='';schedule()})
 function start(){
  if(ready)return
  ready=true
  document.addEventListener('input',e=>{if(e.isTrusted)touched.add(e.target)},true)
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['type','hidden','disabled','readonly']})
  schedule()
  for(const ms of [600,1600,3500,7000])setTimeout(schedule,ms)
 }
 if(document.readyState==='loading')window.addEventListener('DOMContentLoaded',start,{once:true})
 else start()
}
