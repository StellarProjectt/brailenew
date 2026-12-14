import { useCallback, useEffect, useRef, useState } from 'react'

export function useHardware(log) {
  const [status, setStatus] = useState({ connected: false, online: false, device: null })
  const socketRef = useRef(null)
  const pending = useRef(new Map())
  const counter = useRef(0)
  const [sessionId] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0].toString(36))

  const cancel = useCallback((message) => {
    for (const task of pending.current.values()) {
      clearTimeout(task.timeout)
      task.reject(new Error(message))
    }
    pending.current.clear()
  }, [])

  useEffect(() => {
    let disposed = false
    let timer
    let socket
    let priorDevice = null
    function connect() {
      const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      socket = new WebSocket(`${scheme}//${window.location.host}/ws/ui`)
      socketRef.current = socket
      socket.addEventListener('open', () => {
        if (disposed) return
        log('WS_CONNECTED', 'เชื่อมต่อ WebSocket กับเซิร์ฟเวอร์แล้ว')
        setStatus({ connected: true, online: false, device: null })
      })
      socket.addEventListener('message', ({ data }) => {
        if (disposed) return
        const message = JSON.parse(data)
        if (message.type === 'status') {
          if (message.online && !priorDevice) log('ESP32_ONLINE', message.device === 'MOCK' ? 'บอร์ดจำลองเชื่อมต่อแล้ว' : 'ESP32 เชื่อมต่อแล้ว')
          if (!message.online && priorDevice) log('ESP32_OFFLINE', 'บอร์ดตัดการเชื่อมต่อ')
          priorDevice = message.device
          setStatus({ connected: true, online: message.online, device: message.device })
          return
        }
        const task = pending.current.get(message.id)
        if (!task) return
        if (message.type === 'sent') {
          log('WS_SENT', `${task.label} · ${task.bits}`)
          return
        }
        clearTimeout(task.timeout)
        pending.current.delete(message.id)
        if (message.type === 'ack') {
          log('ESP32_ACK', `${task.label} · ${task.bits}`)
          task.resolve()
        } else if (message.type === 'error') task.reject(new Error(message.message))
      })
      socket.addEventListener('close', () => {
        if (disposed) return
        const wasConnected = priorDevice
        priorDevice = null
        if (wasConnected) log('WS_DISCONNECTED', 'การเชื่อมต่อกับเซิร์ฟเวอร์ขาดหาย')
        setStatus({ connected: false, online: false, device: null })
        cancel('การเชื่อมต่อ WebSocket ขาดหาย')
        timer = setTimeout(connect, 1500)
      })
    }
    connect()
    return () => {
      disposed = true
      clearTimeout(timer)
      socket?.close()
      cancel('ปิดการเชื่อมต่อ')
    }
  }, [cancel, log])

  const send = useCallback((dots, label) => new Promise((resolve, reject) => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return reject(new Error('WebSocket ยังไม่เชื่อมต่อ'))
    const id = `${sessionId}-${++counter.current}`
    const timeout = setTimeout(() => {
      pending.current.delete(id)
      reject(new Error('หมดเวลารอการตอบกลับจากเซิร์ฟเวอร์'))
    }, 2500)
    pending.current.set(id, { resolve, reject, timeout, label, bits: dots.join('') })
    socket.send(JSON.stringify({ type: 'cell', id, dots }))
  }), [sessionId])

  const clear = useCallback(() => {
    cancel('ล้างจุดแล้ว')
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify({ type: 'clear' }))
  }, [cancel])

  return { ...status, send, clear }
}
