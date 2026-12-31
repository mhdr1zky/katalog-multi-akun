// Run with node test_sessions.cjs. No Electron profile, network or user data.
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const source=name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const ipcMain=Object.assign(new EventEmitter(),{handle(){}})
const sessions=new Map(),workers=[]
const session={fromPartition(key){
 if(!sessions.has(key))sessions.set(key,{})
 return sessions.get(key)
}}
class WebContentsView{
 constructor({webPreferences:p}){
  this.webContents=Object.assign(new EventEmitter(),{
   session:p.session||session.fromPartition(p.partition),url:'',mainFrame:{},
   setWindowOpenHandler(handler){this.popup=handler},setWebRTCIPHandlingPolicy(policy){this.rtcPolicy=policy},focus(){},send(){},isLoadingMainFrame(){return !!this.loading},
   isDestroyed(){return !!this.closed},close(){this.closed=true},getURL(){return this.url},
   async loadURL(url){
    this.emit('did-start-navigation',{},url,false,true)
    this.url=url
    this.emit('did-navigate',{},url)
   }
  })
 }
 setVisible(){}
 setBounds(){}
}
const app={setPath(){},on(){},requestSingleInstanceLock:()=>true,whenReady:()=>new Promise(()=>{})}
const ctx=vm.createContext({
 process:{env:{LOCALAPPDATA:'mock'},argv:[]},__dirname,URL,setTimeout,clearTimeout,
 setImmediate:()=>1,require(name){
  if(name==='electron')return {app,ipcMain,session,WebContentsView}
  if(name==='node:fs')return {mkdirSync(){},existsSync:()=>true}
  if(name==='./scan.cjs')return w=>new Promise(resolve=>{workers.push(w);w.finish=resolve})
  return require(name)
 }
})
const api=vm.runInContext(`(function(){
 ${source('main.cjs')}
 win={webContents:{mainFrame:{}},contentView:{addChildView(){}},isMinimized:()=>true,isDestroyed:()=>false}
 accounts=[{id:'a',name:'Profil A',watch:true},{id:'b',name:'Profil B',watch:false}]
 return {choose,check,openTab,shortcut,tabs,selected,home,results,win,opened}
})()
`,ctx)
const {choose,check,openTab,shortcut,tabs,selected,home,results,win}=api
const event=w=>({sender:w,senderFrame:w.mainFrame})
const hub=(op,value)=>ipcMain.emit('hub',event(win.webContents),op,value)
function testMessage(origin,message){
 const events={},sent=[],body={innerText:'Pesanan'}
 const on=(type,callback)=>{events[type]=callback}
 const doc={body,hidden:false,addEventListener:on}
 let tick
 vm.runInNewContext(source('login.cjs'),{
  process:{isMainFrame:true},location:{origin},
  require:()=>({ipcRenderer:{on,send:key=>sent.push(key)}}),
  document:doc,window:{addEventListener:on},setTimeout:fn=>{tick=fn;return 1},
  MutationObserver:class{constructor(fn){events.changed=fn}observe(){}}
 })
 events.DOMContentLoaded()
 tick()
 assert.deepEqual(sent,[])
 doc.hidden=true
 body.innerText=message
 events.changed()
 assert.deepEqual(sent,[])
 doc.hidden=false
 events.visibilitychange()
 tick()
 assert.deepEqual(sent,['session-ended'])
}
async function run(){
 testMessage(new URL(home).origin,'Akun Telah Keluar')
 testMessage('https://akun.inaproc.id','Sesi Anda telah berakhir. Silakan login kembali.')
 const products=home+'products',login='https://daftar-akun.inaproc.id/id/login'
 const a=openTab('a',products),b=openTab('b',home)
 assert.equal(a.rtcPolicy,'disable_non_proxied_udp')
 a.draft='simpan';b.draft='tetap'
 assert.notEqual(a.session,b.session)
 for(let n=0;n<100;n++)choose(n%2?'a':'b')
 assert.equal(selected().view.webContents,a)
 const first=check()
 assert.equal(workers.length,0,'automatic scan must skip active profile')
 await first
 choose(null)
 const pending=check(true)
 assert.equal(workers[0].session,a.session)
 assert.equal(workers[0].rtcPolicy,'disable_non_proxied_udp')
 choose('a')
 assert.equal(workers[0].closed,true)
 workers[0].finish([{id:'late'}])
 await pending
 assert.equal(results.get('a').status,'Ditunda saat aktif')
 a.loading=true
 choose(null)
 await check()
 assert.equal(results.get('a').status,'Menunggu halaman')
 a.loading=false
 const old=openTab('a',login)
 choose('b')
 await check()
 assert.equal(results.get('a').status,'Tab login terbuka')
 choose('a',tabs.get('a')[0].id)
 choose('b')
 const second=check()
 assert.equal(workers.length,2,'idle login tab must not invalidate provider tab')
 workers[1].finish([])
 await second
 assert.equal(results.get('a').status,'0 paket')
 const third=check()
 hub('auto',false)
 await third
 assert.equal(workers[2].closed,true)
 assert.equal(results.get('a').status,'Otomatis dijeda')
 hub('auto',true)
 const fourth=check()
 await old.loadURL(login)
 await fourth
 assert.equal(workers[3].closed,true)
 await old.loadURL(home)
 assert.equal(tabs.get('a')[0].previousSession,true)
 shortcut('a',products)
 const fresh=selected().view.webContents
 assert.notEqual(fresh,a,'old tab retained but not reused after sign-in')
 assert.equal(fresh.session,a.session)
 assert.equal(fresh.url,products)
 ipcMain.emit('session-ended',event(b))
 assert.equal(!!selected().expired,false)
 ipcMain.emit('session-ended',event(fresh))
 assert.equal(selected().expired,true)
 const tag={id:'a',tab:selected().id}
 choose('b')
 hub('reopen',tag)
 assert.equal(selected().view.webContents,b)
 choose('a')
 hub('reopen',tag)
 const next=selected().view.webContents
 assert.notEqual(next,fresh)
 assert.equal(next.url,products)
 assert.equal(next.session,a.session)
 await next.loadURL(home+'order/detail?private=abc')
 hub('reopen',{id:'a',tab:selected().id})
 assert.equal(selected().view.webContents.url,home)
 assert.equal(a.draft,'simpan')
 assert.equal(b.draft,'tetap')
 for(const w of [a,b,old,fresh,next])assert.equal(w.isDestroyed(),false)
 choose(null)
 let finish
 const late=session.fromPartition('persist:akun-a')
 late.cookies={get:()=>new Promise(resolve=>{finish=resolve})}
 // Simulate a profile opened while the initial cookie lookup is pending.
 api.opened.delete('a')
 const lookup=check()
 choose('a')
 finish([{}])
 await lookup
 assert.equal(workers.length,4)
 api.opened.add('a')
 const central='https://akun.inaproc.id/'
 hub('accountHome','a')
 const center=selected().view.webContents
 assert.equal(center.session,a.session)
 assert.equal(center.url,central)
 assert.equal(center.popup({url:central}).overrideBrowserWindowOptions.webPreferences.session,a.session)
 choose('b')
 hub('accountHome','a')
 assert.equal(selected().view.webContents,b)
 await check()
 assert.equal(results.get('a').status,'Akun pusat / TTE')
 choose('a')
 ipcMain.emit('session-ended',event(center))
 assert.equal(selected().expired,true)
 hub('accountHome','a')
 const clean=selected().view.webContents
 assert.notEqual(clean,center)
 assert.equal(clean.session,a.session)
 assert.equal(clean.url,central)
 assert.equal(center.isDestroyed(),false)
 const popup=Object.assign(new EventEmitter(),{
  webContents:new WebContentsView({webPreferences:{session:a.session}}).webContents,
  setTitle(title){this.title=title}
 })
 clean.emit('did-create-window',popup)
 assert.equal(popup.webContents.rtcPolicy,'disable_non_proxied_udp')
 choose('a',tabs.get('a')[0].id)
 choose('b')
 popup.emit('page-title-updated',{preventDefault(){}},'Pengaturan TTE')
 assert.ok(popup.title.startsWith('Profil A'))
 await check()
 assert.equal(results.get('a').status,'Jendela profil terbuka')
 assert.equal(workers.length,4)
 popup.emit('closed')
 const resumed=check()
 workers[4].finish([])
 await resumed
 assert.equal(results.get('a').status,'0 paket')
 console.log('OK - Akun / TTE, popup, session messages and resume')
 console.log('OK - 100 switches, session isolation, scans, login, stale tabs, safe reopen, drafts')
}
const deadline=setTimeout(()=>{console.error('Session test stalled');process.exit(1)},5000)
run().then(()=>clearTimeout(deadline)).catch(e=>{console.error(e);process.exit(1)})
