const assert=require('node:assert/strict'),logout=require('./logout.cjs')
global.window=global;global.top=global
global.location={origin:'https://penyedia.inaproc.id'}
let clicks=0
const el=innerText=>({innerText,closest:()=>null,getClientRects:()=>[1],click(){clicks++}})
let entries=[el('Pengaturan'),el('Keluar')]
global.document={visibilityState:'visible',querySelectorAll:q=>q==='[role="menu"]'?[{...el(''),querySelectorAll:()=>entries}]:[]}
;(async()=>{
assert.equal(await logout('https://other.invalid'),false)
assert.equal(await logout(location.origin),true)
entries.push(el('Keluar'))
assert.equal(await logout(location.origin),false)
assert.equal(clicks,1)
console.log('OK')
})()
