import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { createLocalStore } from './stores/local.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const port = Number(process.env.PORT || 4000)
const store = await createLocalStore()
const app = createApp(store)
const distPath = path.join(root, 'dist')

app.use(express.static(distPath))
app.get('*path', (_req, res) => res.sendFile(path.join(distPath, 'index.html')))
app.listen(port, () => console.log('English or something is listening on port ' + port))
