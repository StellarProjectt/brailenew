import { timingSafeEqual } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { validDots } from '../shared/braille.js'
import { sameHost } from './api.js'

const TOKEN_FORMAT = /^[A-Za-z0-9_-]{16,64}$/
const FRAME_ID = /^[a-zA-Z0-9_-]{1,32}$/

function send(socket, data) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(data)
}

function event(socket, data) {
  send(socket, JSON.stringify(data))
}

export function attachHardware(server, token = '') {
  const network = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
  const browsers = new Set()
  let board = null
  let owner = null
  let pending = null
  const expected = TOKEN_FORMAT.test(token) ? Buffer.from(token) : null

  function status(socket) {
    event(socket, { type: 'status', online: Boolean(board), device: board?.device ?? null })
  }

  function broadcastStatus() {
    for (const browser of browsers) status(browser)
  }

  function finishFrame(error) {
    if (!pending) return
    const { socket, id, timeout } = pending
    pending = null
    clearTimeout(timeout)
    event(socket, error ? { type: 'error', id, message: error } : { type: 'ack', id })
  }

  server.on('upgrade', (request, socket, head) => {
    const path = request.url?.split('?')[0]
    if (path !== '/ws/ui' && path !== '/ws/esp32') return
    if (path === '/ws/ui' && !sameHost(request)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    network.handleUpgrade(request, socket, head, connection => network.emit('connection', connection, path))
  })

  network.on('connection', (socket, path) => {
    socket.alive = true
    socket.on('error', () => socket.terminate())
    socket.on('pong', () => { socket.alive = true })

    if (path === '/ws/ui') {
      browsers.add(socket)
      status(socket)
      socket.on('message', (data, binary) => {
        if (binary) return
        let frame
        try { frame = JSON.parse(data.toString()) } catch { return }
        if (frame?.type === 'clear' && socket === owner) {
          finishFrame('ล้างจุดแล้ว')
          send(board, 'CLEAR')
          owner = null
          return
        }
        if (frame?.type !== 'cell' || typeof frame.id !== 'string' || !FRAME_ID.test(frame.id) || !validDots(frame.dots)) return
        const fail = message => event(socket, { type: 'error', id: frame.id, message })
        if (!board) return fail('ESP32 ออฟไลน์')
        if (pending) return fail('มีเฟรมรอการตอบรับจากบอร์ด ลองอีกครั้ง')
        if (owner && owner !== socket) return fail('แท็บอื่นกำลังควบคุมบอร์ด ใช้ปุ่มล้างจุดหรือปิดแท็บนั้น')

        owner = socket
        pending = {
          socket, id: frame.id,
          timeout: setTimeout(() => {
            finishFrame('หมดเวลารอ ESP32_ACK')
            board?.terminate()
          }, 1800),
        }
        send(board, `DOTS ${frame.id} ${frame.dots.join('')}`)
        event(socket, { type: 'sent', id: frame.id })
      })
      socket.on('close', () => {
        browsers.delete(socket)
        if (socket !== owner) return
        finishFrame('ปิดหน้าควบคุม')
        send(board, 'CLEAR')
        owner = null
      })
      return
    }

    const authTimer = setTimeout(() => socket.close(1008, 'Authentication required'), 4000)
    socket.on('message', (data, binary) => {
      if (binary) return
      const message = data.toString()
      if (board === socket) {
        if (pending && message === `ACK ${pending.id}`) finishFrame()
        if (pending && message === `BUSY ${pending.id}`) finishFrame('บอร์ดกำลังทำงานจาก Serial Monitor')
        return
      }
      const hello = /^HELLO (ESP32|MOCK) ([A-Za-z0-9_-]{16,64})$/.exec(message)
      const supplied = hello && Buffer.from(hello[2])
      if (!expected || !supplied || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
        socket.close(1008, 'Invalid device token')
        return
      }
      if (board) {
        socket.close(1013, 'A board is already connected')
        return
      }
      clearTimeout(authTimer)
      socket.device = hello[1]
      board = socket
      send(board, 'READY')
      broadcastStatus()
    })
    socket.on('close', () => {
      clearTimeout(authTimer)
      if (board !== socket) return
      board = null
      owner = null
      finishFrame('บอร์ดหลุดการเชื่อมต่อระหว่างส่งจุด')
      broadcastStatus()
    })
  })

  const heartbeat = setInterval(() => {
    for (const socket of network.clients) {
      if (!socket.alive) socket.terminate()
      else {
        socket.alive = false
        if (socket.readyState === WebSocket.OPEN) socket.ping()
      }
    }
  }, 10000)
  heartbeat.unref()
  network.on('close', () => clearInterval(heartbeat))
  return network
}
