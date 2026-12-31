const {app,BrowserWindow,WebContentsView,ipcMain,dialog,session}=require('electron')
const path=require('node:path'),fs=require('node:fs'),{execFile,spawn}=require('node:child_process')
const {secretFor,profileSeed,chromeAgent}=require('./identity.cjs')
const root=path.join(process.env.LOCALAPPDATA,'KatalogNego')
const test=process.argv.includes('--uji')
if(process.argv.includes('--grafis-kompatibel'))app.disableHardwareAcceleration()
const home='https://penyedia.inaproc.id/'
const accountHome='https://akun.inaproc.id/'
const portal=url=>url?.startsWith(home)||url?.startsWith(accountHome)
const routes={Beranda:'',Negosiasi:'negotiation?status=all',Pesanan:'order',Produk:'products',Kompetisi:'mini-competition/my-competition',Pengaturan:'settings/store/information'}
const dir=test?fs.mkdtempSync(path.join(app.getPath('temp'),'katalog-test-')):path.join(root,'Browser')
fs.mkdirSync(dir,{recursive:true})
app.setPath('userData',dir)
if(!app.requestSingleInstanceLock()){app.quit();return}
let win,active,accounts=[],checking=false,auto=true,serial=0
let identitySecret
const configuredSessions=new Set()
function configureProfile(id){
 if(!identitySecret||configuredSessions.has(id))return
 const s=session.fromPartition(partition(id))
 s.setUserAgent(chromeAgent(process.versions.chrome),'id-ID,id')
 s.registerPreloadScript({type:'frame',filePath:path.join(__dirname,'identity-preload.cjs')})
 configuredSessions.add(id)
}
ipcMain.on('identity-seed',e=>{
 const id=accounts.find(a=>configuredSessions.has(a.id)&&e.sender.session===session.fromPartition(partition(a.id)))?.id
 e.returnValue=id&&identitySecret?profileSeed(identitySecret,id):null
})
const tabs=new Map(),results=new Map(),opened=new Set()
let updating=false
function updateApp(){
 if(test||updating)return
 const base=process.env.KATALOG_BASE||path.dirname(__dirname)
 const report=msg=>{if(!win.isDestroyed())win.webContents.send('version','v'+app.getVersion()+' · '+msg)}
 updating=true
 report('Memeriksa…')
 execFile('python',[path.join(__dirname,'..','katalog.py'),'--check',base],
  {windowsHide:true,timeout:620000,env:{...process.env,PYTHONUTF8:'1'}},(err,out)=>{
   updating=false
   report(err?'Gagal memeriksa':out.trim())
  })
}
const {safeStorage}=require('electron')
let vault={}
function trustedLogin(url){
 try{
  const u=new URL(url)
  if(u.origin==='https://login-akun.inaproc.id')return /^\/u\/login\/?$/.test(u.pathname)
  return u.origin==='https://daftar-akun.inaproc.id'&&/^\/(?:id\/|en\/)?login(?:\/(?:password|kata-sandi))?\/?$/.test(u.pathname)
 }catch{return false}
}
ipcMain.handle('login-fill',(e,field)=>{
 const w=selected()?.view.webContents
 const a=accounts.find(a=>a.id===active)
 if(!a?.email||!w||e.sender!==w||e.senderFrame!==w.mainFrame||
    w.session!==session.fromPartition(partition(a.id))||!trustedLogin(e.senderFrame.url)||!trustedLogin(w.getURL()))return null
 if(field==='email')return {email:a.email}
 if(field!=='password'||!vault[a.id])return {reason:'missing'}
 try{
  const item=JSON.parse(safeStorage.decryptString(Buffer.from(vault[a.id],'base64')))
  if(item.id===a.id&&item.email===a.email.toLowerCase())return {email:a.email,password:item.password}
 }catch{return {reason:'locked'}}
 return {reason:'mismatch'}
})
ipcMain.on('fill-status',(e,code)=>{
 const t=selected()
 if(!t||t.view.webContents!==e.sender||e.senderFrame!==e.sender.mainFrame||!trustedLogin(e.senderFrame.url))return
 if(typeof code==='string'&&code.length<24&&t.fillStatus!==code){t.fillStatus=code;send()}
})
async function readAccounts(input=null){
 const output=await new Promise((resolve,reject)=>{
  const child=execFile('python',[path.join(__dirname,'accounts.py')],{windowsHide:true,encoding:'utf8',maxBuffer:32*1024*1024,env:test?{...process.env,LOCALAPPDATA:dir}:process.env},(err,out)=>err?reject(err):resolve(out))
  child.stdin.on('error',reject)
  child.stdin.end(JSON.stringify(input))
 })
 return JSON.parse(output)
}
const backupText=rows=>JSON.stringify({format:'KatalogMultiAkun/1',created:new Date().toISOString(),accounts:rows},null,2)
const filters=[{name:'Backup Katalog Multi Akun',extensions:['json']}]
let changing=false
async function manage(op,v,picker=dialog){
 if(changing)return
 changing=true
 try{
 if(op==='backup'){
  const rows=(await readAccounts()).filter(a=>!v||a.id===v)
  if(!rows.length)throw Error()
  const {filePath,canceled}=await picker.showSaveDialog(win,{title:'Backup profil dan pengaturan',filters,
   defaultPath:'Katalog-'+(v?'profil':'semua')+'-'+Date.now()+'.json'})
  if(canceled)return
  await fs.promises.writeFile(filePath,backupText(rows),{flag:'wx'})
  await picker.showMessageBox(win,{message:rows.length+' profil dicadangkan',detail:filePath})
  return
 }
 if(op==='restore'){
  const {filePaths,canceled}=await picker.showOpenDialog(win,{filters,properties:['openFile']})
  if(canceled)return
  if((await fs.promises.stat(filePaths[0])).size>16000000)throw Error()
  const pack=JSON.parse(await fs.promises.readFile(filePaths[0],'utf8'))
  const summary=await readAccounts({op:'preview',pack})
  const {response}=await picker.showMessageBox(win,{type:'question',buttons:['Batal','Pulihkan'],defaultId:0,cancelId:0,
   message:summary.new+' profil baru • '+summary.updated+' profil diperbarui',
   detail:summary.names.join(', ')+'\n\nCatatan dalam backup akan mengganti catatan profil terkait. Profil lain tetap ada. Data lama dicadangkan otomatis. Sesi login tidak diubah.'})
  if(response!==1)return
  const folder=path.join(test?dir:root,'Backup')
  await fs.promises.mkdir(folder,{recursive:true})
  const file=path.join(folder,'sebelum-restore-'+Date.now()+'.json')
  await fs.promises.writeFile(file,backupText(await readAccounts()),{flag:'wx'})
  accounts=await readAccounts({op:'restore',pack})
  await picker.showMessageBox(win,{message:'Restore selesai',detail:'Cadangan sebelumnya tersimpan di '+file})
 }else{
  if(op==='edit'){
   const {password,forget,...row}=v
   let encrypted
   if(password&&!forget){
    if(!row.email.trim()||typeof password!=='string'||password.length>1024||!safeStorage.isEncryptionAvailable()){
     dialog.showErrorBox('Autofill','Isi email dan pastikan enkripsi Windows tersedia. Kata sandi belum disimpan.')
     return
    }
    encrypted=safeStorage.encryptString(JSON.stringify({id:row.id,email:row.email.trim().toLowerCase(),password})).toString('base64')
   }
   accounts=await readAccounts({op,row,encrypted,forget:!!forget})
   vault=await readAccounts({op:'vault'})
  }else accounts=await readAccounts({op:'add',name:v.name,email:v.email})
 }
 for(const a of accounts){
  configureProfile(a.id)
  if(!a.watch)results.set(a.id,{status:'Pantauan mati'})
  else if(results.get(a.id)?.status==='Pantauan mati')results.delete(a.id)
 }
 send()
 win.webContents.send('saved')
 }catch(e){
 const message=op==='restore'?'Backup tidak valid atau ada konflik nama, email, atau ID profil. Gunakan berkas asli dengan identitas yang sesuai.':
 op==='backup'?'Pilih nama berkas baru di folder yang dapat ditulis.':'Periksa nama dan email. Gunakan data yang belum dipakai profil lain.'
 if(test)throw e
 dialog.showErrorBox('Katalog Multi Akun',message)
 }finally{changing=false}
}
function selected(){return tabs.get(active)?.find(t=>t.current)}
// Only offer a fresh GET for known list pages. Never replay a transaction or a callback.
const menuURLs=new Set([...Object.values(routes),'negotiation?status=new','negotiation?status=ongoing'].map(route=>home+route))
function reopenMenu(id,tabId){
 const t=selected()
 if(!t||active!==id||t.id!==tabId||recovering.has(id))return
 const url=t.view.webContents.getURL()
 if(!portal(url))return
 openTab(id,url.startsWith(accountHome)?accountHome:menuURLs.has(url)?url:home)
}
ipcMain.on('session-ended',e=>{
 const t=selected(),w=t?.view.webContents
 if(!w||e.sender!==w||e.senderFrame!==w.mainFrame||!portal(w.getURL())||t.expired)return
 t.expired=true
 stopScan(active)
 results.set(active,{status:'Periksa sesi di tab'})
 send()
})
let visibleTab,pending,updates=0
function send(){
 if(pending)return
 pending=setImmediate(flush)
}
function flush(){
 pending=null
 if(!win||win.isDestroyed())return
 updates++
 const w=selected()?.view.webContents
 win.webContents.send('state',{accounts,active,checking,auto,savedIds:Object.keys(vault),login:trustedLogin(w?.getURL()),routes:Object.keys(routes),opened:[...opened],
 results:Object.fromEntries([...results].map(([id,r])=>[id,active?{status:r.status}:r])),tabs:(tabs.get(active)||[]).map(t=>({id:t.id,current:t.current,title:t.view.webContents.getTitle()||'INAPROC'})),
 expired:!!selected()?.expired,previousSession:!!selected()?.previousSession,
 canReopen:menuURLs.has(w?.getURL()),provider:!!w?.getURL().startsWith(home),central:!!w?.getURL().startsWith(accountHome),
 origin:w?.getURL().split(/[?#]/)[0]||'',loading:w?.isLoading(),error:selected()?.error,fillStatus:selected()?.fillStatus})
}
function fit(){
 if(!visibleTab||!win||win.isDestroyed()||win.isMinimized())return
 const [width,height]=win.getContentSize()
 visibleTab.view.setBounds({x:224,y:94,width:Math.max(1,width-224),height:Math.max(1,height-94)})
}
function layout(){
 const next=selected()
 if(next!==visibleTab){
  if(visibleTab)visibleTab.view.setVisible(false)
  visibleTab=next
  fit()
  if(next)next.view.setVisible(true)
 }
 send()
}
function partition(id){return 'persist:akun-'+id}
const recovering=new Set(),scanners=new Map(),revision=new Map()
function stopScan(id){
 revision.set(id,(revision.get(id)||0)+1)
 const worker=scanners.get(id)
 worker?.cancel()
 scanners.delete(id)
}
function pauseScan(id,status){
 if(!scanners.has(id))return
 stopScan(id)
 results.set(id,{status})
 send()
}
function loginPage(url){
 try{
  const u=new URL(url)
  return ['daftar-akun.inaproc.id','login-akun.inaproc.id'].includes(u.hostname)||/(^|\/)(login|logout|sign-in|sign-out|oauth|authorize)(\/|$)/i.test(u.pathname)
 }catch{return false}
}
async function recover(id,logout,picker=dialog){
 const profile=accounts.find(a=>a.id===id)
 if(!profile||id!==active||recovering.has(id)||!selected())return
 const current=selected().view.webContents
 if(current.session!==session.fromPartition(partition(id)))throw Error('Profil tidak cocok')
 if(logout&&!test&&new URL(current.getURL()).origin!==new URL(home).origin){
  await picker.showMessageBox(win,{message:'Buka Beranda penyedia INAPROC terlebih dahulu.',detail:'Periksa profil di portal, lalu pilih Keluar.'})
  return
 }
 const title=logout?'Keluar dari INAPROC':'Refresh akun'
 const detail=logout?'Simpan pekerjaan terlebih dahulu. Aplikasi memakai menu Keluar resmi. Portal dapat mengakhiri sesi terkait. Aplikasi tidak membersihkan cookie atau cache.':'Muat ulang tab aktif tanpa cache. Simpan isian di tab ini terlebih dulu.'
 if(picker.showMessageBoxSync(win,{type:'question',message:title+' • '+profile.name,detail,buttons:['Batal',title],defaultId:0,cancelId:0})!==1)return
 if(current!==selected()?.view.webContents||current.isDestroyed())return
 stopScan(id)
 results.delete(id)
 send()
 if(!logout){current.reloadIgnoringCache();return}
 recovering.add(id)
 try{
  const clickMenu=require('./logout.cjs')
  const clicked=await current.executeJavaScript('('+clickMenu+')('+JSON.stringify(test?'null':new URL(home).origin)+')')
  if(!clicked)throw Error('Menu tidak ditemukan')
  results.set(id,{status:'Cek login'})
 }catch(error){
  if(test)throw error
  if(!current.isDestroyed()&&!loginPage(current.getURL()))await picker.showMessageBox(win,{message:'Status logout belum terkonfirmasi',detail:'Periksa portal. Jika masih masuk, klik nama pengguna di kanan atas lalu pilih Keluar.'})
 }finally{recovering.delete(id);send()}
}
function allowed(url){try{return new URL(url).protocol==='https:'}catch{return false}}
const popups=new Map()
function safe(w,id){
 w.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
 w.on('will-navigate',(e,url)=>{if(!allowed(url))e.preventDefault()})
 w.setWindowOpenHandler(({url})=>allowed(url)||url==='about:blank'?{action:'allow',overrideBrowserWindowOptions:{
 autoHideMenuBar:true,webPreferences:{session:w.session,nodeIntegration:false,contextIsolation:true,sandbox:true}
 }}:{action:'deny'})
 w.on('did-create-window',child=>{
  const contents=child.webContents
  safe(contents,id)
  // A popup can remain in use after the main window switches to another profile.
  const windows=popups.get(id)||new Set()
  windows.add(child)
  popups.set(id,windows)
  pauseScan(id,'Jendela profil terbuka')
  child.once('closed',()=>{
   windows.delete(child)
   if(!windows.size)popups.delete(id)
  })
  const label=accounts.find(a=>a.id===id)?.name
  if(label){
   child.setTitle(label+' — INAPROC')
   child.on('page-title-updated',(e,title)=>{e.preventDefault();child.setTitle(label+' — '+title)})
  }
 })
}
function choose(id,index){
 if(recovering.has(id))return
 pauseScan(id,'Ditunda saat aktif')
 active=id
 if(id&&!tabs.get(id)?.length)return openTab(id,home+(routes[accounts.find(a=>a.id===id)?.start]||''))
 if(index)for(const t of tabs.get(id))t.current=t.id===index
 layout()
 selected()?.view.webContents.focus()
 const w=selected()?.view.webContents
 if(w&&trustedLogin(w.getURL()))w.send('fill-now')
 if(portal(w?.getURL()))w.send('check-session-message')
}
function openTab(id,url){
 if(recovering.has(id))return
 configureProfile(id)
 if(!tabs.has(id))tabs.set(id,[])
 const v=new WebContentsView({webPreferences:{partition:partition(id),preload:path.join(__dirname,'login.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 const w=v.webContents,t={id:++serial,view:v,current:false}
 safe(w,id)
 function trackLogin(_,url,inPlace,main){
  if(main&&loginPage(url)){
   pauseScan(id,'Tab login terbuka')
   t.signingIn=true
   results.set(id,{status:'Tab login terbuka'});send()
  }
 }
 w.on('did-start-navigation',trackLogin)
 w.on('will-redirect',trackLogin)
 w.on('did-navigate',(_,url)=>{
  t.expired=false
  t.previousSession=false
  if(!portal(url)||loginPage(url))return
  if(t.signingIn){
   t.signingIn=false
   for(const other of tabs.get(id)||[])if(other!==t)other.previousSession=true
  }
  if(['Tab login terbuka','Periksa sesi di tab','Cek login','Akun pusat / TTE'].includes(results.get(id)?.status))results.delete(id)
  send()
 })
 tabs.get(id).push(t)
 win.contentView.addChildView(v)
 opened.add(id)
 for(const name of ['page-title-updated','did-start-loading','did-stop-loading','did-navigate','did-navigate-in-page'])w.on(name,()=>{if(active===id)send()})
 w.on('did-fail-load',(_,code,msg,url,main)=>{if(main&&code!==-3){t.error=msg;send()}})
 w.on('did-start-loading',()=>{t.error=null;t.fillStatus=null})
 w.on('before-input-event',(e,k)=>{if(k.type==='keyDown'&&k.control&&k.shift&&/^[1-9]$/.test(k.key)){e.preventDefault();const a=accounts[+k.key-1];if(a)choose(a.id)}})
 choose(id,t.id)
 if(!test)w.loadURL(url).catch(()=>{})
 return w
}
function closeTab(n){
 const list=tabs.get(active),i=list.findIndex(t=>t.id===n)
 if(i<0||dialog.showMessageBoxSync(win,{message:'Tutup tab ini? Isian yang belum disimpan bisa hilang.',buttons:['Batal','Tutup']})!==1)return
 const [t]=list.splice(i,1)
 if(t===visibleTab)visibleTab=null
 win.contentView.removeChildView(t.view);t.view.webContents.close()
 if(!list.length)choose(null)
 else choose(active,t.current?list.at(-1).id:null)
}
function shortcut(id,url){
 const match=tabs.get(id)?.find(t=>!t.expired&&!t.previousSession&&t.view.webContents.getURL()===url)
 if(match)return choose(id,match.id)
 return openTab(id,url)
}
async function check(manual=false){
 if(checking)return
 checking=true;send()
 try{
 for(const {id} of accounts){
 if(recovering.has(id))continue
 const version=revision.get(id)
 if(!accounts.find(a=>a.id===id)?.watch){results.set(id,{status:'Pantauan mati'});continue}
 if(win.isDestroyed()||(!manual&&!auto))break
 if(active===id){
  if(!results.has(id)||results.get(id).rows)results.set(id,{status:'Ditunda saat aktif'})
  continue
 }
 if(!opened.has(id)&&!fs.existsSync(path.join(dir,'Partitions','akun-'+id))){
  results.set(id,{status:'Login pertama'});continue
 }
 const s=session.fromPartition(partition(id))
 const hasCookies=opened.has(id)||(await s.cookies.get({domain:'inaproc.id'})).length
 if(active===id||recovering.has(id)||revision.get(id)!==version||(!manual&&!auto)||win.isDestroyed())continue
 if(!accounts.find(a=>a.id===id)?.watch)continue
 if(!hasCookies){results.set(id,{status:'Login pertama'});send();continue}
 const list=tabs.get(id)||[],current=list.find(t=>t.current)
 if(popups.has(id)){results.set(id,{status:'Jendela profil terbuka'});continue}
 if(list.some(t=>t.view.webContents.isLoadingMainFrame())){results.set(id,{status:'Menunggu halaman'});continue}
 if(current){
  const url=current.view.webContents.getURL()
  if(loginPage(url)){results.set(id,{status:'Tab login terbuka'});continue}
  if(url.startsWith(accountHome)){results.set(id,{status:'Akun pusat / TTE'});continue}
  if(!url.startsWith(home)){results.set(id,{status:'Di luar portal'});continue}
  if(current.expired){results.set(id,{status:'Periksa sesi di tab'});continue}
 }
 results.set(id,{status:'Memeriksa…'});send()
 const view=new WebContentsView({webPreferences:{session:s,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
 const w=view.webContents
 w.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
 let cancel
 const cancelled=new Promise((_,reject)=>{cancel=()=>reject(Error('Dibatalkan'))})
 scanners.set(id,{manual,cancel:()=>{cancel();if(!w.isDestroyed())w.close()}})
 let redirected=false
 function blockLogin(event,url){
  if(!url.startsWith(home)||loginPage(url)){redirected=true;event.preventDefault()}
 }
 w.on('will-redirect',(e,url,inPlace,main)=>{if(main)blockLogin(e,url)})
 w.on('will-navigate',blockLogin)
 w.setWindowOpenHandler(()=>({action:'deny'}))
 let timer
 try{
 const rows=await Promise.race([cancelled,require('./scan.cjs')(w,home),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Waktu habis')),90000)})])
 if(version===revision.get(id))results.set(id,redirected?{status:'Cek login'}:{status:rows.length+' paket',rows})
 }catch(e){if(version===revision.get(id))results.set(id,{status:redirected?'Cek login':['Cek login','Cek manual','Waktu habis'].includes(e.message)?e.message:'Gagal cek'})}
 finally{clearTimeout(timer);scanners.delete(id);if(!w.isDestroyed())w.close()
 if(!accounts.find(a=>a.id===id)?.watch)results.set(id,{status:'Pantauan mati'})}
 send()
 }
 }finally{checking=false;send()}
}
ipcMain.handle('save-note',async(e,{id,note,updated})=>{
 if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||changing)return false
 changing=true
 try{
  accounts=await readAccounts({op:'note',id,note,updated})
  send()
  return true
 }catch{return false}
 finally{changing=false}
})
ipcMain.on('hub',async(e,op,v)=>{
 if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)return
 const w=selected()?.view.webContents
 try{
 if(op==='ready')send()
 if(op==='update')updateApp()
 if(op==='fill'&&w&&trustedLogin(w.getURL()))w.send('fill-now',true)
 if(op==='refreshAccount'||op==='logoutPortal')await recover(v,op==='logoutPortal')
 if(op==='choose'&&(!v||accounts.some(a=>a.id===v)))choose(v)
 if(['add','edit','backup','restore'].includes(op))void manage(op,v)
 if(op==='check')check(true)
 if(op==='auto'){
  auto=!!v
  if(!auto)for(const [id,worker] of scanners)if(!worker.manual)pauseScan(id,'Otomatis dijeda')
  send()
 }
 if(op==='reopen')reopenMenu(v?.id,v?.tab)
 if(op==='accountHome'&&active&&active===v)openTab(active,accountHome)
 if(op==='tab'&&tabs.get(active)?.some(t=>t.id===v))choose(active,v)
 if(op==='close'&&active)closeTab(v)
 if(op==='new'&&active)openTab(active,home)
 if(op==='route'&&active&&Object.hasOwn(routes,v))shortcut(active,home+routes[v])
 if(op==='package'&&accounts.some(a=>a.id===v.id)&&['new','ongoing'].includes(v.tab))shortcut(v.id,home+'negotiation?status='+v.tab)
 if(op==='edge'&&active){
 const edge=['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>path.join(process.env[k],'Microsoft','Edge','Application','msedge.exe')).find(p=>fs.existsSync(p))
 if(!edge)throw Error()
 spawn(edge,['--user-data-dir='+path.join(root,'EdgeManual',active),'--no-first-run',home],{detached:true,stdio:'ignore'}).unref()
 }
 if(op==='back'&&w?.navigationHistory.canGoBack())w.navigationHistory.goBack()
 if(op==='forward'&&w?.navigationHistory.canGoForward())w.navigationHistory.goForward()
 if(op==='reload')w?.reload()
 }catch{dialog.showErrorBox('Katalog Multi Akun','Periksa nama, email atau ketersediaan browser.')}
})
app.on('second-instance',()=>{win?.restore();win?.focus()})
app.whenReady().then(async()=>{
 if(test){await readAccounts({name:'A'});await readAccounts({name:'B'})}
 accounts=await readAccounts()
 identitySecret=secretFor(dir)
 for(const a of accounts)configureProfile(a.id)
 vault=await readAccounts({op:'vault'})
 win=new BrowserWindow({title:'Katalog Multi Akun',width:1380,height:860,minWidth:1010,minHeight:620,autoHideMenuBar:true,show:!test,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.on('resize',fit)
 win.on('close',e=>{
 if(!test&&[...tabs.values()].some(l=>l.length)&&dialog.showMessageBoxSync(win,{message:'Tutup semua tab akun? Simpan pekerjaan Anda sebelum keluar.',buttons:['Batal','Keluar']})!==1){e.preventDefault();return}
 for(const list of tabs.values())for(const t of list)t.view.webContents.close()
 })
 await win.loadFile(path.join(__dirname,'index.html'))
 if(test){
 const assert=require('node:assert/strict')
 const [a,b]=accounts.map(a=>a.id)
 const one=openTab(a,home)
 const fakePortal={loadURL:()=>one.loadURL('data:text/html,Akun Telah Keluar'),getURL:()=>home+'negotiation?status=new',
  executeJavaScript:source=>one.executeJavaScript(source)}
 await assert.rejects(require('./scan.cjs')(fakePortal,home),/Cek login/)
 await one.loadURL('data:text/html,<input>')
 await one.executeJavaScript("document.querySelector('input').value='draf'")
 const two=openTab(b,home);await two.loadURL('data:text/html,<input>')
 assert.notEqual(one.session,two.session)
 const identity=async w=>w.executeJavaScript(`(()=>{
  const c=document.createElement('canvas');c.width=8;c.height=4
  const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,8,4)
  return {ua:navigator.userAgent,canvas:c.toDataURL(),pixels:[...ctx.getImageData(0,0,4,1).data],font:ctx.measureText('INAPROC').width}
 })()`)
 const firstIdentity=await identity(one),secondIdentity=await identity(two)
 assert.match(firstIdentity.ua,/Chrome\/\d+/)
 assert.doesNotMatch(firstIdentity.ua,/Electron|Firefox/)
 assert.equal(firstIdentity.ua,secondIdentity.ua)
 assert.notEqual(firstIdentity.canvas,secondIdentity.canvas)
 assert.notDeepEqual(firstIdentity.pixels,secondIdentity.pixels)
 assert.notEqual(firstIdentity.font,secondIdentity.font)
 assert.deepEqual(await identity(one),firstIdentity)
 assert.equal(one.getWebRTCIPHandlingPolicy(),'disable_non_proxied_udp')
 choose(a);assert.equal(selected().view.webContents,one)
 await new Promise(r=>setTimeout(r,150))
 const before=updates
 for(let i=0;i<100;i++)send()
 await new Promise(r=>setImmediate(r))
 assert.equal(updates-before,1)
 const times=[]
 for(let i=0;i<100;i++){
  const start=performance.now()
  choose(i%2?a:b)
  await new Promise(r=>setImmediate(r))
  const shown=await win.webContents.executeJavaScript("document.querySelector('.account.active span').firstChild.textContent")
  assert.equal(shown,i%2?'A':'B')
  times.push(performance.now()-start)
 }
 times.sort((a,b)=>a-b)
 assert.equal(visibleTab.view.webContents,one)
 shortcut(a,one.getURL())
 assert.equal(tabs.get(a).length,1)
 assert.equal(await one.executeJavaScript("document.querySelector('input').value"),'draf')
 assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('.account').length"),2)
 await win.webContents.executeJavaScript("document.querySelector('.noteBtn').click();document.querySelector('#noteText').value='Tunggu Jumat';document.querySelector('#noteSave').click()")
 for(let i=0;i<50&&!accounts[0].note;i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(accounts[0].note,'Tunggu Jumat')
 assert.equal(accounts[1].note,'')
 assert.equal(selected().view.webContents,one)
 assert.equal(await one.executeJavaScript("document.querySelector('input').value"),'draf')
 assert.equal((await readAccounts())[0].note,'Tunggu Jumat')
 assert.equal(await win.webContents.executeJavaScript("document.querySelector('.preview').textContent"),'Tunggu Jumat')
 const pack=JSON.parse(backupText(accounts))
 let filePath=path.join(dir,'semua.json'),response=0
 const picker={showSaveDialog:async()=>({filePath}),showOpenDialog:async()=>({filePaths:[filePath]}),showMessageBox:async()=>({response})}
 await manage('backup',null,picker)
 const readPack=file=>JSON.parse(fs.readFileSync(file,'utf8')).accounts
 assert.deepEqual(readPack(filePath),pack.accounts)
 filePath=path.join(dir,'satu.json')
 await manage('backup',a,picker)
 assert.deepEqual(readPack(filePath),[pack.accounts[0]])
 await win.webContents.executeJavaScript("document.querySelector('.gear').click()")
 await new Promise(r=>setTimeout(r,120))
 assert.equal(visibleTab,undefined)
 assert.equal(await win.webContents.executeJavaScript("document.querySelector('dialog').open"),true)
 await win.webContents.executeJavaScript("document.querySelector('[name=start]').value='Produk';document.querySelector('[name=watch]').click();document.querySelector('#form').requestSubmit()")
 for(let i=0;i<50&&(!selected()||accounts[0].watch);i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(accounts[0].watch,false)
 assert.equal(accounts[0].start,'Produk')
 assert.equal(selected().view.webContents,one)
 assert.equal(await one.executeJavaScript("document.querySelector('input').value"),'draf')
 await manage('restore',null,picker)
 assert.equal((await readAccounts())[0].watch,false)
 response=1
 await manage('restore',null,picker)
 assert.deepEqual(await readAccounts(),pack.accounts)
 const folder=path.join(dir,'Backup')
 assert.equal(readPack(path.join(folder,fs.readdirSync(folder)[0]))[0].watch,false)
 const sa=one.session,sb=two.session
 const url='https://mock.invalid/'
 for(const [s,value] of [[sa,'first'],[sb,'other']])await s.cookies.set({url,name:'demo',value})
 const valueOf=async s=>(await s.cookies.get({url,name:'demo'}))[0]?.value
 await two.executeJavaScript("document.querySelector('input').value='tetap'")
 await recover(a,true,{showMessageBoxSync:()=>0})
 assert.equal(await valueOf(sa),'first')
 const refreshed=new Promise(resolve=>one.once('did-finish-load',resolve))
 await recover(a,false,{showMessageBoxSync:()=>1})
 await refreshed
 assert.equal(await valueOf(sa),'first')
 assert.equal(await valueOf(sb),'other')
 const extra=openTab(a,home)
 await extra.loadURL('data:text/html,'+encodeURIComponent('<header><div aria-haspopup="menu" onclick="document.querySelector(&quot;[role=menu]&quot;).hidden=false"><h3>Uji</h3></div></header><div role="menu" hidden><div role="menuitem">Pengaturan</div><div role="menuitem" onclick="document.title=&quot;keluar&quot;">Keluar</div></div>'))
 await recover(a,true,{showMessageBoxSync:()=>1})
 assert.equal(extra.getTitle(),'keluar')
 assert.equal(one.isDestroyed(),false)
 assert.equal(extra.isDestroyed(),false)
 assert.equal(await valueOf(sa),'first')
 assert.equal(await valueOf(sb),'other')
 assert.equal(selected().view.webContents.session,sa)
 choose(b)
 assert.equal(await two.executeJavaScript("document.querySelector('input').value"),'tetap')
 const sample='dummy-test-123'
 await manage('edit',{...accounts[0],email:'alpha@example.test',password:sample})
 await manage('edit',{...accounts[1],email:'beta@example.test'})
 assert.ok(vault[a]&&!vault[a].includes(sample)&&!backupText(accounts).includes(sample))
 const mock='https://daftar-akun.inaproc.id/id/login'
 const second='https://login-akun.inaproc.id/u/login?state=simulasi'
 for(const ses of [sa,sb])ses.protocol.handle('https',req=>{
  const u=new URL(req.url)
  const email=u.searchParams.has('beda')?'other@example.test':'alpha@example.test'
  if(u.searchParams.has('separate'))return new Response('<input readonly type="text" name="username" value="'+email+'"><form action="/u/login"><input name="password" autocomplete="current-password" type="password"></form>',{headers:{'Content-Type':'text/html'}})
  const html=u.hostname==='daftar-akun.inaproc.id'
   ?'<label>Email Pribadi</label><input type="text" placeholder="namapengguna@gmail.com"><input autocomplete="one-time-code" id="otp">'
   :'<form action="'+(u.searchParams.has('external')?'https://other.invalid/':'/u/login')+'" method="post"><label>Username atau Alamat Email<input name="username" value="'+email+'"></label><label>Kata Sandi<input id="password" name="password" type="password" autocomplete="current-password"></label><button name="action" value="default">Masuk</button></form>'
  return new Response(html,{headers:{'Content-Type':'text/html'}})
 })
 const visit=async(w,url)=>{await w.loadURL(url);await new Promise(r=>setTimeout(r,1400))}
 const field="document.querySelector('input').value"
 await visit(two,mock)
 assert.equal(await two.executeJavaScript(field),'beta@example.test')
 choose(a)
 assert.equal(selected().view.webContents,extra)
 await visit(extra,mock)
 assert.equal(await extra.executeJavaScript(field),'alpha@example.test')
 await extra.executeJavaScript("document.body.insertAdjacentHTML('beforeend','<input type=password>')")
 await new Promise(r=>setTimeout(r,1400))
 assert.equal(await extra.executeJavaScript("document.querySelector('[type=password]').value"),sample)
 assert.equal(await extra.executeJavaScript("document.querySelector('#otp').value"),'')
 await extra.executeJavaScript(field+"='manual@example.test'")
 extra.send('fill-now',true)
 await new Promise(r=>setTimeout(r,400))
 assert.equal(await extra.executeJavaScript(field),'manual@example.test')
 await visit(extra,mock+'-other')
 assert.equal(await extra.executeJavaScript(field),'')
 const passwordField="document.querySelector('[type=password]').value"
 await visit(extra,second)
 assert.equal(selected().fillStatus,'filled')
 assert.equal(await extra.executeJavaScript(passwordField),sample)
 assert.equal(await win.webContents.executeJavaScript("fillButton.hidden"),false)
 await visit(extra,second+'&beda=1')
 assert.equal(await extra.executeJavaScript(passwordField),'')
 assert.equal(selected().fillStatus,'mismatch')
 await visit(extra,second+'&external=1')
 assert.equal(await extra.executeJavaScript(passwordField),'')
 await visit(extra,second+'&separate=1')
 assert.equal(await extra.executeJavaScript(passwordField),sample)
 await extra.executeJavaScript(passwordField+"=''")
 await new Promise(r=>setTimeout(r,3200))
 assert.equal(await extra.executeJavaScript(passwordField),sample)
 assert.equal(selected().fillStatus,'filled')
 await visit(extra,second.replace('/u/login','/u/register'))
 assert.equal(await extra.executeJavaScript(passwordField),'')
 await visit(extra,second.replace('login-akun.inaproc.id','login-akun.inaproc.id.example.test'))
 assert.equal(await extra.executeJavaScript(passwordField),'')
 await manage('edit',{...accounts[0],forget:true})
 assert.ok(!vault[a])
 await visit(extra,second)
 assert.equal(selected().fillStatus,'missing')
 fs.writeFileSync(path.join(__dirname,'uji.log'),JSON.stringify({result:'OK',gpu:app.getGPUFeatureStatus().gpu_compositing,switches:100,medianMs:times[49],p95Ms:times[94]}))
 app.exit(0);return
 }
 win.maximize();check();setInterval(()=>{if(auto)check()},300000)
 updateApp()
 setInterval(updateApp,6*3600000)
}).catch(e=>{if(test)fs.writeFileSync(path.join(__dirname,'uji.log'),e.stack||String(e));else dialog.showErrorBox('Katalog Multi Akun',e.message);app.exit(1)})
app.on('window-all-closed',()=>app.quit())

