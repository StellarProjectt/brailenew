import { Worker } from 'node:worker_threads'
import { RequestError } from './request-error.js'

let workerBusy = false

export async function extractPdf(buffer) {
  if (workerBusy) throw new RequestError(429, 'เซิร์ฟเวอร์กำลังอ่าน PDF อีกไฟล์หนึ่ง โปรดลองใหม่เมื่อเสร็จ')
  workerBusy = true
  let worker
  let timeout
  try {
    const bytes = Uint8Array.from(buffer)
    worker = new Worker(new URL('./pdf-worker.js', import.meta.url), {
      workerData: bytes,
      transferList: [bytes.buffer],
    })
    const result = await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new RequestError(504, 'อ่าน PDF ใช้เวลานานเกินกำหนด โปรดแบ่งไฟล์เป็นช่วงหน้าสั้น ๆ')), 120_000)
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', () => reject(new Error('PDF worker exited without a result')))
    })
    if (result.error) throw new RequestError(result.error.status, result.error.message)
    return result
  } finally {
    clearTimeout(timeout)
    try {
      await worker?.terminate()
    } finally {
      workerBusy = false
    }
  }
}
