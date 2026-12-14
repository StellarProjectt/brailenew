import { useEffect, useRef, useState } from 'react'

export function detectVoiceAction(text) {
  const command = text.trim()
  if (/สรุป|\bsummari[sz]e\b|\bsummary\b/i.test(command)) return { action: 'summarize', term: '' }
  if (/อ่าน(?:สมการ|โจทย์)|\bread\b.*\b(?:equation|formula|math)/i.test(command)) return { action: 'math', term: '' }
  const explanation = /^(?:ช่วย\s*|please\s+)?(?:อธิบาย(?:คำศัพท์|คำว่า)?|explain(?:\s+(?:the\s+)?(?:term|word))?)\s*(.*)$/i.exec(command)
  if (explanation) return { action: 'explain', term: explanation[1].slice(0, 200) }
  return null
}

export function useSpeech(onError) {
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const recognition = useRef(null)
  const speechSession = useRef(0)
  const utterance = useRef(null)
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition

  useEffect(() => () => {
    recognition.current?.abort()
    speechSession.current++
    window.speechSynthesis?.cancel()
  }, [])

  function listen(language, onResult) {
    if (recognition.current) {
      recognition.current.stop()
      return
    }
    if (!Recognition) {
      onError('เบราว์เซอร์นี้ไม่รองรับคำสั่งเสียง ใช้เมนูเลือกการทำงานได้')
      return
    }
    const instance = new Recognition()
    recognition.current = instance
    instance.lang = language
    instance.interimResults = false
    instance.continuous = false
    instance.onresult = event => onResult(event.results[0][0].transcript)
    instance.onerror = event => {
      if (event.error !== 'aborted') onError(['not-allowed', 'service-not-allowed'].includes(event.error)
        ? 'เปิดสิทธิ์ไมโครโฟนและใช้ HTTPS หรือ localhost เพื่อสั่งงานด้วยเสียง'
        : 'รับเสียงไม่สำเร็จ ลองพูดอีกครั้งหรือใช้เมนูเลือกการทำงาน')
    }
    instance.onend = () => {
      recognition.current = null
      setListening(false)
    }
    try {
      instance.start()
      setListening(true)
    } catch {
      recognition.current = null
      onError('เปิดไมโครโฟนไม่สำเร็จ ใช้เมนูเลือกการทำงานได้')
    }
  }

  function stop() {
    speechSession.current++
    window.speechSynthesis?.cancel()
    utterance.current = null
    setSpeaking(false)
  }

  function speak(text, language) {
    if (speaking) return stop()
    const synth = window.speechSynthesis
    if (!synth || !window.SpeechSynthesisUtterance) return onError('เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง')
    const segments = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(language, { granularity: 'word' }).segment(text), part => part.segment)
      : text.match(/\S+\s*|\s+/gu) ?? []
    const chunks = []
    let chunk = ''
    for (const segment of segments) {
      if (chunk.length + segment.length > 180 && chunk.trim()) {
        chunks.push(chunk)
        chunk = ''
      }
      chunk += segment
    }
    if (chunk.trim()) chunks.push(chunk)
    const session = ++speechSession.current
    const voices = synth.getVoices()
    setSpeaking(true)
    function play(index) {
      if (session !== speechSession.current) return
      if (index >= chunks.length) return stop()
      const current = new SpeechSynthesisUtterance(chunks[index])
      const voice = voices.find(item => item.lang === language) ?? voices.find(item => item.lang.startsWith(language.slice(0, 2)))
      if (voice) current.voice = voice
      current.lang = language
      current.rate = 0.95
      current.onend = () => play(index + 1)
      current.onerror = () => {
        if (session !== speechSession.current) return
        stop()
        onError('อ่านออกเสียงไม่สำเร็จ ตรวจสอบเสียงภาษาไทยหรืออังกฤษในการตั้งค่าอุปกรณ์')
      }
      utterance.current = current
      synth.speak(current)
    }
    play(0)
  }

  return { Recognition, listening, listen, speaking, speak, stop }
}
