const {ipcRenderer, contextBridge} = require('electron')

// Runs at document start, in every frame of a profile's persistent session.
// Only a numeric, profile-specific seed crosses into the page's main world.
const seed = ipcRenderer.sendSync('identity-seed')
if (Number.isInteger(seed)) contextBridge.executeInMainWorld({func: function installIdentity(seed) {
 const bytes = [seed & 255, (seed >>> 8) & 255, (seed >>> 16) & 255, (seed >>> 24) & 255]
 const offset = ((seed >>> 0) + 1) / 4294967296
 const alter = image => {
  for (let n = 0; n < Math.min(4, image.data.length / 4); n++) image.data[n * 4] ^= bytes[n]
  return image
 }

 // Change the copy returned to fingerprint readers, never the visible canvas.
 const getImageData = CanvasRenderingContext2D.prototype.getImageData
 CanvasRenderingContext2D.prototype.getImageData = function (...args) {
  const image = getImageData.apply(this, args)
  return alter(image)
 }
 const toDataURL = HTMLCanvasElement.prototype.toDataURL
 HTMLCanvasElement.prototype.toDataURL = function (...args) {
  if (!this.width || !this.height) return toDataURL.apply(this, args)
  try {
   const copy = document.createElement('canvas')
   copy.width = this.width; copy.height = this.height
   const ctx = copy.getContext('2d')
   ctx.drawImage(this, 0, 0)
   const image = getImageData.call(ctx, 0, 0, Math.min(4, this.width), 1)
   alter(image)
   ctx.putImageData(image, 0, 0)
   return toDataURL.apply(copy, args)
  } catch { return toDataURL.apply(this, args) }
 }

 // Offline audio rendering is the input commonly used for audio fingerprints.
 // Keep live microphone/audio playback untouched.
 if (window.OfflineAudioContext) {
  const render = OfflineAudioContext.prototype.startRendering
  OfflineAudioContext.prototype.startRendering = function (...args) {
   const result = render.apply(this, args)
   return result.then(buffer => {
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
     const data = buffer.getChannelData(channel)
     if (data.length) data[Math.min(73, data.length - 1)] += offset * 1e-5
    }
    return buffer
   })
  }
 }

 // A tiny stable offset changes text measurement without hiding installed fonts.
 const measureText = CanvasRenderingContext2D.prototype.measureText
 CanvasRenderingContext2D.prototype.measureText = function (...args) {
  const metrics = measureText.apply(this, args)
  return new Proxy(metrics, {get(target, prop) {
   if (prop === 'width') return target.width + offset / 64
   const value = Reflect.get(target, prop, target)
   return typeof value === 'function' ? value.bind(target) : value
  }})
 }
}, args:[seed]})
