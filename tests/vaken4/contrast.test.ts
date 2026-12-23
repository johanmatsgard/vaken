// The contrast of every colour the pane draws, dark and light: words 4.5 to 1, marks 3 to 1, on each ground they are drawn on.
import { expect } from 'claude-code/testing'
import { test } from './slow'
import { DARK, LIGHT } from '../hooks/tokens'
import type { Palette } from '../hooks/tokens'

const TEXT = 4.5  // The least contrast for words
const MARK = 3  // The least contrast for a mark or a bar
const lin = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const lum = (h: string): number => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => sum + w * lin(parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16)), 0)
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Each colour with the grounds it is drawn on, and the least it needs there
const PAIRS: [keyof Palette, (keyof Palette)[], number][] = [
  ['text', ['ground', 'hover', 'fill', 'fillHover', 'button', 'buttonHover', 'buttonPressed'], TEXT],
  ['label', ['ground', 'hover', 'fill', 'fillHover'], TEXT],
  ['warnText', ['ground'], TEXT],
  ['dangerText', ['ground', 'fill', 'fillHover'], TEXT],
  ['chevron', ['ground', 'fill'], MARK],
  ['bar', ['ground'], MARK],
  ['warn', ['ground'], MARK],
  ['danger', ['ground', 'fill'], MARK],
]

for (const [look, p] of [['dark', DARK], ['light', LIGHT]] as const) {
  test(`contrast: every word and mark of the ${look} look reads on its ground`, () => {
    const low = PAIRS.flatMap(([ink, grounds, least]) => grounds.map(g => ({ pair: `${ink} on ${g}`, r: ratio(p[ink], p[g]), least })))
      .filter(x => x.r < x.least).map(x => `${x.pair}: ${x.r.toFixed(2)}, needs ${x.least}`)
    expect(low).toEqual([])
  })
}
