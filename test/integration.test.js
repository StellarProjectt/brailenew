import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import express from 'express'
import { WebSocket } from 'ws'
import api from '../server/api.js'
import { attachHardware } from '../server/hardware.js'
import { processWithGemini } from '../server/gemini.js'

const token = 'local-test-token-123456'
const server = createServer(express().use('/api', api))
const network = attachHardware(server, token)
let address

function pdfStream(body, dictionary = '') {
  const bytes = Buffer.from(body)
  return Buffer.concat([
    Buffer.from(`<< /Length ${bytes.length} ${dictionary} >>\nstream\n`), bytes, Buffer.from('\nendstream'),
  ])
}

function twoPagePdf() {
  const raster = createCanvas(900, 420)
  const context = raster.getContext('2d')
  context.fillStyle = 'white'
  context.fillRect(0, 0, 900, 420)
  context.font = '54px Arial, sans-serif'
  context.fillStyle = 'black'
  context.fillText('LOCAL BRAILLE OCR', 75, 165)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 140] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    pdfStream('BT /F1 20 Tf 25 100 Td (Braille Studio) Tj 0 -32 Td (12 + 3 = 15) Tj ET'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 140] /Contents 7 0 R /Resources << /XObject << /Im1 8 0 R >> >> >>',
    pdfStream('q 300 0 0 140 0 0 cm /Im1 Do Q'),
    pdfStream(raster.toBuffer('image/jpeg'), '/Type /XObject /Subtype /Image /Width 900 /Height 420 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'),
  ]
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets = [0]
  let position = chunks[0].length
  for (const [index, object] of objects.entries()) {
    offsets.push(position)
    const body = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), Buffer.from(object), Buffer.from('\nendobj\n')])
    chunks.push(body)
    position += body.length
  }
  const xref = offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  chunks.push(Buffer.from(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${xref}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${position}\n%%EOF\n`))
  return Buffer.concat(chunks)
}

before(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  address = `127.0.0.1:${server.address().port}`
})

after(async () => {
  for (const socket of network.clients) socket.terminate()
  network.close()
  server.close()
  await once(server, 'close')
})

test('multipart text and a simple spoken equation return the canonical job', async () => {
  const form = new FormData()
  form.set('text', '2×3=6')
  form.set('action', 'math')
  const response = await fetch(`http://${address}/api/process`, { method: 'POST', body: form })
  assert.equal(response.status, 200)
  const { job, logs } = await response.json()
  assert.deepEqual(Object.keys(job), ['job_id', 'raw_text', 'audio_summary', 'speed_ms', 'braille_sequence'])
  assert.equal(job.raw_text, '2×3=6')
  assert.equal(job.audio_summary, '2 times 3 equals 6')
  assert.equal(job.speed_ms, 1000)
  assert.deepEqual(job.braille_sequence[0], { char: '#', dots: [0, 0, 1, 1, 1, 1] })
  assert.deepEqual(logs, ['BRAILLE_PARSED'])
})

test('Thai source text is rejected and a Thai math reading keeps English Braille', async () => {
  const processText = (text, options = {}) => fetch(`http://${address}/api/process`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ...options }),
  })
  assert.equal((await processText('สวัสดี 12')).status, 422)
  assert.equal((await processText('A๑')).status, 422)
  const thai = (await (await processText('1+2', { action: 'math', language: 'th-TH' })).json()).job
  const english = (await (await processText('1+2', { action: 'math' })).json()).job
  assert.equal(thai.audio_summary, '1 บวก 2')
  assert.deepEqual(thai.braille_sequence, english.braille_sequence)
})

test('wrong file contents and cross-origin submissions are rejected before processing', async () => {
  const form = new FormData()
  form.set('file', new Blob(['fake file'], { type: 'application/pdf' }), 'fake.pdf')
  assert.equal((await fetch(`http://${address}/api/process`, { method: 'POST', body: form })).status, 415)
  assert.equal((await fetch(`http://${address}/api/process`, { method: 'POST', headers: { Origin: 'https://example.com' } })).status, 403)
})

test('PDF upload extracts embedded text and scans locally in the same job without Gemini', { timeout: 30000 }, async () => {
  const form = new FormData()
  form.set('file', new Blob([twoPagePdf()], { type: 'application/pdf' }), 'braille-mixed.pdf')
  const response = await fetch(`http://${address}/api/process`, { method: 'POST', body: form })
  const result = await response.json()
  assert.equal(response.status, 200, result.error)
  const { job, logs } = result
  assert.match(job.raw_text, /^Braille Studio\n12 \+ 3 = 15\n\nLOCAL BRAILLE OCR$/)
  assert.equal(job.audio_summary, job.raw_text)
  assert.ok(job.braille_sequence.length > 20)
  assert.deepEqual(logs, ['PDF_TEXT_OK', 'OCR_OK', 'BRAILLE_PARSED'])
})

test('a corrupt PDF produces a processing error instead of a Gemini request', async () => {
  const form = new FormData()
  form.set('file', new Blob(['%PDF-1.7\ntruncated fixture'], { type: 'application/pdf' }), 'corrupt.pdf')
  const response = await fetch(`http://${address}/api/process`, { method: 'POST', body: form })
  assert.equal(response.status, 422)
  assert.match((await response.json()).error, /PDF/)
})

test('WebSocket authenticates board, sends exactly six bits, relays ACK and releases on clear', { timeout: 5000 }, async () => {
  const ui = new WebSocket(`ws://${address}/ws/ui`)
  const [offline] = await once(ui, 'message')
  assert.deepEqual(JSON.parse(offline), { type: 'status', online: false, device: null })

  const rejected = new WebSocket(`ws://${address}/ws/esp32`)
  await once(rejected, 'open')
  rejected.send('HELLO ESP32 invalid-token-12345')
  const [code] = await once(rejected, 'close')
  assert.equal(code, 1008)

  const status = once(ui, 'message')
  const board = new WebSocket(`ws://${address}/ws/esp32`)
  await once(board, 'open')
  const ready = once(board, 'message')
  board.send(`HELLO MOCK ${token}`)
  assert.equal(String((await ready)[0]), 'READY')
  assert.deepEqual(JSON.parse((await status)[0]), { type: 'status', online: true, device: 'MOCK' })

  const applied = once(board, 'message')
  const sent = once(ui, 'message')
  ui.send(JSON.stringify({ type: 'cell', id: 'test-1', dots: [1, 0, 1, 0, 1, 0] }))
  assert.equal(String((await applied)[0]), 'DOTS test-1 101010')
  assert.deepEqual(JSON.parse((await sent)[0]), { type: 'sent', id: 'test-1' })
  const acknowledged = once(ui, 'message')
  board.send('ACK test-1')
  assert.deepEqual(JSON.parse((await acknowledged)[0]), { type: 'ack', id: 'test-1' })

  const cleared = once(board, 'message')
  ui.send(JSON.stringify({ type: 'clear' }))
  assert.equal(String((await cleared)[0]), 'CLEAR')
  const disconnected = once(ui, 'message')
  board.close()
  assert.equal(JSON.parse((await disconnected)[0]).online, false)
  ui.close()
})

test('Gemini image mode sends image bytes and a schema without putting the key in the URL', async context => {
  const beforeKey = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'mock-key'
  context.after(() => {
    if (beforeKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = beforeKey
  })
  const converted = { raw_text: '2×3=6', braille_text: '2*3=6', audio_summary: 'สอง คูณ สาม เท่ากับ หก' }
  const image = Buffer.from([255, 216, 255, 217])
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.endsWith(':generateContent'))
    assert.ok(!url.includes('mock-key'))
    assert.equal(options.headers['x-goog-api-key'], 'mock-key')
    const body = JSON.parse(options.body)
    assert.equal(body.generationConfig.responseMimeType, 'application/json')
    assert.match(body.systemInstruction.parts[0].text, /Always write braille_text in English/)
    assert.deepEqual(body.contents[0].parts[1].inlineData, { mimeType: 'image/jpeg', data: image.toString('base64') })
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(converted) }] } }] })
  })
  const response = await processWithGemini({ text: '', term: '', action: 'math', language: 'th-TH', file: { mimetype: 'image/jpeg', buffer: image } })
  assert.deepEqual(response, converted)
})
