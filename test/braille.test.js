import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasThaiScript, normalizeMath, parseManualDots, readMath, translateBraille, unicodeCell, validDots } from '../shared/braille.js'

function cells(text) {
  return translateBraille(text).sequence.map(({ dots }) => unicodeCell(dots)).join('')
}

test('English letters, uppercase and numeric indicators use six-dot UEB cells', () => {
  assert.equal(cells('Aa 12'), '⠠⠁⠁⠀⠼⠁⠃')
  assert.equal(cells('1.2a'), '⠼⠁⠲⠃⠰⠁')
  assert.equal(cells('1 2'), '⠼⠁⠀⠼⠃')
  assert.equal(cells('z\r\n⠿'), '⠵⠀⠿')
})

test('Thai letters and digits do not have Braille mappings', () => {
  assert.equal(hasThaiScript('A๑'), true)
  assert.equal(hasThaiScript('แกะ'), true)
  assert.equal(hasThaiScript('AB 12'), false)
  assert.deepEqual(translateBraille('ก๑').unsupported, ['ก', '๑'])
  assert.equal(cells('ก๑'), '⠀⠀')
})

test('arithmetic uses two-cell UEB operators and normalizes printed forms', () => {
  assert.equal(normalizeMath('2×4÷2−1＝3'), '2*4/2-1=3')
  assert.equal(cells('2×3=6'), '⠼⠃⠐⠦⠼⠉⠐⠶⠼⠋')
  assert.equal(cells('1+2−3÷4'), '⠼⠁⠐⠖⠼⠃⠐⠤⠼⠉⠐⠌⠼⠙')
  assert.equal(readMath('12 + 3 = 15', 'th-TH'), '12 บวก 3 เท่ากับ 15')
  assert.equal(readMath('1÷2', 'en-US'), '1 divided by 2')
})

test('unsupported characters produce flagged blank cells, and manual bits are validated', () => {
  assert.deepEqual(translateBraille('√'), { unsupported: ['√'], sequence: [{ char: '√', dots: [0, 0, 0, 0, 0, 0] }] })
  assert.deepEqual(parseManualDots('100000 010000\n[0,0,1,0,0,0]').map(cell => cell.dots.join('')), ['100000', '010000', '001000'])
  assert.throws(() => parseManualDots('102000'))
  assert.equal(validDots(new Array(6)), false)
})
