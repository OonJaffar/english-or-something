const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('languaDesktop', { isDesktopPlayer: true })
