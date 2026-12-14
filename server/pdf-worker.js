import { parentPort, workerData } from 'node:worker_threads'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import tesseract from 'tesseract.js'
import { MAX_TEXT, MAX_PDF_PAGES, MAX_PDF_SCAN_PAGES } from '../shared/braille.js'
import { RequestError } from './request-error.js'

const pdfPackage = import.meta.resolve('pdfjs-dist/package.json')
const ocrData = import.meta.resolve('@tesseract.js-data/eng')
const englishModel = fileURLToPath(new URL('./4.0.0_best_int', ocrData))

function pdfAssetDirectory(name) {
  return fileURLToPath(new URL(`./${name}/`, pdfPackage)).split(sep).join('/')
}

function embeddedText(items) {
  const parts = []
  for (const item of items) {
    if (typeof item.str !== 'string') continue
    parts.push(item.str)
    if (item.hasEOL) parts.push('\n')
  }
  return parts.join('').replace(/\0/g, '').trim()
}

async function readScan(pdf, page, recognizer) {
  const original = page.getViewport({ scale: 1 })
  const scale = Math.min(3, 2600 / Math.max(original.width, original.height))
  const viewport = page.getViewport({ scale })
  const canvas = pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height))
  try {
    await page.render({ canvas: canvas.canvas, canvasContext: canvas.context, viewport }).promise
    const { data } = await recognizer.recognize(canvas.canvas.toBuffer('image/png'))
    return data.text.trim()
  } finally {
    pdf.canvasFactory.destroy(canvas)
  }
}

async function extractPages(bytes) {
  const task = getDocument({
    data: bytes,
    cMapUrl: pdfAssetDirectory('cmaps'),
    standardFontDataUrl: pdfAssetDirectory('standard_fonts'),
    wasmUrl: pdfAssetDirectory('wasm'),
    cMapPacked: true,
    disableFontFace: true,
    useSystemFonts: true,
    useWorkerFetch: false,
    maxImageSize: 40_000_000,
    verbosity: 0,
  })
  let recognizer
  try {
    const pdf = await task.promise.catch(error => {
      if (error.name === 'PasswordException') throw new RequestError(422, 'PDF มีรหัสผ่าน โปรดเลือกสำเนาที่เปิดได้โดยไม่ต้องใส่รหัสผ่าน')
      if (error.name === 'InvalidPDFException') throw new RequestError(422, 'เปิด PDF ไม่สำเร็จ โปรดตรวจว่าไฟล์เปิดได้ตามปกติ')
      throw error
    })
    if (pdf.numPages > MAX_PDF_PAGES) throw new RequestError(422, `โปรดแบ่ง PDF เป็นไฟล์ละไม่เกิน ${MAX_PDF_PAGES} หน้า`)

    const pages = []
    let characters = 0
    let scannedPages = 0
    let hasEmbeddedText = false
    let hasScannedText = false
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      try {
        const content = await page.getTextContent()
        let text = embeddedText(content.items)
        if (text) {
          hasEmbeddedText = true
        } else {
          if (++scannedPages > MAX_PDF_SCAN_PAGES) {
            throw new RequestError(422, `โปรดแบ่ง PDF ให้มีหน้าที่ต้องทำ OCR ไม่เกิน ${MAX_PDF_SCAN_PAGES} หน้าต่อไฟล์`)
          }
          recognizer ??= await tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
            langPath: englishModel,
            cacheMethod: 'none',
          })
          text = await readScan(pdf, page, recognizer)
          if (text) hasScannedText = true
        }
        if (text) {
          characters += text.length + (pages.length ? 2 : 0)
          if (characters > MAX_TEXT) throw new RequestError(422, 'ข้อความใน PDF ยาวเกิน 24,000 อักขระ โปรดแบ่งไฟล์เป็นช่วงหน้าสั้น ๆ')
          pages.push(text)
        }
      } finally {
        page.cleanup()
      }
    }

    if (!pages.length) throw new RequestError(422, 'ไม่พบข้อความใน PDF ลองใช้ไฟล์ที่มีตัวอักษรชัดขึ้น')
    return { rawText: pages.join('\n\n'), hasEmbeddedText, hasScannedText }
  } finally {
    try {
      await recognizer?.terminate()
    } finally {
      await task.destroy()
    }
  }
}

try {
  parentPort.postMessage(await extractPages(workerData))
} catch (error) {
  if (!(error instanceof RequestError)) console.error('PDF processing failed:', error.name, error.code ?? '')
  parentPort.postMessage({
    error: error instanceof RequestError
      ? { status: error.status, message: error.message }
      : { status: 422, message: 'อ่าน PDF ไม่สำเร็จ ลองเปิดไฟล์ต้นฉบับหรือแบ่งเป็นช่วงหน้าสั้น ๆ' },
  })
}
