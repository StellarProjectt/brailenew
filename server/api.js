import { randomUUID } from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { DEFAULT_SPEED, MAX_TEXT, MAX_UPLOAD, hasThaiScript, normalizeMath, readMath, translateBraille } from '../shared/braille.js'
import { processWithGemini } from './gemini.js'
import { extractPdf } from './pdf.js'
import { RequestError } from './request-error.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1, fields: 4, fieldSize: MAX_TEXT * 4 } })
const api = express.Router()

function matchesFile({ mimetype, buffer }) {
  const ascii = (from, to) => buffer.toString('ascii', from, to)
  switch (mimetype) {
    case 'application/pdf': return buffer.subarray(0, 1024).includes('%PDF-')
    case 'image/png': return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    case 'image/jpeg': return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
    case 'image/webp': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
    case 'image/heic':
    case 'image/heif': return ascii(4, 8) === 'ftyp' && /heic|heix|hevc|hevx|mif1|msf1/.test(ascii(8, 32))
    default: return false
  }
}

export function sameHost(req) {
  if (!req.headers.origin) return true
  try {
    const origin = new URL(req.headers.origin)
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host
  } catch {
    return false
  }
}

api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!sameHost(req)) return res.status(403).json({ error: 'เปิดหน้าควบคุมจากเซิร์ฟเวอร์นี้โดยตรง' })
  next()
})
api.use(express.json({ limit: '120kb' }))

api.post('/process', upload.single('file'), async (req, res) => {
  const { file } = req
  const { text = '', action = 'translate', term = '', language = 'en-US' } = req.body ?? {}
  if (typeof text !== 'string' || text.length > MAX_TEXT || typeof term !== 'string' || term.length > 200) {
    throw new RequestError(400, 'ข้อความหรือคำศัพท์ยาวเกินกำหนด')
  }
  if (!['translate', 'summarize', 'math', 'explain'].includes(action) || !['th-TH', 'en-US'].includes(language)) {
    throw new RequestError(400, 'โหมดการทำงานหรือภาษาไม่ถูกต้อง')
  }
  if (!file && !text.trim()) throw new RequestError(400, 'พิมพ์ข้อความหรือเลือกไฟล์ก่อนประมวลผล')
  if (file && !matchesFile(file)) throw new RequestError(415, 'เลือกไฟล์ PDF, JPG, PNG, WebP หรือ HEIC/HEIF ที่เปิดอ่านได้')
  if (hasThaiScript(text)) throw new RequestError(422, 'กรุณาใช้ข้อความภาษาอังกฤษหรือตัวเลข 0–9 สำหรับการแปลเป็นเบรลล์')

  const logs = []
  let rawText = text
  const isPdf = file?.mimetype === 'application/pdf'
  const image = isPdf ? undefined : file
  if (isPdf) {
    const extracted = await extractPdf(file.buffer)
    rawText = extracted.rawText
    if (hasThaiScript(rawText)) throw new RequestError(422, 'พบอักษรหรือเลขไทยใน PDF กรุณาเลือกไฟล์ภาษาอังกฤษสำหรับการแปลเป็นเบรลล์')
    if (extracted.hasEmbeddedText) logs.push('PDF_TEXT_OK')
    if (extracted.hasScannedText) logs.push('OCR_OK')
  }

  const normalized = normalizeMath(rawText)
  const basicMath = action === 'math' && /[0-9]/.test(normalized) && /^[\s0-9+*/=(),.-]+$/.test(normalized)
  let brailleText = normalized
  let audio = basicMath ? readMath(rawText, language) : rawText
  if (image || (action !== 'translate' && !basicMath)) {
    const result = await processWithGemini({ file: image, text: rawText, action, term, language })
    if (image && !result.raw_text.trim()) throw new RequestError(422, 'ไม่พบข้อความที่อ่านได้ในไฟล์ ลองใช้ภาพที่ชัดขึ้น')
    if (image && hasThaiScript(result.raw_text)) throw new RequestError(422, 'พบอักษรหรือเลขไทยในไฟล์ กรุณาเลือกไฟล์ภาษาอังกฤษสำหรับการแปลเป็นเบรลล์')
    if (image) rawText = result.raw_text
    brailleText = normalizeMath(result.braille_text.trim() || rawText)
    if (hasThaiScript(brailleText)) throw new RequestError(502, 'Gemini ส่งข้อความเบรลล์เป็นภาษาไทย กรุณาลองประมวลผลอีกครั้ง')
    audio = result.audio_summary.trim() || brailleText
    logs.push(image ? 'OCR_OK' : 'AI_OK')
  }

  if ([rawText, brailleText, audio].some(value => value.length > MAX_TEXT)) {
    throw new RequestError(422, 'ผลลัพธ์ยาวเกิน 24,000 อักขระ โปรดแบ่งไฟล์หรือข้อความเป็นส่วนสั้น ๆ')
  }
  const { sequence, unsupported } = translateBraille(brailleText)
  if (!sequence.length) throw new RequestError(422, 'ไม่พบข้อความสำหรับแปลงเป็นเบรลล์')
  logs.push('BRAILLE_PARSED')
  res.json({
    job: { job_id: randomUUID(), raw_text: rawText, audio_summary: audio, speed_ms: DEFAULT_SPEED, braille_sequence: sequence },
    logs,
    unsupported,
  })
})

api.use((error, _req, res, _next) => {
  if (error instanceof RequestError) return res.status(error.status).json({ error: error.message })
  if (error instanceof multer.MulterError) {
    return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
      error: error.code === 'LIMIT_FILE_SIZE' ? 'ไฟล์ต้องมีขนาดไม่เกิน 12 MB' : 'ข้อมูลอัปโหลดไม่ตรงตามรูปแบบ',
    })
  }
  if (error.status === 413) return res.status(413).json({ error: 'ข้อความยาวเกินกำหนด' })
  if (error instanceof SyntaxError && error.status === 400) return res.status(400).json({ error: 'รูปแบบ JSON ไม่ถูกต้อง' })
  console.error(error.name, error.code ?? '', 'processing failed')
  return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการประมวลผล' })
})

export default api
