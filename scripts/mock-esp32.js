import { WebSocket } from 'ws'

const token = process.env.ESP32_TOKEN
if (!/^[A-Za-z0-9_-]{16,64}$/.test(token ?? '')) {
  console.error('Set a valid ESP32_TOKEN in .env first.')
  process.exit(1)
}

const url = process.env.ESP32_MOCK_URL || `ws://127.0.0.1:${process.env.PORT || 3000}/ws/esp32`
const board = new WebSocket(url)
board.on('open', () => board.send(`HELLO MOCK ${token}`))
board.on('message', buffer => {
  const message = buffer.toString()
  if (message === 'READY') console.log('Mock ESP32 connected. Waiting for Braille cells.')
  if (message === 'CLEAR') console.log('CLEAR → 000000')
  const frame = /^DOTS ([\w-]+) ([01]{6})$/.exec(message)
  if (frame) {
    console.log(`${frame[1]} → ${frame[2]} · ACK`)
    board.send(`ACK ${frame[1]}`)
  }
})
board.on('error', error => console.error(error.message))
board.on('close', (code, reason) => {
  console.log(`Mock ESP32 disconnected (${code}) ${reason}`)
  if (code !== 1000) process.exitCode = 1
})
process.on('SIGINT', () => board.close(1000))
