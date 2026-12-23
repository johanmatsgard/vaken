// The pane's drawings as SVG text, each in both looks. Pure: no engine. Sizes are in points, one per CSS pixel.
import {
  CHEV, DARK, DASH, LIGHT, MARK, NATIVE_FILL_R, HEAD_CHEV_LONG, HEAD_CHEV_SHORT, NATIVE_FILL_ROW, NATIVE_PULSE_LOW, NATIVE_PULSE_S, PULSE_REST, STROKE, STROKE_MARK,
} from './tokens'
import type { Palette } from './tokens'

const STILL_CLASS = 'still'  // The still twin of the pulsing dot
const PULSE_CLASS = 'pulse'  // The pulsing dot
const REDUCED = '@media (prefers-reduced-motion: reduce)'  // The system's ask for no motion
const LIGHT_ASK = '@media (prefers-color-scheme: light)'  // The light look the app shows
const DARK_CLASS = 'd'  // The dark twin of a drawing
const LIGHT_CLASS = 'l'  // The light twin of a drawing
export type Role = keyof Palette  // A colour by what it is for, so a drawing can paint it in both looks
const PULSE_TIMES = '0;0.05;0.15;0.25;0.65;1'  // The app's own beat: faint, a quick rise, full for a moment, a slow fall, then faint to the end
const HOLD = '0 0 1 1'  // No change between two key times
const EASE = '0.165 0.84 0.44 1'  // The app's easing of the rise and of the fall
const SPLINE = [HOLD, EASE, HOLD, EASE, HOLD].join(';')  // One easing for each stretch of the beat

export const svg = (w: number, h: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`

export const emptySvg = (w: number, h: number): string => svg(w, h, '')

// A drawing in both looks: the dark twin shows unless the app shows its light look; one without the ask shows dark
export const twin = (w: number, h: number, body: (p: Palette) => string): string =>
  svg(w, h, `<style>.${LIGHT_CLASS}{display:none}${LIGHT_ASK}{.${DARK_CLASS}{display:none}.${LIGHT_CLASS}{display:inline}}</style><g class="${DARK_CLASS}">${body(DARK)}</g><g class="${LIGHT_CLASS}">${body(LIGHT)}</g>`)

// Half of a rounded rectangle, r wide: the left or the right end; `under` paints the corners behind it
export const capSvg = (side: 'left' | 'right', h: number, r: number, colour: Role, under?: Role): string =>
  twin(r, h, p => `${under === undefined ? '' : `<rect width="${r}" height="${h}" fill="${p[under]}"/>`}<rect x="${side === 'left' ? 0 : -r}" width="${2 * r}" height="${h}" rx="${r}" fill="${p[colour]}"/>`)

// A corner mask: the ground colour outside the curve, clear inside, so the box behind shows through round
export const maskSvg = (side: 'left' | 'right', tall: number, r: number, outside: Role): string => {
  const inside = side === 'left'
    ? `M${r} 0 A${r} ${r} 0 0 0 0 ${r} V${tall - r} A${r} ${r} 0 0 0 ${r} ${tall} Z`
    : `M0 0 A${r} ${r} 0 0 1 ${r} ${r} V${tall - r} A${r} ${r} 0 0 1 0 ${tall} Z`
  return twin(r, tall, p => `<path fill-rule="evenodd" fill="${p[outside]}" d="M0 0 H${r} V${tall} H0 Z ${inside}"/>`)
}

// A piece of a filled row's rounded outline, placed dx in from the row's side and dy down from its top
export const rowPieceSvg = (side: 'left' | 'right', w: number, h: number, dx: number, dy: number): string => twin(w, h, p => {
  const body = `<rect width="${w}" height="${h}" fill="${p.ground}"/><rect x="${-dx}" y="${-dy}" width="${dx + w + 2 * NATIVE_FILL_R}" height="${NATIVE_FILL_ROW}" rx="${NATIVE_FILL_R}" fill="${p.fill}"/>`
  return side === 'left' ? body : `<g transform="translate(${w} 0) scale(-1 1)">${body}</g>`
})

export const chevronSvg = (open: boolean): string =>
  twin(CHEV, CHEV, p => `<path d="${open ? 'M2 3.5 L5 6.5 L8 3.5' : 'M3.5 2 L6.5 5 L3.5 8'}" fill="none" stroke="${p.chevron}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`)

// A group heading's chevron, after its words: a tall › closed, a wide ⌄ open (its box turns with it). `lit` is its look under
// the pointer: the main text colour, as the app's sidebar
export const headChevronSvg = (open: boolean, lit = false): string =>
  open
    ? twin(HEAD_CHEV_LONG, HEAD_CHEV_SHORT, p => `<path d="M1 1 L5 5 L9 1" fill="none" stroke="${lit ? p.text : p.chevron}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`)
    : twin(HEAD_CHEV_SHORT, HEAD_CHEV_LONG, p => `<path d="M1 1 L5 5 L1 9" fill="none" stroke="${lit ? p.text : p.chevron}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`)

const centre = MARK / 2

const doneSvg = (p: Palette): string => (`<circle cx="${centre}" cy="${centre}" r="${centre}" fill="${p.label}"/><path d="M4 7.2 L6.2 9.4 L10 5" fill="none" stroke="${p.ground}" stroke-width="${STROKE_MARK}" stroke-linecap="round" stroke-linejoin="round"/>`)

const waitingSvg = (p: Palette): string => (`<circle cx="${centre}" cy="${centre}" r="${centre - STROKE / 2}" fill="none" stroke="${p.chevron}" stroke-width="${STROKE}"/>`)

const failedSvg = (p: Palette): string => (`<circle cx="${centre}" cy="${centre}" r="${centre}" fill="${p.danger}"/><path d="M5 5 L9 9 M9 5 L5 9" fill="none" stroke="${p.ground}" stroke-width="${STROKE_MARK}" stroke-linecap="round"/>`)

// A session that waits on the person: the working dot's size, still, in the warning colour
const needsSvg = (p: Palette): string => (`<circle cx="${centre}" cy="${centre}" r="${centre - STROKE}" fill="${p.warn}"/>`)

// A working session: a dot that pulses. Under the system's ask for no motion the pulse is hidden and a still dot shows;
// with `motion` false there is no animation in the drawing at all.
export function dotSvg(motion: boolean): string {
  const dot = (p: Palette, extra: string): string => `<circle cx="${centre}" cy="${centre}" r="${centre - STROKE}" fill="${p.label}"${extra === '' ? '/>' : `>${extra}</circle>`}`
  if (!motion) return twin(MARK, MARK, p => dot(p, ''))
  const animate = `<animate attributeName="opacity" values="${[NATIVE_PULSE_LOW, NATIVE_PULSE_LOW, PULSE_REST, PULSE_REST, NATIVE_PULSE_LOW, NATIVE_PULSE_LOW].join(';')}" dur="${NATIVE_PULSE_S}s" repeatCount="indefinite" calcMode="spline" keyTimes="${PULSE_TIMES}" keySplines="${SPLINE}"/>`
  const style = `<style>.${STILL_CLASS}{display:none}${REDUCED}{.${PULSE_CLASS}{display:none}.${STILL_CLASS}{display:inline}}</style>`
  return twin(MARK, MARK, p => `${style}<g class="${PULSE_CLASS}">${dot(p, animate)}</g><g class="${STILL_CLASS}">${dot(p, '')}</g>`)
}

export type MarkKind = 'new' | 'working' | 'waiting' | 'done' | 'failed' | 'needs'
export const markSvg = (kind: MarkKind, motion: boolean): string =>
  kind === 'working' ? dotSvg(motion) : twin(MARK, MARK, kind === 'done' ? doneSvg : kind === 'failed' ? failedSvg : kind === 'needs' ? needsSvg : waitingSvg)
