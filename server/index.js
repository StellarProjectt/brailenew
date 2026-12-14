import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import api from './api.js'
import { attachHardware } from './hardware.js'

const app = express()
const server = createServer(app)
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
app.disable('x-powered-by')
app.use('/api', api)
app.use('/api', (_req, res) => res.status(404).json({ error: 'ไม่พบ API ที่ขอ' }))
attachHardware(server, process.env.ESP32_TOKEN)

if (process.argv.includes('--dev')) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server } } })
  app.use(vite.middlewares)
} else {
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
}

server.listen(port, host, () => console.log(`Braille Studio · http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`))
