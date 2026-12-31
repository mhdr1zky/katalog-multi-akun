const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const {secretFor, profileSeed, chromeAgent} = require('./identity.cjs')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'katalog-identity-'))
try {
 const secret = secretFor(dir)
 assert.deepEqual(secretFor(dir), secret)
 assert.equal(secret.length, 32)
 const a = profileSeed(secret, 'a'), b = profileSeed(secret, 'b')
 assert.equal(profileSeed(secret, 'a'), a)
 assert.notEqual(a, b)
 assert.match(chromeAgent('144.0.0.0'), /Chrome\/144\.0\.0\.0/)
 assert.doesNotMatch(chromeAgent('144.0.0.0'), /Firefox|Electron/)

 let script
 vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'identity-preload.cjs'), 'utf8'), {
  require:()=>({ipcRenderer:{sendSync:()=>a},contextBridge:{executeInMainWorld:x=>{script=x}}}),
  Number
 })
 assert.equal(script.args[0],a)
 class Canvas {
  constructor(){this.width=8;this.height=4}
  getContext(){return new Context()}
  toDataURL(){return 'pixel-data'}
 }
 class Context {
  getImageData(_x,_y,w,h){return {data:new Uint8ClampedArray(w*h*4)}}
  putImageData(image){this.image=image}
  drawImage(){}
  measureText(){return {width:20}}
 }
 class Offline {
  startRendering(){return Promise.resolve({numberOfChannels:1,getChannelData:()=>new Float32Array(100)})}
 }
 const fingerprint=seed=>{
  class FreshContext extends Context {}
  class FreshCanvas extends Canvas {getContext(){return new FreshContext()}}
  class FreshOffline extends Offline {}
  const env={CanvasRenderingContext2D:FreshContext,HTMLCanvasElement:FreshCanvas,
   OfflineAudioContext:FreshOffline,window:{OfflineAudioContext:FreshOffline},
   document:{createElement:()=>new FreshCanvas()},Reflect,Proxy,Uint8ClampedArray,Math}
  vm.runInNewContext(`(${script.func.toString()})(${seed})`,env)
  const ctx=new FreshContext()
  return {pixels:[...ctx.getImageData(0,0,4,1).data],font:ctx.measureText('test').width}
 }
 const first=fingerprint(a),second=fingerprint(b)
 assert.ok(first.pixels.some(Boolean))
 assert.notDeepEqual(first.pixels,second.pixels)
 assert.notEqual(first.font,second.font)
 assert.deepEqual(fingerprint(a),first)
 console.log('OK - stable profile seeds, Chromium UA, preload reader hooks')
} finally {fs.rmSync(dir,{recursive:true,force:true})}
