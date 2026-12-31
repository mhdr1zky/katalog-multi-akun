const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('hub',{
 version:fn=>ipcRenderer.on('version',(_,text)=>fn(text)),
 saveNote:data=>ipcRenderer.invoke('save-note',data),
 saved:fn=>ipcRenderer.on('saved',()=>fn()),
 send:(op,value)=>ipcRenderer.send('hub',op,value),
 listen:fn=>ipcRenderer.on('state',(_,data)=>fn(data))
})
