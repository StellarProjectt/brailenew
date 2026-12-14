import {
  Activity, ArrowDownToLine, AudioLines, Braces, ChevronDown, CircleHelp, CloudUpload, Copy,
  FileText, Grid2X2, ImagePlus, Keyboard, Mic, Pause, Play, RotateCcw, SkipBack, SkipForward,
  Square, Terminal, Volume2,
} from 'lucide-react'
import { EMPTY_DOTS, MAX_SPEED, MAX_TEXT, MIN_SPEED, unicodeCell } from '../shared/braille.js'

export function BrailleMark() {
  return <span className="brand-mark" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</span>
}

export function PanelHeader({ icon: Icon, title, subtitle, id, children }) {
  return <div className="panel-head">
    <span className="section-icon"><Icon size={20} aria-hidden="true" /></span>
    <div className="min-w-0"><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
    {children}
  </div>
}

export function BoardBadge({ online, device }) {
  return <span role="status" className={`board-badge ${online ? 'is-online' : ''}`}>
    <i aria-hidden="true" />{device === 'MOCK' ? 'ESP32 จำลอง' : 'ESP32'} <b>{online ? 'Online' : 'Offline'}</b>
  </span>
}

export function InputPanel({ inputMode, setInputMode, text, setText, file, selectFile, action, setAction,
  term, setTerm, language, setLanguage, busy, speech, translate, voiceCommand, loadExample }) {
  const voiceHint = language === 'en-US' ? 'ลองพูด “summarize this page” หรือ “read the equation”' : 'ลองพูด “สรุปหน้านี้” หรือ “อ่านสมการ”'
  const uploadHint = file && file.type !== 'application/pdf'
    ? 'รูปภาพที่เลือกจะถูกส่งไปให้ Gemini อ่านข้อความ'
    : 'ระบบอ่านข้อความและสแกน PDF ในเครื่อง การสรุป อธิบายศัพท์ หรืออ่านสมการซับซ้อนจะส่งเฉพาะข้อความที่ถอดได้ไปให้ Gemini'
  return <section className="panel input-panel" aria-labelledby="input-title">
    <PanelHeader icon={FileText} title="ข้อมูลต้นฉบับ" subtitle="รองรับข้อความภาษาอังกฤษและสมการ" id="input-title" />
    <form onSubmit={event => { event.preventDefault(); translate() }} aria-busy={busy}>
      <div className="segmented" role="group" aria-label="ประเภทข้อมูลต้นฉบับ">
        <button type="button" aria-pressed={inputMode === 'text'} onClick={() => setInputMode('text')}><Keyboard size={17} aria-hidden="true" /> พิมพ์ข้อความ</button>
        <button type="button" aria-pressed={inputMode === 'file'} onClick={() => setInputMode('file')}><CloudUpload size={17} aria-hidden="true" /> อัปโหลดไฟล์</button>
      </div>
      {inputMode === 'text' ? <div className="field mt-5">
        <div className="field-heading"><label htmlFor="source">ข้อความของคุณ</label><button className="text-action" type="button" onClick={loadExample} disabled={busy}>ใช้ข้อความตัวอย่าง</button></div>
        <textarea id="source" value={text} onChange={event => setText(event.target.value)} maxLength={MAX_TEXT}
          placeholder="พิมพ์หรือวางข้อความที่นี่…&#10;เช่น Hello Braille หรือ 12 + 3 = 15" />
        <small className="field-count">{text.length.toLocaleString()} / {MAX_TEXT.toLocaleString()} อักขระ</small>
      </div> : <div className="file-fields mt-5">
        <div className="upload-area">
          <CloudUpload size={27} aria-hidden="true" />
          <div className="upload-name">{file?.name ?? 'อัปโหลดเอกสารหรือรูปภาพ'}</div>
          <p id="upload-hint">ไฟล์ภาษาอังกฤษ · PDF, JPG, PNG, WebP, HEIC/HEIF · สูงสุด 12 MB</p>
          <div className="flex flex-wrap justify-center gap-2">
            <label className="button secondary file-button"><FileText size={16} aria-hidden="true" /> เลือกไฟล์
              <input type="file" className="sr-only" aria-describedby="upload-hint" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
                onChange={event => { selectFile(event.target.files[0]); event.target.value = '' }} />
            </label>
            <label className="button secondary file-button"><ImagePlus size={16} aria-hidden="true" /> ถ่ายรูป
              <input type="file" className="sr-only" aria-describedby="upload-hint" accept="image/*" capture="environment"
                onChange={event => { selectFile(event.target.files[0]); event.target.value = '' }} />
            </label>
            {file && <button type="button" className="button secondary" onClick={() => selectFile(null)}>ลบไฟล์</button>}
          </div>
        </div>
        <p className="field-note">{uploadHint}</p>
      </div>}
      <div className="input-settings mt-5">
        <div className="field"><label htmlFor="action">การทำงาน</label><div className="select-wrap"><select id="action" value={action} onChange={event => setAction(event.target.value)}>
          <option value="translate">แปลงเป็นเบรลล์</option><option value="summarize">สรุปเนื้อหา</option><option value="math">อ่านสมการ</option><option value="explain">อธิบายคำศัพท์</option>
        </select><ChevronDown size={16} aria-hidden="true" /></div></div>
        <div className="field"><label htmlFor="language">ภาษาเสียง</label><div className="select-wrap"><select id="language" value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="en-US">English</option><option value="th-TH">ไทย</option>
        </select><ChevronDown size={16} aria-hidden="true" /></div></div>
      </div>
      {action === 'explain' && <div className="field mt-4"><label htmlFor="term">คำศัพท์ที่ต้องการอธิบาย (ไม่บังคับ)</label>
        <input id="term" value={term} maxLength={200} onChange={event => setTerm(event.target.value)} placeholder="เช่น พลังงานจลน์" />
      </div>}
      <div className="form-actions mt-5">
        <button className="button primary grow" disabled={busy} type="submit"><Grid2X2 size={18} aria-hidden="true" />{busy ? 'กำลังประมวลผล…' : 'แปลงเป็นเบรลล์'}</button>
        <button className="button secondary mic-button" type="button" aria-pressed={speech.listening} onClick={voiceCommand} disabled={busy}>
          <Mic size={18} aria-hidden="true" />{speech.listening ? 'หยุดฟัง' : 'สั่งด้วยเสียง'}
        </button>
      </div>
      <p className="field-note mt-3" aria-live="polite">{speech.listening ? 'กำลังฟังคำสั่งเสียง…' : speech.Recognition ? voiceHint : 'เบราว์เซอร์นี้ใช้เมนูการทำงานแทนคำสั่งเสียงได้'}</p>
    </form>
  </section>
}

const illustration = { char: 'g', dots: [1, 1, 0, 1, 1, 0] }
const visualOrder = [1, 4, 2, 5, 3, 6]

export function VirtualCell({ job, index, playing, sending, speed, setSpeed, toggle, step, clear,
  sync, onSync, hardware, debug }) {
  const sequence = job?.braille_sequence ?? []
  const frame = sequence[index] ?? (!job ? illustration : { char: '', dots: EMPTY_DOTS })
  const label = frame.char === ' ' ? 'เว้นวรรค' : frame.char || 'ว่าง'
  const lifted = frame.dots.flatMap((bit, offset) => bit ? [offset + 1] : [])
  const count = Math.max(0, index + 1)
  const progress = sequence.length ? count / sequence.length * 100 : 0
  const controlBusy = sending && !playing
  return <section className={`panel cell-panel ${debug ? 'cell-debug' : ''}`} aria-labelledby="cell-title">
    <PanelHeader icon={Grid2X2} title="ตัวจำลองเบรลล์" subtitle="เซลล์เสมือน 6 จุด" id="cell-title">
      <span className={`cell-status ${playing || sync ? 'cell-playing' : ''}`}><i aria-hidden="true" />{sync ? 'ส่งไป ESP32' : playing ? 'กำลังเล่น' : job ? 'พร้อมทดสอบ' : 'ตัวอย่าง'}</span>
    </PanelHeader>
    <div className="cell-stage">
      <div className="dot-board" role="img" aria-label={`${label} จุดที่ยก ${lifted.join(', ') || 'ไม่มี'}`}>
        {visualOrder.map(dot => <span className={`visual-dot ${frame.dots[dot - 1] ? 'raised' : ''}`} key={dot} aria-hidden="true">{dot}</span>)}
      </div>
      <div className="stage-caption"><span>{job ? 'อักขระปัจจุบัน' : 'อักขระตัวอย่าง'}</span><strong>{label}</strong></div>
    </div>
    <div className="sequence-header"><span>ตำแหน่งเซลล์</span><span>{count.toLocaleString()} / {sequence.length.toLocaleString()}</span></div>
    <div className="progress-track" role="progressbar" aria-label="ตำแหน่งในลำดับเบรลล์" aria-valuemin={0} aria-valuemax={sequence.length || 1} aria-valuenow={count}><i style={{ width: `${progress}%` }} /></div>
    <div className="play-controls">
      <button className="button secondary icon-button" aria-label="เซลล์ก่อนหน้า" title="เซลล์ก่อนหน้า" disabled={count <= 1 || sending} onClick={() => step(-1)}><SkipBack size={19} aria-hidden="true" /></button>
      <button className="button playback-button" disabled={!sequence.length || controlBusy} onClick={toggle}>
        {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{playing ? 'พัก' : 'เล่น'}
      </button>
      <button className="button secondary icon-button" aria-label="เซลล์ถัดไป" title="เซลล์ถัดไป" disabled={count >= sequence.length || sending} onClick={() => step(1)}><SkipForward size={19} aria-hidden="true" /></button>
      {debug && <button className="button secondary icon-button" aria-label="ล้างจุดและกลับจุดเริ่มต้น" title="ล้างจุด" disabled={!job} onClick={clear}><RotateCcw size={18} aria-hidden="true" /></button>}
    </div>
    {debug && <div className="cell-settings">
      <div className="field"><div className="field-heading"><label htmlFor="speed">เวลาแสดงต่อเซลล์</label><output htmlFor="speed">{speed.toLocaleString()} ms</output></div>
        <input type="range" id="speed" min={MIN_SPEED} max={MAX_SPEED} step="50" value={speed} onChange={event => setSpeed(Number(event.target.value))} aria-valuetext={`${speed} มิลลิวินาที`} />
      </div>
      <label className="sync-control"><input type="checkbox" checked={sync} onChange={event => onSync(event.target.checked)} disabled={!hardware.online && !sync} /> ส่งจุดไปยัง ESP32</label>
      <p className="field-note">{!hardware.online ? 'เชื่อมต่อบอร์ดเพื่อเปิดการส่งจุด' : sync ? 'รอ ESP32 ตอบรับทุกเซลล์ก่อนเล่นต่อ' : 'กดเปิดเพื่อส่งจุดตามตัวจำลอง'}</p>
    </div>}
    <div className="sr-only" aria-live={playing ? 'off' : 'polite'}>{job ? `เซลล์ ${count} จาก ${sequence.length} ${label} จุดที่ยก ${lifted.join(', ') || 'ไม่มี'}` : ''}</div>
  </section>
}

export function ResultPanel({ job, unsupported, language, speech }) {
  return <section className="panel result-panel" aria-labelledby="result-title">
    <PanelHeader icon={AudioLines} title="ผลการแปล" subtitle="ดูเบรลล์หรือฟังผลลัพธ์จากลำโพง" id="result-title">
      {job && <button className="button secondary ml-auto" onClick={() => speech.speak(job.audio_summary, language)}>
        {speech.speaking ? <Square size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}{speech.speaking ? 'หยุดอ่าน' : 'อ่านออกเสียง'}
      </button>}
    </PanelHeader>
    {job ? <div className="result-content">
      <div className="braille-output" aria-hidden="true">{job.braille_sequence.map(({ dots }) => unicodeCell(dots)).join('')}</div>
      <div className="sr-only">ผลลัพธ์มี {job.braille_sequence.length.toLocaleString()} เซลล์ ใช้ตัวจำลองเพื่อตรวจจุดทีละเซลล์</div>
      {unsupported.length > 0 && <p className="notice">แสดงเป็นเซลล์ว่างสำหรับอักขระที่ยังไม่รองรับ {unsupported.slice(0, 12).join(' ')}{unsupported.length > 12 ? ' …' : ''}</p>}
      <h3>ข้อความสำหรับอ่านออกเสียง</h3><p className="result-text" lang={language === 'en-US' ? 'en' : 'th'}>{job.audio_summary}</p>
      <details><summary>ดูข้อความต้นฉบับ</summary><p className="result-text">{job.raw_text}</p></details>
    </div> : <div className="empty-state"><Volume2 size={22} aria-hidden="true" /><p>ผลลัพธ์จะแสดงที่นี่หลังแปลงข้อมูล</p></div>}
  </section>
}

export function ManualPanel({ mode, setMode, manual, setManual, onSubmit, paddle, setPaddle, onPaddle }) {
  return <section className="panel" aria-labelledby="manual-title">
    <PanelHeader icon={Terminal} title="ทดสอบด้วยตนเอง" subtitle="ส่งข้อความหรือบิตตรงไปยังตัวจำลองและ ESP32" id="manual-title" />
    <div className="segmented" role="group" aria-label="รูปแบบคำสั่งทดสอบ">
      <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}><Keyboard size={17} aria-hidden="true" /> ข้อความ</button>
      <button type="button" aria-pressed={mode === 'dots'} onClick={() => setMode('dots')}><Braces size={17} aria-hidden="true" /> รหัสจุด</button>
    </div>
    <form className="field mt-4" onSubmit={event => { event.preventDefault(); onSubmit() }}>
      <label htmlFor="manual">{mode === 'text' ? 'ข้อความทดสอบ' : 'บิตจากจุด 1 ถึง 6'}</label>
      <textarea id="manual" className="manual-input" key={mode} value={manual[mode]} maxLength={2000}
        placeholder={mode === 'text' ? 'Hello ABC 123' : '100000\n110000'} onChange={event => setManual(value => ({ ...value, [mode]: event.target.value }))} />
      {mode === 'dots' && <p className="field-note">ตัวอย่าง 100000 หรือ [1,0,0,0,0,0] คั่นเซลล์ด้วยบรรทัดใหม่</p>}
      <button type="submit" className="button primary self-start"><Play size={17} aria-hidden="true" /> เล่นชุดทดสอบ</button>
    </form>
    <div className="paddle-area">
      <h3>เลือกจุดทีละตำแหน่ง</h3>
      <div className="paddle-grid" role="group" aria-label="เลือกจุดที่จะยก">
        {paddle.map((bit, i) => <button key={i} className="button secondary icon-button" type="button" aria-label={`จุด ${i + 1}`} aria-pressed={Boolean(bit)} onClick={() => setPaddle(dots => dots.map((value, index) => index === i ? 1 - value : value))}>{i + 1}</button>)}
      </div>
      <button type="button" className="button secondary" onClick={onPaddle}>แสดงเซลล์นี้</button>
    </div>
  </section>
}

export function MonitorPanels({ raw, logs, onCopy, onSave, onClear, announce, setAnnounce }) {
  return <>
    <section className="panel" aria-labelledby="json-title">
      <PanelHeader icon={Braces} title="Raw JSON" subtitle="ข้อมูลสำหรับงานปัจจุบัน" id="json-title" />
      <pre className="code-box" tabIndex={0} aria-label="ข้อมูล JSON ดิบ">{raw || 'แปลงข้อความหรือทดสอบจุดเพื่อดู JSON'}</pre>
      <div className="flex flex-wrap gap-2 mt-4">
        <button className="button secondary" disabled={!raw} onClick={onCopy}><Copy size={16} aria-hidden="true" /> คัดลอก</button>
        <button className="button secondary" disabled={!raw} onClick={onSave}><ArrowDownToLine size={16} aria-hidden="true" /> ดาวน์โหลด JSON</button>
      </div>
    </section>
    <section className="panel" aria-labelledby="logs-title">
      <PanelHeader icon={Activity} title="System log" subtitle="เหตุการณ์ล่าสุดจากการแปลและการส่งข้อมูล" id="logs-title" />
      <div className="code-box log-box" tabIndex={0} aria-label="รายการเหตุการณ์" role="log" aria-live={announce ? 'polite' : 'off'} aria-relevant="additions">
        {logs.length ? logs.map(({ id, time, code, message }) => <div className="log-entry" key={id}><time>{time}</time> <b>[{code}]</b> <span>{message}</span></div>) : <p>ยังไม่มีเหตุการณ์</p>}
      </div>
      <div className="log-actions mt-4"><label className="sync-control"><input type="checkbox" checked={announce} onChange={event => setAnnounce(event.target.checked)} /> ประกาศ Log ใหม่</label>
        <button className="button secondary" onClick={onClear} disabled={!logs.length}>ล้าง Log</button></div>
    </section>
  </>
}

export function HelpButton({ onClick }) {
  return <button className="side-link help-link" onClick={onClick}><CircleHelp size={19} aria-hidden="true" /><span>คู่มือการใช้งาน</span></button>
}
