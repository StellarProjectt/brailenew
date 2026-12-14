import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, CircleAlert, Code2, FileText, Grid2X2, X } from 'lucide-react'
import { DEFAULT_SPEED, EMPTY_DOTS, MAX_UPLOAD, hasThaiScript, parseManualDots, translateBraille } from '../shared/braille.js'
import { BrailleMark, BoardBadge, HelpButton, InputPanel, ManualPanel, MonitorPanels, ResultPanel, VirtualCell } from './StudioPanels.jsx'
import { useHardware } from './useHardware.js'
import { detectVoiceAction, useSpeech } from './useSpeech.js'

const eventLabels = { PDF_TEXT_OK: 'ดึงข้อความจาก PDF ในเครื่องสำเร็จ', OCR_OK: 'อ่านข้อความด้วย OCR สำเร็จ', AI_OK: 'Gemini ประมวลผลสำเร็จ', BRAILLE_PARSED: 'สร้างลำดับเซลล์เบรลล์แล้ว' }
const uploadTypes = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }

function getView() {
  return window.location.hash === '#developer' ? 'developer' : 'workspace'
}

export default function App() {
  const [view, setView] = useState(getView)
  const [inputMode, setInputMode] = useState('text')
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [action, setAction] = useState('translate')
  const [term, setTerm] = useState('')
  const [language, setLanguage] = useState('en-US')
  const [busy, setBusy] = useState(false)
  const [workspaceResult, setWorkspaceResult] = useState(null)
  const [developerResult, setDeveloperResult] = useState(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [index, setIndex] = useState(-1)
  const [speed, setSpeed] = useState(DEFAULT_SPEED)
  const [playing, setPlaying] = useState(false)
  const [sending, setSending] = useState(false)
  const [sync, setSync] = useState(false)
  const [manual, setManual] = useState({ text: '', dots: '' })
  const [manualMode, setManualMode] = useState('text')
  const [paddle, setPaddle] = useState([...EMPTY_DOTS])
  const [logs, setLogs] = useState([])
  const [announce, setAnnounce] = useState(false)
  const debug = view === 'developer'
  const active = debug ? developerResult ?? workspaceResult : workspaceResult
  const job = active?.job ?? null
  const sequenceCount = job?.braille_sequence.length ?? 0
  const epoch = useRef(0)
  const sendingNow = useRef(false)
  const finished = useRef(false)
  const hasDeveloperJob = useRef(false)
  const request = useRef(false)
  const logCounter = useRef(0)
  const help = useRef(null)
  const heading = useRef(null)
  const focusView = useRef(false)

  const log = useCallback((code, message) => {
    const entry = { id: ++logCounter.current, code, message, time: new Date().toLocaleTimeString('en-GB') }
    setLogs(items => [...items.slice(-149), entry])
  }, [])
  const hardware = useHardware(log)
  const speech = useSpeech(setError)

  const resetCell = useCallback(() => {
    epoch.current++
    sendingNow.current = false
    finished.current = false
    setSending(false)
    setPlaying(false)
    setIndex(-1)
    hardware.clear()
  }, [hardware.clear])

  useEffect(() => {
    const update = () => {
      const next = getView()
      if (next === view) return
      focusView.current = true
      resetCell()
      setError('')
      setFeedback('')
      if (next === 'developer' ? developerResult ?? workspaceResult : workspaceResult) setIndex(0)
      setView(next)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [developerResult, resetCell, view, workspaceResult])

  useEffect(() => {
    if (focusView.current) heading.current.focus()
  }, [view])

  const present = useCallback(async (target, activeJob, useBoard) => {
    const cell = activeJob?.braille_sequence[target]
    if (!cell || sendingNow.current) return
    const operation = epoch.current
    finished.current = false
    if (!useBoard) {
      setIndex(target)
      return
    }
    sendingNow.current = true
    setSending(true)
    try {
      await hardware.send(cell.dots, cell.char === ' ' ? 'เว้นวรรค' : cell.char)
      if (operation === epoch.current) setIndex(target)
    } catch (reason) {
      if (operation !== epoch.current) return
      setPlaying(false)
      setError(reason.message)
      log('WS_ERROR', reason.message)
    } finally {
      if (operation === epoch.current) {
        sendingNow.current = false
        setSending(false)
      }
    }
  }, [hardware.send, log])

  useEffect(() => {
    if (!playing || sending || !job) return
    const timer = setTimeout(() => {
      if (index + 1 >= sequenceCount) {
        finished.current = true
        setPlaying(false)
        setFeedback('เล่นครบทุกเซลล์แล้ว')
      } else void present(index + 1, job, sync)
    }, speed)
    return () => clearTimeout(timer)
  }, [index, job, playing, present, sending, sequenceCount, speed, sync])

  useEffect(() => {
    if (sync && !hardware.online) {
      setPlaying(false)
      setSync(false)
      setFeedback('บอร์ดออฟไลน์แล้ว ใช้ตัวจำลองต่อได้')
    }
  }, [hardware.online, sync])

  function togglePlayback() {
    if (playing) { setPlaying(false); return }
    if (!job || sendingNow.current) return
    setError('')
    setFeedback('')
    setPlaying(true)
    void present(finished.current || index < 0 ? 0 : index, job, sync)
  }

  function step(direction) {
    if (sendingNow.current) return
    setPlaying(false)
    setError('')
    setFeedback('')
    const target = Math.max(0, Math.min(sequenceCount - 1, index + direction))
    void present(target, job, sync)
  }

  function changeSync(enabled) {
    if (!enabled) resetCell()
    setSync(enabled)
    if (enabled && index >= 0) void present(index, job, true)
    setFeedback(enabled ? 'เปิดการส่งจุดไป ESP32 แล้ว' : 'ใช้ตัวจำลองบนเว็บ')
  }

  function loadJob(nextJob, unsupported, language, forDeveloper = false) {
    const result = { job: nextJob, unsupported, language }
    if (forDeveloper) {
      hasDeveloperJob.current = true
      setDeveloperResult(result)
    } else setWorkspaceResult(result)
    if (getView() === 'workspace' || forDeveloper || !hasDeveloperJob.current) {
      resetCell()
      speech.stop()
      setIndex(0)
    }
    setFeedback(`พร้อมแสดงผล ${nextJob.braille_sequence.length.toLocaleString()} เซลล์`)
    if (unsupported.length) log('BRAILLE_UNSUPPORTED', `พบอักขระที่ยังไม่รองรับ ${unsupported.length} แบบ`)
  }

  function selectFile(next) {
    setError('')
    if (!next) { setFile(null); return }
    setFile(null)
    const extension = next.name.toLowerCase().split('.').at(-1)
    const mime = Object.values(uploadTypes).includes(next.type) ? next.type : uploadTypes[extension]
    if (!mime) return setError('เลือกไฟล์ชนิด PDF, JPG, PNG, WebP หรือ HEIC/HEIF')
    if (next.size === 0 || next.size > MAX_UPLOAD) return setError('ไฟล์ต้องมีขนาดมากกว่า 0 และไม่เกิน 12 MB')
    setFile(next.type === mime ? next : new File([next], next.name, { type: mime }))
  }

  async function translate(command = { action, term }) {
    if (request.current) return
    setError('')
    setFeedback('')
    if (inputMode === 'file' && !file) return setError('เลือกไฟล์หรือถ่ายรูปก่อนแปลง')
    if (inputMode === 'text' && !text.trim()) return setError('พิมพ์ข้อความก่อนแปลง')
    const form = new FormData()
    form.set('text', inputMode === 'text' ? text : '')
    form.set('action', command.action)
    form.set('term', command.term)
    form.set('language', language)
    if (inputMode === 'file') form.set('file', file)
    request.current = true
    setBusy(true)
    setFeedback('กำลังประมวลผลข้อมูล')
    log('PROCESSING', inputMode === 'file' ? 'ส่งไฟล์เพื่อประมวลผล' : 'ประมวลผลข้อความ')
    try {
      const response = await fetch('/api/process', { method: 'POST', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'คำขอไม่สำเร็จ')
      for (const code of data.logs) log(code, eventLabels[code] ?? '')
      loadJob(data.job, data.unsupported, language)
    } catch (reason) {
      const message = reason instanceof TypeError ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ โปรดลองใหม่' : reason.message
      setFeedback('')
      setError(message)
      log('PROCESS_ERROR', message)
    } finally {
      request.current = false
      setBusy(false)
    }
  }

  function voiceCommand() {
    setError('')
    speech.listen(language, words => {
      const command = detectVoiceAction(words)
      log('VOICE_COMMAND', words)
      if (!command) return setError(language === 'en-US'
        ? 'ลองใช้คำสั่ง “summarize this page”, “read the equation” หรือ “explain the term”'
        : 'คำสั่งที่รู้จักคือ สรุปหน้านี้ อ่านสมการ และอธิบายคำศัพท์')
      setAction(command.action)
      setTerm(command.term)
      void translate(command)
    })
  }

  function loadExample() {
    setText('Hello Braille\n12 + 3 = 15')
    setError('')
    setFeedback('ใส่ข้อความตัวอย่างแล้ว')
    document.getElementById('source')?.focus()
  }

  function useManual(raw, mode, oneCell) {
    setError('')
    try {
      if (mode === 'text' && hasThaiScript(raw)) throw new Error('ใช้ข้อความภาษาอังกฤษ ตัวเลข 0–9 หรือเลือกโหมดรหัสจุด')
      const result = mode === 'dots' ? { sequence: parseManualDots(raw), unsupported: [] } : translateBraille(raw)
      if (!result.sequence.length || !raw.trim()) throw new Error('กรอกข้อความทดสอบก่อนเล่น')
      const next = {
        job_id: `manual-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`,
        raw_text: raw,
        audio_summary: mode === 'dots' ? `Test pattern, ${result.sequence.length} cells` : raw,
        speed_ms: speed,
        braille_sequence: result.sequence,
      }
      loadJob(next, result.unsupported, 'en-US', true)
      log('BRAILLE_PARSED', `ชุดทดสอบ ${result.sequence.length} เซลล์`)
      setPlaying(!oneCell)
      void present(0, next, sync)
    } catch (reason) { setError(reason.message) }
  }

  function showWorkspaceResult() {
    hasDeveloperJob.current = false
    setDeveloperResult(null)
    resetCell()
    setIndex(0)
    setError('')
    setFeedback('แสดงข้อมูลจากผลแปลล่าสุด')
  }

  const raw = view === 'developer' && job ? JSON.stringify({ ...job, speed_ms: speed }, null, 2) : ''
  async function copyJson() {
    try {
      await navigator.clipboard.writeText(raw)
      setFeedback('คัดลอก JSON แล้ว')
    } catch {
      setError('เบราว์เซอร์ไม่อนุญาตให้คัดลอก ใช้ปุ่มดาวน์โหลด JSON ได้')
    }
  }

  function saveJson() {
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `braille-${job.job_id}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const simulator = <VirtualCell {...{ job, index, playing, sending, speed, setSpeed, sync, hardware, debug }}
    toggle={togglePlayback} step={step} clear={resetCell} onSync={changeSync} />

  return <div className="app-shell">
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('main-content').focus() }}>ข้ามไปเนื้อหาหลัก</a>
    <aside className="sidebar" aria-label="เมนูด้านข้าง">
      <a className="brand" href="#workspace" aria-label="Braille Studio หน้าเครื่องแปล"><BrailleMark /><span>Braille Studio<small>6-Dot Translator</small></span></a>
      <nav className="main-nav" aria-label="พื้นที่ทำงาน">
        <p className="nav-label">พื้นที่ทำงาน</p>
        <a className="side-link" href="#workspace" aria-current={!debug ? 'page' : undefined}><Grid2X2 size={19} aria-hidden="true" /><span>เครื่องแปลเบรลล์</span></a>
        <a className="side-link" href="#developer" aria-current={debug ? 'page' : undefined}><Code2 size={20} aria-hidden="true" /><span>โหมดนักพัฒนา</span></a>
      </nav>
      <div className="side-footer"><HelpButton onClick={() => help.current.showModal()} /></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs"><span>พื้นที่ทำงาน</span><ChevronRight size={15} aria-hidden="true" /><strong>{debug ? 'โหมดนักพัฒนา' : 'เครื่องแปลเบรลล์'}</strong></div>
        <BoardBadge online={hardware.online} device={hardware.device} />
      </header>
      <main id="main-content" className="content" tabIndex={-1}>
        <div className="page-heading">
          <div><h1 ref={heading} tabIndex={-1}>{debug ? 'โหมดนักพัฒนา' : 'เครื่องแปลเบรลล์อัจฉริยะ'}</h1>
            <p>{debug ? 'ทดสอบเซลล์ 6 จุด ควบคุม ESP32 และตรวจสอบข้อมูลที่ส่ง' : 'แปลงข้อความภาษาอังกฤษ เอกสาร และรูปภาพ เป็นเบรลล์ 6 จุดพร้อมเสียงอ่าน'}</p>
          </div>
          {!debug && <a href="#developer" className="button secondary debug-link"><Code2 size={19} aria-hidden="true" /> เปิดตัวทดสอบ <ArrowRight size={16} aria-hidden="true" /></a>}
          {debug && developerResult && workspaceResult && <button type="button" className="button secondary" onClick={showWorkspaceResult}><FileText size={18} aria-hidden="true" /> ใช้ผลแปลล่าสุด</button>}
        </div>
        {error && <div className="alert" role="alert"><CircleAlert size={19} aria-hidden="true" /><span>{error}</span><button onClick={() => setError('')} className="button icon-button" aria-label="ปิดข้อความแจ้งเตือน"><X size={18} aria-hidden="true" /></button></div>}
        <div className="sr-only" role="status">{feedback}</div>
        {debug ? <div className="panel-grid developer-grid">
          {simulator}
          <ManualPanel mode={manualMode} setMode={setManualMode} manual={manual} setManual={setManual} paddle={paddle} setPaddle={setPaddle}
            onSubmit={() => useManual(manual[manualMode], manualMode, false)} onPaddle={() => useManual(paddle.join(''), 'dots', true)} />
          <MonitorPanels {...{ raw, logs, announce, setAnnounce }} onCopy={copyJson} onSave={saveJson} onClear={() => setLogs([])} />
        </div> : <div className="panel-grid">
          <InputPanel {...{ inputMode, setInputMode, text, setText, file, selectFile, action, setAction, term, setTerm, language, setLanguage, busy, speech, translate, voiceCommand, loadExample }} />
          {simulator}
          <ResultPanel job={job} unsupported={active?.unsupported} language={active?.language} speech={speech} />
        </div>}
        <footer className="workspace-footer"><span>Braille Studio</span><span>English Braille · 6 จุด</span></footer>
      </main>
    </div>
    <dialog ref={help} className="help-dialog" aria-labelledby="help-title">
      <div className="dialog-header"><h2 id="help-title">คู่มือการใช้งาน</h2><form method="dialog"><button className="button secondary icon-button" aria-label="ปิดคู่มือ"><X size={20} aria-hidden="true" /></button></form></div>
      <ol><li>พิมพ์ข้อความภาษาอังกฤษหรือเลือกไฟล์ภาษาอังกฤษ แล้วเลือกการทำงาน</li><li>กดแปลงเป็นเบรลล์ แล้วกดอ่านออกเสียงหรือเล่นตัวจำลอง</li><li>หากต้องการควบคุมบอร์ด ให้เปิดโหมดนักพัฒนาแล้วเปิดการส่งจุดไปยัง ESP32 เมื่อบอร์ด Online</li></ol>
      <p>ถ้าไมโครโฟนใช้ไม่ได้ ให้เลือกการทำงานจากเมนู เว็บอ่าน PDF ในเครื่อง รูปภาพเดี่ยวและการวิเคราะห์ด้วย AI ใช้ Gemini API Key ที่เซิร์ฟเวอร์</p>
    </dialog>
  </div>
}
