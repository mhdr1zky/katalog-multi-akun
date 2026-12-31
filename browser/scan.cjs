const delay=ms=>new Promise(r=>setTimeout(r,ms))
function snapshot(){
 if(/Akun Telah Keluar|Anda terdeteksi keluar dari salah satu platform pengadaan/i.test(document.body.innerText))return {loggedOut:true}
 const visible=e=>!!e.getClientRects().length
 const buttons=[...document.querySelectorAll('button,a')].filter(visible)
 const details=buttons.filter(b=>/^lihat detail$/i.test(b.innerText.trim()))
 const rows=details.map(b=>{
 for(let p=b.parentElement;p;p=p.parentElement){
 const text=p.innerText,ids=text.match(/\bEP-[A-Z0-9]+\b/gi)||[]
 if(ids.length>1)break
 if(ids.length===1&&/total harga/i.test(text)&&/pembeli/i.test(text))return {id:ids[0],text:text.slice(0,1500)}
 }
 return null
 })
 return {rows,empty:/Belum ada transaksi negosiasi|Tidak ada transaksi negosiasi yang dapat ditampilkan/i.test(document.body.innerText)}
}
function nextPage(){
 const buttons=[...document.querySelectorAll('button,a')].filter(e=>e.getClientRects().length)
 const tail=buttons.slice(buttons.findLastIndex(b=>/^lihat detail$/i.test(b.innerText.trim()))+1)
 const n=tail.findLastIndex(b=>/^\d+$/.test(b.innerText.trim()))
 let next=tail.find(b=>/^(next( page)?|berikutnya|selanjutnya|halaman (berikutnya|selanjutnya)|go to next page|›|>)$/i.test((b.ariaLabel||b.title||b.innerText).trim()))
 if(!next&&n>=0&&tail[n+1]&&tail[n].parentElement.contains(tail[n+1])&&!(tail[n+1].ariaLabel||tail[n+1].title||tail[n+1].innerText.trim()))next=tail[n+1]
 if(!next)return n>=0?'unknown':'end'
 if(next.disabled||next.getAttribute('aria-disabled')==='true')return 'end'
 next.click();return 'next'
}
async function scan(w,home){
 const out=new Map()
 for(const tab of ['new','ongoing']){
 const url=home+'negotiation?status='+tab
 await w.loadURL(url)
 const seen=new Set()
 for(let page=0;page<100;page++){
 let data
 for(let i=0;i<40;i++){
 await delay(350)
 const u=new URL(w.getURL())
 if(u.origin!==new URL(home).origin||u.pathname.replace(/\/$/,'')!='/negotiation')throw Error('Cek login')
 if(u.searchParams.get('status')!==tab)throw Error('Cek manual')
 const d=await w.executeJavaScript('('+snapshot+')()')
 if(d.loggedOut)throw Error('Cek login')
 if(d.rows.some(r=>!r))throw Error('Cek manual')
 if(d.rows.length&&!seen.has(d.rows[0].id)){data=d;break}
 if(d.empty&&!d.rows.length&&!seen.size&&i>3){data=d;break}
 }
 if(!data)throw Error('Cek manual')
 if(!data.rows.length)break
 for(const r of data.rows){
 if(seen.has(r.id))throw Error('Cek manual')
 seen.add(r.id)
 const who=r.text.split('Rp')[0].match(/Menunggu\s+(?:Respons?|Tanggapan|Balasan|Konfirmasi)\s+(?:dari\s+)?(Pembeli|Penyedia|Anda)\b/i)?.[1]
 const kind=who?.toLowerCase()==='pembeli'?'Tunggu pembeli':tab==='new'?'Baru':who?'Perlu respons':'Cek manual'
 out.set(r.id,{...r,tab,kind})
 }
 const result=await w.executeJavaScript('('+nextPage+')()')
 if(result==='end')break
 if(result!=='next'||page===99)throw Error('Cek manual')
 }
 }
 return [...out.values()]
}
module.exports=scan
