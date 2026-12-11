const { app, BrowserWindow, Menu, ipcMain, session, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')

const settingsPath = path.join(app.getPath('userData'), 'settings.json')
const setupPath = path.join(__dirname, 'setup.html')
let playerWindow = null
let setupWindow = null

function normalizeSiteUrl(value) {
  let url
  try { url = new URL(String(value || '').trim()) } catch { throw new Error('Enter the full address of your Langua website.') }
  const localHost = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(localHost && url.protocol === 'http:'))) throw new Error('Use an HTTPS website address. HTTP is allowed only for localhost development.')
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

async function readSiteUrl() {
  if (process.env.LANGUA_SITE_URL) {
    try { return normalizeSiteUrl(process.env.LANGUA_SITE_URL) } catch { return '' }
  }
  try {
    const settings = JSON.parse(await fs.readFile(settingsPath, 'utf8'))
    return normalizeSiteUrl(settings.siteUrl)
  } catch { return '' }
}

async function writeSiteUrl(siteUrl) {
  await fs.mkdir(path.dirname(settingsPath), { recursive: true })
  await fs.writeFile(settingsPath, JSON.stringify({ siteUrl }, null, 2), 'utf8')
}

function openSetupWindow() {
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.focus()
    return
  }
  setupWindow = new BrowserWindow({
    width: 520,
    height: 590,
    minWidth: 420,
    minHeight: 520,
    resizable: false,
    backgroundColor: '#1c1215',
    webPreferences: {
      preload: path.join(__dirname, 'setup-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false
    }
  })
  setupWindow.loadFile(setupPath)
  setupWindow.on('closed', () => { setupWindow = null })
}

function addPlayerRequestHeader(siteUrl) {
  const origin = new URL(siteUrl).origin
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [origin + '/*'] }, (details, callback) => {
    const requestHeaders = { ...details.requestHeaders }
    try {
      const requestUrl = new URL(details.url)
      if (requestUrl.origin === origin && requestUrl.pathname.startsWith('/api/media/')) requestHeaders['X-Langua-Player'] = 'electron'
    } catch {}
    callback({ requestHeaders })
  })
}

function openPlayerWindow(siteUrl) {
  if (playerWindow && !playerWindow.isDestroyed()) {
    playerWindow.focus()
    return
  }
  const siteOrigin = new URL(siteUrl).origin
  addPlayerRequestHeader(siteUrl)
  playerWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#1c1215',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: false
    }
  })
  playerWindow.setContentProtection(true)
  playerWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url)
      if (target.protocol === 'https:') void shell.openExternal(target.href)
    } catch {}
    return { action: 'deny' }
  })
  playerWindow.webContents.on('will-navigate', (event, destination) => {
    try { if (new URL(destination).origin !== siteOrigin) event.preventDefault() } catch { event.preventDefault() }
  })
  playerWindow.once('ready-to-show', () => playerWindow?.show())
  playerWindow.on('closed', () => { playerWindow = null })
  playerWindow.loadURL(siteUrl)
}

if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient('langua', process.execPath, [path.resolve(process.argv[1])])
else app.setAsDefaultProtocolClient('langua')

ipcMain.handle('setup:load-site-url', async event => {
  if (!event.senderFrame?.url.startsWith('file:')) return ''
  return readSiteUrl()
})

ipcMain.handle('setup:save-site-url', async (event, value) => {
  if (!event.senderFrame?.url.startsWith('file:')) throw new Error('Open setup from the Langua Player app.')
  const siteUrl = normalizeSiteUrl(value)
  await writeSiteUrl(siteUrl)
  setupWindow?.close()
  openPlayerWindow(siteUrl)
  return true
})

const hasLock = app.requestSingleInstanceLock()
if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (playerWindow && !playerWindow.isDestroyed()) {
      if (playerWindow.isMinimized()) playerWindow.restore()
      playerWindow.focus()
    } else if (setupWindow && !setupWindow.isDestroyed()) {
      if (setupWindow.isMinimized()) setupWindow.restore()
      setupWindow.focus()
    } else {
      void readSiteUrl().then(siteUrl => siteUrl ? openPlayerWindow(siteUrl) : openSetupWindow())
    }
  })
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    const siteUrl = await readSiteUrl()
    if (siteUrl) openPlayerWindow(siteUrl)
    else openSetupWindow()
  })
  app.on('activate', () => {
    if (!playerWindow && !setupWindow) void readSiteUrl().then(siteUrl => siteUrl ? openPlayerWindow(siteUrl) : openSetupWindow())
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
}
