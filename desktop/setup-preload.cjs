const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('languaSetup', {
  loadSiteUrl: () => ipcRenderer.invoke('setup:load-site-url'),
  saveSiteUrl: value => ipcRenderer.invoke('setup:save-site-url', value)
})
