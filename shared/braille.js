// English letters, indicators, and the basic arithmetic symbols follow UEB.
const english = Object.fromEntries(Array.from('abcdefghijklmnopqrstuvwxyz', (char, index) => [
  char, ['1', '12', '14', '145', '15', '124', '1245', '125', '24', '245', '13', '123', '134',
    '1345', '135', '1234', '12345', '1235', '234', '2345', '136', '1236', '2456', '1346', '13456', '1356'][index],
]))

const digits = ['245', '1', '12', '14', '145', '15', '124', '1245', '125', '24']
const symbols = {
  '+': '5-235', '-': '5-36', '*': '5-236', '/': '5-34', '=': '5-2356',
  ',': '2', '.': '256', ':': '25', ';': '23', '!': '235', '?': '236',
  '(': '5-126', ')': '5-345', '[': '46-126', ']': '46-345',
  "'": '3', '’': '3', '“': '236', '”': '356', '"': '6-2356',
  '%': '46-356', '#': '456-1456', '…': '256-256-256', '–': '6-36', '—': '5-6-36',
}

export const EMPTY_DOTS = Object.freeze([0, 0, 0, 0, 0, 0])
export const MIN_SPEED = 200
export const MAX_SPEED = 3000
export const DEFAULT_SPEED = 1000
export const MAX_TEXT = 24000
export const MAX_UPLOAD = 12 * 1024 * 1024
export const MAX_PDF_PAGES = 80
export const MAX_PDF_SCAN_PAGES = 20

export function validDots(dots) {
  return Array.isArray(dots) && dots.length === 6 && [...dots].every(bit => bit === 0 || bit === 1)
}

export function unicodeCell(dots) {
  return String.fromCodePoint(0x2800 + dots.reduce((sum, bit, index) => sum + (bit << index), 0))
}

function dotBits(numbers) {
  return Array.from({ length: 6 }, (_, index) => Number(numbers.includes(String(index + 1))))
}

export function normalizeMath(text) {
  return text.replace(/[×·⋅÷−＋－＊／＝]/gu, char => ({
    '×': '*', '·': '*', '⋅': '*', '÷': '/', '−': '-', '＋': '+', '－': '-', '＊': '*', '／': '/', '＝': '=',
  })[char])
}

export function readMath(text, language) {
  const names = language === 'en-US'
    ? { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by', '=': 'equals' }
    : { '+': 'บวก', '-': 'ลบ', '*': 'คูณ', '/': 'หาร', '=': 'เท่ากับ' }
  return normalizeMath(text).replace(/[+*/=-]/g, char => ` ${names[char]} `).replace(/\s+/g, ' ').trim()
}

export function hasThaiScript(text) {
  return /\p{Script=Thai}/u.test(text)
}

export function translateBraille(text) {
  const sequence = []
  const unsupported = new Set()
  const chars = Array.from(normalizeMath(text.normalize('NFC')))
  let numericMode = false
  const emit = (char, code) => {
    for (const cell of code.split('-')) sequence.push({ char, dots: dotBits(cell) })
  }

  for (let index = 0; index < chars.length; index++) {
    const char = chars[index]
    const next = chars[index + 1] ?? ''
    if (/^[0-9]$/.test(char)) {
      if (!numericMode) emit('#', '3456')
      numericMode = true
      emit(char, digits[Number(char)])
      continue
    }

    if (numericMode && /^[.,]$/.test(char) && /^[0-9]$/.test(next)) {
      emit(char, symbols[char])
      continue
    }
    if (numericMode && /^[a-jA-J]$/.test(char)) emit('GRADE 1', '56')
    numericMode = false

    if (/^\s$/u.test(char)) {
      if (char === '\r' && next === '\n') index++
      emit(' ', '')
    } else if (/^[A-Z]$/.test(char)) {
      emit('CAP', '6')
      emit(char, english[char.toLowerCase()])
    } else if (english[char] || symbols[char]) {
      // A hyphen inside words is punctuation. In expressions it represents minus.
      const wordHyphen = char === '-' && /[A-Za-z]/.test(chars[index - 1] ?? '') && /[A-Za-z]/.test(next)
      emit(char, wordHyphen ? '36' : english[char] ?? symbols[char])
    } else if (char.codePointAt(0) >= 0x2800 && char.codePointAt(0) <= 0x283f) {
      const mask = char.codePointAt(0) - 0x2800
      sequence.push({ char, dots: Array.from({ length: 6 }, (_, bit) => (mask >> bit) & 1) })
    } else if (!/^[\u200b\u200c\u200d\ufeff]$/u.test(char)) {
      unsupported.add(char)
      sequence.push({ char, dots: [...EMPTY_DOTS] })
    }
  }
  return { sequence, unsupported: [...unsupported] }
}

export function parseManualDots(input) {
  const entries = input.trim().split(/[;\r\n]+/).filter(entry => entry.trim())
  const patterns = entries.flatMap(entry => {
    const compact = entry.trim().split(/\s+/)
    if (compact.every(pattern => /^[01]{6}$/.test(pattern))) return compact
    if (/^\s*\[?\s*[01](?:[\s,]+[01]){5}\s*\]?\s*$/.test(entry)) {
      if (entry.includes('[') !== entry.includes(']')) return [entry]
      return [entry.replace(/[^01]/g, '')]
    }
    return [entry]
  })
  if (!patterns.length || patterns.length > 200 || patterns.some(pattern => !/^[01]{6}$/.test(pattern))) {
    throw new Error('ใส่รหัสจุด 6 บิต เช่น 100000 หรือ [1,0,0,0,0,0] คั่นเซลล์ด้วยบรรทัดใหม่')
  }
  return patterns.map(char => ({ char, dots: Array.from(char, Number) }))
}
