module.exports=async function logoutPortal(origin){
 if(location.origin!==origin||window!==window.top)return false
 const visible=e=>e.getClientRects().length&&!e.closest('[hidden],[aria-disabled="true"],[disabled]')
 function item(){
  const menus=[...document.querySelectorAll('[role="menu"]')].filter(visible)
  if(menus.length!==1)return null
  const entries=[...menus[0].querySelectorAll('[role="menuitem"]')].filter(visible)
  if(!entries.some(e=>e.innerText.trim()==='Pengaturan'))return null
  const matches=entries.filter(e=>e.innerText.trim()==='Keluar')
  return matches.length===1?matches[0]:null
 }
 let entry=item()
 if(!entry){
  const triggers=[...document.querySelectorAll('[aria-haspopup="menu"]')].filter(e=>
   visible(e)&&e.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]')&&
   (e.closest('header,[role="banner"]')||/Admin Company/i.test(e.innerText)))
  if(triggers.length!==1)return false
  const trigger=triggers[0]
  trigger.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerType:'mouse',bubbles:true,cancelable:true}))
  if(trigger.getAttribute('aria-expanded')!=='true'&&!item()){
   await new Promise(r=>setTimeout(r,120))
   if(trigger.getAttribute('aria-expanded')!=='true'&&!item())trigger.click()
  }
  for(let i=0;i<20&&!entry;i++){
   await new Promise(r=>setTimeout(r,80))
   entry=item()
  }
 }
 if(!entry||location.origin!==origin||document.visibilityState==='hidden'&&origin!=='null')return false
 entry.click()
 return true
}
