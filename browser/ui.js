const $=id=>document.getElementById(id),send=window.hub.send
let state,kind=''
const updateButton=document.createElement('button')
updateButton.textContent='Cek pembaruan'
updateButton.title='Klik untuk memeriksa pembaruan'
updateButton.style.cssText='font-size:12px;white-space:normal;padding:6px'
updateButton.onclick=()=>send('update')
$('hint').after(updateButton)
window.hub.version(text=>updateButton.textContent=text)
const sessionTools=el('div','')
$('accounts').after(sessionTools)
const fillButton=btn(sessionTools,'Isi login',()=>send('fill'))
fillButton.style.width='100%'
const fillNote=el('small','')
fillNote.style.cssText='padding:0 8px 5px;color:#e2edf4;opacity:1'
sessionTools.append(fillNote)
const fillMessages={
 filled:'Kolom kata sandi sudah terisi.',email:'Kolom email sudah terisi.',
 missing:'Belum ada kata sandi. Simpan lewat ⚙.',locked:'Windows gagal membaca kata sandi. Simpan ulang lewat ⚙.',
 mismatch:'Email belum cocok. Periksa profil dan halaman login.',
 waiting:'Menunggu kolom login.',blocked:'Kolom belum siap atau bukan kolom login.',
 multiple:'Ada beberapa kolom. Periksa formulir.',manual:'Kolom kosong. Klik Isi login untuk mencoba lagi.',
 inactive:'Periksa email profil dan tab aktif.',failed:'Autofill gagal. Coba Isi login.'
}
sessionTools.style.cssText='border-top:1px solid #385264;padding-top:5px'
const sessionNote=el('small','')
sessionNote.style.cssText='color:#ffda9e;padding:4px 8px;opacity:1'
sessionTools.append(sessionNote)
const reopen=btn(sessionTools,'Buka ulang menu',()=>send('reopen',{id:state.active,tab:state.tabs.find(t=>t.current)?.id}))
reopen.style.width='100%'
btn(sessionTools,'↻  Refresh akun',()=>send('refreshAccount',state.active)).style.width='100%'
const signOut=btn(sessionTools,'Keluar dari INAPROC',()=>send('logoutPortal',state.active))
signOut.style.cssText='color:#dd6842;background:#fff3eb;font-size:13px;width:100%'
function el(tag,text,cl=''){const e=document.createElement(tag);e.textContent=text;e.className=cl;return e}
function btn(parent,text,fn,cl=''){const b=el('button',text,cl);b.onclick=fn;parent.append(b);return b}
$('search').placeholder='Cari akun atau catatan'
$('accounts').parentElement.append($('notePanel'))
let editingNote=null
const noteTime=a=>a.updated?'Diubah '+new Date(a.updated).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'Belum ada catatan'
function openNote(a){
 editingNote=a
 $('noteName').textContent=a.name
 $('noteTime').textContent=noteTime(a)
 $('noteText').value=a.note
 $('noteText').oninput()
 $('noteError').textContent=''
 $('notePanel').hidden=false
 $('noteText').focus()
}
function hideNote(){
 $('notePanel').hidden=true
 $('noteText').value=''
 editingNote=null
}
$('noteText').oninput=()=>{$('noteCount').textContent=$('noteText').value.length+' / 2000   ·   Ctrl + Enter'}
$('noteBack').onclick=()=>{
 if($('noteText').value===editingNote.note||confirm('Tinggalkan perubahan yang belum disimpan?'))hideNote()
}
$('notePanel').onkeydown=e=>{
 if(e.key==='Escape')$('noteBack').click()
 if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();$('noteSave').click()}
}
$('notePanel').onsubmit=async e=>{
 e.preventDefault()
 if(!editingNote||$('noteSave').disabled)return
 const note=$('noteText').value.trim()
 if(!note&&editingNote.note&&!confirm('Hapus catatan '+editingNote.name+'?'))return
 $('noteText').readOnly=$('noteSave').disabled=$('noteBack').disabled=true
 try{
  const ok=await window.hub.saveNote({id:editingNote.id,updated:editingNote.updated,note})
  if(!ok)throw Error()
  hideNote()
 }catch{$('noteError').textContent='Belum tersimpan. Salin catatan sebelum membuka ulang.'}
 finally{$('noteText').readOnly=$('noteSave').disabled=$('noteBack').disabled=false}
}
function profiles(){
 const list=$('accounts'),scroll=list.scrollTop;list.replaceChildren()
 for(const a of state.accounts){
 if(!(a.name+' '+a.email+' '+a.note).toLowerCase().includes($('search').value.toLowerCase()))continue
 const line=el('div','');list.append(line)
 const pen=btn(line,'✎',()=>openNote(a),'noteBtn'+(a.note?' marked':''))
 pen.title='Catatan '+a.name+(a.note?'\n'+a.note+'\n'+noteTime(a):'')
 pen.setAttribute('aria-label','Catatan '+a.name)
 const b=btn(line,'',()=>send('choose',a.id),'account'+(state.active===a.id?' active':''))
 const gear=btn(line,'⚙',()=>settings(a),'gear')
 gear.title='Pengaturan '+a.name
 gear.setAttribute('aria-label',gear.title)
 b.title=a.name+' · '+a.email+(a.note?'\n'+a.note+'\n'+noteTime(a):'')
 const name=el('span',a.name)
 name.append(el('small',(state.opened.includes(a.id)?'●  ':'')+(state.results[a.id]?.status||'Belum dicek')))
 if(a.note)name.append(el('small',a.note.replace(/\s+/g,' '),'preview'))
 b.append(name)
 }
 list.scrollTop=scroll
}
function dashboard(){
 const rows=state.accounts.flatMap(a=>(state.results[a.id]?.rows||[]).map(r=>({...r,a})))
 const count=Object.values(state.results).filter(r=>r.rows).length
 $('summary').textContent=count+' dari '+state.accounts.filter(a=>a.watch).length+' akun pantauan terbaca  ·  '+(state.checking?'Sedang memeriksa…':'Hanya hasil akun yang berhasil diperiksa.')
 $('tiles').replaceChildren()
 for(const k of ['Baru','Perlu respons','Tunggu pembeli','Cek manual']){
 const b=btn($('tiles'),k,()=>{kind=k;dashboard()})
 b.prepend(el('b',count?rows.filter(r=>r.kind===k).length:'—'))
 if(kind===k)b.style.borderColor='#00786b'
 }
 const out=$('rows');out.replaceChildren()
 for(const r of rows){
 if((kind&&kind!==r.kind)||!(r.a.name+' '+r.text).toLowerCase().includes($('query').value.toLowerCase()))continue
 const b=btn(out,r.a.name+'   ·   '+r.kind+'   ·   '+r.id,()=>send('package',{id:r.a.id,tab:r.tab}))
 b.append(el('small',r.text.replace(/\s+/g,' ').slice(0,280)))
 }
 if(!out.children.length)out.append(el('p',count?'Tidak ada paket yang cocok pada akun terbaca.':'Pilih profil dan login di browser ini, lalu klik Cek semua. Sesi Brave dan Edge terpisah.'))
}
let profileKey,toolKey,tabKey
function render(s){
 state=s
 const pk=JSON.stringify([s.accounts,s.active,s.opened,Object.values(s.results).map(r=>r.status)])
 if(pk!==profileKey){profiles();profileKey=pk}
 const a=s.accounts.find(a=>a.id===s.active),tabs=$('tabs'),tools=$('tools')
 sessionTools.hidden=!a
 const warn=(s.provider||s.central)&&(s.expired||s.previousSession)
 sessionNote.style.display=warn?'block':'none'
 sessionNote.textContent=(s.expired?'Portal meminta login ulang. ':'Tab ini dibuka sebelum login ulang. ')+(s.central?'Klik Akun / TTE untuk memeriksa sesi.':'Periksa akun di tab baru.')
 reopen.hidden=!s.provider
 reopen.textContent=s.canReopen?'Buka ulang menu':'Buka beranda baru'
 reopen.title='Buka di tab baru tanpa menutup tab ini atau mengubah isian.'
 reopen.className=warn?'primary':''
 fillButton.hidden=!s.login
 fillNote.style.display=s.login?'block':'none'
 fillNote.textContent=fillMessages[s.fillStatus]||'Memeriksa formulir…'
 $('main').hidden=!!a;$('dash').className=a?'':'active';$('hint').textContent=a?a.email:''
 if(!a){
 tabKey=toolKey=null
 tabs.replaceChildren();tools.replaceChildren()
 tabs.append(el('strong','Katalog Multi Akun   /   Dashboard'))
 btn(tools,s.checking?'Memeriksa…':'Cek semua',()=>send('check'),'primary')
 tools.append(el('span','Pilih akun untuk membuka semua menu INAPROC'))
 dashboard();return
 }
 const tk=JSON.stringify([a.id,s.tabs])
 if(tk!==tabKey){
 tabKey=tk
 tabs.replaceChildren()
 tabs.append(el('strong',a.name))
 for(const t of s.tabs){
 btn(tabs,t.title,()=>send('tab',t.id),t.current?'':'off')
 btn(tabs,'×',()=>send('close',t.id),'off')
 }
 btn(tabs,'＋',()=>send('new'))
 tabs.querySelector('button:not(.off)')?.scrollIntoView({block:'nearest',inline:'nearest'})
 }
 const address=s.error||s.origin||'Memuat…'
 if(toolKey===a.id){
 const field=$('url')
 if(field.textContent!==address)field.textContent=field.title=address
 return
 }
 toolKey=a.id
 tools.replaceChildren()
 for(const [op,label] of [['back','←'],['forward','→'],['reload','↻']])btn(tools,label,()=>send(op))
 const url=el('span',s.error||s.origin||'Memuat…');url.id='url';url.title=url.textContent;tools.append(url)
 const menu=el('select','');menu.append(el('option','Buka menu…'))
 for(const r of s.routes)menu.append(el('option',r))
 menu.onchange=()=>{if(menu.selectedIndex)send('route',menu.value);menu.selectedIndex=0}
 tools.append(menu);btn(tools,'Nego',()=>send('route','Negosiasi'),'primary')
 btn(tools,'Akun / TTE',()=>send('accountHome',a.id)).title='Buka Manajemen Akun INAPROC di tab baru, lalu pilih Pengaturan → Tanda Tangan Elektronik.'
 btn(tools,'Edge ↗',()=>{if(confirm('Buka profil Edge terpisah untuk akun ini? Login Edge tidak tersambung ke pantauan browser ini.'))send('edge')})
}
$('dash').onclick=()=>send('choose',null)
$('search').oninput=profiles;$('query').oninput=dashboard
$('auto').onchange=()=>send('auto',$('auto').checked)
$('all').onclick=()=>{kind='';dashboard()}
let editing,previous
function settings(a){
 previous=state.active
 if(previous)send('choose',null)
 editing=a?.id
 const f=$('form').elements
 $('heading').textContent=a?'Pengaturan akun':'Tambah akun'
 $('preferences').hidden=!a
 f.name.value=a?.name||''
 f.email.value=a?.email||''
 const saved=!!a&&state.savedIds.includes(a.id)
 f.secret.value=''
 f.secret.disabled=false
 f.secret.placeholder=saved?'Kosongkan untuk mempertahankan':'Masukkan sekali untuk menyimpan'
 f.forget.checked=false
 f.forget.onchange=()=>{f.secret.disabled=f.forget.checked;f.secret.value=''}
 $('forgetLine').hidden=!saved
 $('forgetLine').style.display=saved?'block':'none'
 $('secretNote').textContent=saved?'Tersimpan terenkripsi di Windows.':'Jika diisi, kata sandi disimpan terenkripsi di Windows.'
 f.start.replaceChildren(...state.routes.map(r=>el('option',r)))
 f.start.value=a?.start||'Beranda'
 f.watch.checked=a?.watch??true
 $('dialog').showModal()
}
$('dialog').onclose=()=>{$('form').elements.secret.value='';if(previous)send('choose',previous);previous=null}
$('add').onclick=()=>settings()
$('single').onclick=()=>send('backup',editing)
$('backup').onclick=()=>send('backup')
$('restore').onclick=()=>send('restore')
$('cancel').onclick=()=>$('dialog').close()
$('form').onsubmit=e=>{
 e.preventDefault()
 const f=e.target.elements
 const row={name:f.name.value,email:f.email.value}
 if(editing)send('edit',{...row,id:editing,start:f.start.value,watch:f.watch.checked,password:f.secret.value,forget:f.forget.checked})
 else send('add',row)
}
window.hub.saved(()=>{$('dialog').close()})
window.hub.listen(render);send('ready')
