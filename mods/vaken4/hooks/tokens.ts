// Every size, colour and timing the vaken pane draws with. The NATIVE_* lines are the app's own pane measurements, in points; where the legacy
// cockpit plugin is present a test holds each one equal to its token there, so the two cannot drift. The pane's own numbers follow them.
export const NATIVE_HOST_PAD = 16  // The host pads a plugin pane this much on the left (24 px); on the right about 26.7 pt with scrollbar room
export const NATIVE_INSET = 16 / 3  // A native filled row's edge in from the pane edge (8 px): a plugin cannot reach it, rows sit on the host padding
// A spot measured from a native pane's edge, as space inside the padded plugin pane (never below 0)
export const fromNativeEdge = (pt: number): number => Math.max(0, pt - NATIVE_HOST_PAD)
export const NATIVE_HOST_PAD_R = 80 / 3  // The host's padding on a plugin pane's right, scrollbar room included (40 px)
export const NATIVE_FLAT_ROW = 28  // A flat row, as in the Files pane (42 px)
export const GROUP_ROW = 47  // A settings group row (Context, Connectors): 72 px pitch at 1.5x, less its divider
export const HEAD_LIT = 32  // A group heading's lit box under the pointer, as the app's sidebar group headings (48 px at 1.5x)
export const DIVIDER = 1  // The thin line between two settings group rows (2 px at 1.5x)
export const HEAD_CHEV_GAP = 10  // From a settings group row's words to its chevron (15 px)
export const HEAD_CHEV_LONG = 10  // A settings group row's chevron box, its long side (the ink is 8 pt, 12 px)
export const HEAD_CHEV_SHORT = 6  // A settings group row's chevron box, its short side (the ink is about 5 pt, 8 px)
export const NATIVE_FILL_ROW = 44  // A filled row, as in Background tasks (66 px)
export const NATIVE_FILL_GAP = 8  // Between two filled rows (12 px)
export const NATIVE_FILL_R = 10  // A filled row's corner (15 px)
export const NATIVE_GUTTER = 50 / 3  // Flat text in from the native pane edge (25 px)
export const NATIVE_CHEV_X = 68 / 3  // A filled row's chevron in from the native pane edge (34 px)
export const NATIVE_TEXT_X = 112 / 3  // A filled row's text in from the native pane edge (56 px)
export const NATIVE_RIGHT_PAD = 12  // A filled row's right content (stop button, value) in from the fill's edge (18 px)
export const NATIVE_ROW_R = 20 / 3  // A lit flat row's corner (10 px, Files row)
export const NATIVE_FILL_HOVER_X = 6  // The lit box in from a filled row's side (9 px): a filled row lights only an inner box
export const NATIVE_FILL_HOVER_Y = 4  // The lit box in from a filled row's top and foot (6 px; 36 pt tall in a 44 pt row)
export const NATIVE_FILL_HOVER_R = 6  // The lit box's corner (about 9 px; 6 puts the right content exactly NATIVE_RIGHT_PAD in)
export const NATIVE_PANE_BG = '#191919'  // The pane's own background (25 25 25)
export const NATIVE_FILL = '#202020'  // A filled row (32 32 32)
export const NATIVE_HOVER = '#2a2a2a'  // A flat row, a menu row or a pane tab under the pointer, on the pane background (42 42 42)
export const NATIVE_FILL_HOVER = '#313131'  // The lit inner box of a filled row under the pointer (49 49 49)
export const NATIVE_BUTTON = '#414141'  // A small button on a filled row, such as Stop (65 65 65)
export const NATIVE_BUTTON_HOVER = '#505050'  // That button under the pointer (80 80 80)
export const NATIVE_HAIRLINE = '#303030'  // The pane's own vertical hairline (48 48 48)
export const DIVIDER_DARK = '#252525'  // The line between settings group rows, dark mode (37 37 37)
export const DIVIDER_LIGHT = '#f2f2f2'  // That line in light mode: black at 5%, the mirror of white at 5% in dark (not yet measured in light)
export const NATIVE_PANE_BG_LIGHT = '#ffffff'  // The pane's own background in light mode
export const NATIVE_BAR = '#257de0'  // A usage bar's fill, both looks: Settings, Usage (37 125 224)
export const NATIVE_BAR_TRACK = 'rgba(37, 125, 224, 0.12)'  // A usage bar's empty part: the same blue at 12%, lands on #e4effb light and #1f2a36 dark
export const NATIVE_FILL_LIGHT = '#f7f7f7'  // A filled row in light mode (black at 3% on white), as Background tasks on Windows
export const NATIVE_HOVER_LIGHT = '#f2f2f2'  // A flat row under the pointer in light mode (black at 5%)
export const NATIVE_FILL_HOVER_LIGHT = '#eaeaea'  // The lit inner box of a filled row in light mode (black at 5% on the filled row), as Background tasks on Windows
export const NATIVE_BUTTON_LIGHT = '#eaeaea'  // A small button on a filled row in light mode (black at 5% on the filled row)
export const NATIVE_BUTTON_HOVER_LIGHT = '#e5e5e5'  // That button under the pointer in light mode (black at 7.5%)
export const NATIVE_HAIRLINE_LIGHT = '#e6e6e6'  // The pane's hairline in light mode (black at 10%)
export const NATIVE_TEXT = '#efefef'  // Names and main text, dark mode
export const NATIVE_LABEL = '#9c9c9c'  // Group labels and quiet values, dark mode (on the pane ground)
export const NATIVE_CHEVRON = '#797979'  // Chevrons and empty marks, dark mode (muted text)
export const NATIVE_TEXT_LIGHT = '#181818'  // Names and main text, light mode (black at 90%)
export const NATIVE_LABEL_LIGHT = '#666666'  // Group labels and quiet values, light mode (black at 60%)
export const NATIVE_CHEVRON_LIGHT = '#666666'  // Chevrons and empty marks, light mode (the app's muted text on the ground)
export const NATIVE_WARNING = '#fbb315'  // Warning fill: a bar near full in dark mode; in light mode only a wash (too faint as a mark)
export const NATIVE_WARNING_MARK_LIGHT = '#b77700'  // A bar near full in light mode: the app's own darker yellow, so a small mark reads 3 to 1 on white
export const NATIVE_WARNING_TEXT = '#e49c06'  // Warning words, dark mode
export const NATIVE_WARNING_TEXT_LIGHT = '#895902'  // Warning words, light mode
export const NATIVE_DANGER = '#dc3c3d'  // Danger fill, dark mode: a bar at its limit, an error mark
export const NATIVE_DANGER_LIGHT = '#c83839'  // Danger fill, light mode
export const NATIVE_DANGER_TEXT = '#f49090'  // Error words, dark mode
export const NATIVE_DANGER_TEXT_LIGHT = '#a42528'  // Error words, light mode
export const NATIVE_PULSE_S = 1.8  // Seconds of one beat of the working dot: the app's own dot pulse (cds-dot-pulse)
export const NATIVE_BUTTON_PRESSED = '#5d5d5d'  // A button held down, dark: its hover with one more 7.5% white layer (the app's press layers)
export const NATIVE_BUTTON_PRESSED_LIGHT = '#d9d9d9'  // A button held down, light: its hover with one more 5% black layer

// The pane's own numbers (points unless said), measured against the app's Usage settings and sidebar
export const BAR_H = 4  // A usage bar's thickness
export const BAR_GAP = 10  // From a row's text foot to its bar
export const BAR_AFTER = 8  // Under a bar, before the next row
export const SECTION_GAP = 16  // Above a group label
export const MARK = 14  // A step mark or a state mark
export const MARK_GAP = 8  // Between a mark and its words
export const CHEV = 10  // A chevron's box
export const TEXT_ROW = 20  // One line of body text (the app's body line pitch)
export const FOOT_ROW = 50 / 3  // One line of footnote text when it wraps (the app's footnote line pitch, 25 px on Windows): the pixel audit reads a wrapped footnote by it
export const TEXT_GREY_TOL = 24  // How far, of 255, a line's grey may sit from its ink in the pixel audit (the app's own heading measures 3 off; a heading in the main text colour is 80 off)
export const STROKE = 1.3  // A chevron's or a mark's line width
export const STROKE_MARK = 1.5  // A ring's or a tick's line width
export const DASH = 2  // A working step's dash and gap
export const COL_PT_MID = 8.35  // One text column, between Windows (7.9) and a Mac (8.8): the pane cannot ask the system, so a gap sized in columns lands within 0.45 pt on both
export const NATIVE_PULSE_LOW = 0.3  // The pulsing dot's faintest opacity, the app's own
export const PULSE_REST = 1  // The pulsing dot's full opacity
export const ONE = 1  // An empty drawing's thin side
export const CORNER_ALT = 'corner'  // The words a corner piece is described by: the app drops a drawing with no words, so it needs one
export const ROW_SPARE = 2  // How many more letters than text columns a flat row holds: 30 in the narrowest pane on a Mac, which has 28 columns
export const ZERO = 0  // Nothing: a minimum width, an offset
export const HOVER_CLEAR = '#00000000'  // See-through: a pressable row's plain button draws no light of its own, so the row's own hover shows
export const PANE_MIN_PT = 287  // The narrowest the app lets a side pane be, measured by dragging its divider to the stop
export const BLANK_MAX_PT = 4.5  // Wider than one no-break blank in the app's button type (3.9 pt in pane text), so a run sized by it never outgrows its room
export const COL_PT_WIN = 7.9  // One text column on Windows, the narrower of the two systems: a width counted with it is never too wide
// An unseen press as wide as its row allows, `inPt` points in from the pane's content on both sides together: it grows with the pane's
// own columns and is never under the narrowest pane's; longer than its row, the app would end it with a drawn ellipsis
export const coverBlanks = (columns: number, inPt = 0): string => {
  const room = Math.max(PANE_MIN_PT - NATIVE_HOST_PAD - NATIVE_HOST_PAD_R, Number.isFinite(columns) ? columns * COL_PT_WIN : 0)
  return ' '.repeat(Math.floor((room - inPt) / BLANK_MAX_PT))
}

// The colours of one look: the pane's own greys for dark and light, with the app's state colours
export type Palette = {
  ground: string  // The pane's background
  fill: string  // A filled row
  hover: string  // A flat row under the pointer
  fillHover: string  // A filled row's lit inner box
  button: string  // A button at rest
  buttonHover: string  // A button under the pointer
  buttonPressed: string  // A button held down
  track: string  // A grey hairline
  bar: string  // A usage bar's fill
  barTrack: string  // A usage bar's empty part
  text: string  // Names and main text
  label: string  // Group labels and quiet values
  chevron: string  // Chevrons and empty marks
  warn: string  // A warning mark or bar
  warnText: string  // Words in the warning colour
  danger: string  // A failed mark
  dangerText: string  // Words in the danger colour
}
export const DARK: Palette = {  // The dark look
  ground: NATIVE_PANE_BG, fill: NATIVE_FILL, hover: NATIVE_HOVER, fillHover: NATIVE_FILL_HOVER, button: NATIVE_BUTTON,
  buttonHover: NATIVE_BUTTON_HOVER, buttonPressed: NATIVE_BUTTON_PRESSED, track: NATIVE_HAIRLINE, bar: NATIVE_BAR, barTrack: NATIVE_BAR_TRACK, text: NATIVE_TEXT,
  label: NATIVE_LABEL, chevron: NATIVE_CHEVRON, warn: NATIVE_WARNING, warnText: NATIVE_WARNING_TEXT, danger: NATIVE_DANGER,
  dangerText: NATIVE_DANGER_TEXT,
}
export const LIGHT: Palette = {  // The light look
  ground: NATIVE_PANE_BG_LIGHT, fill: NATIVE_FILL_LIGHT, hover: NATIVE_HOVER_LIGHT, fillHover: NATIVE_FILL_HOVER_LIGHT,
  button: NATIVE_BUTTON_LIGHT, buttonHover: NATIVE_BUTTON_HOVER_LIGHT, buttonPressed: NATIVE_BUTTON_PRESSED_LIGHT,
  track: NATIVE_HAIRLINE_LIGHT, bar: NATIVE_BAR, barTrack: NATIVE_BAR_TRACK, text: NATIVE_TEXT_LIGHT, label: NATIVE_LABEL_LIGHT, chevron: NATIVE_CHEVRON_LIGHT,
  warn: NATIVE_WARNING_MARK_LIGHT, warnText: NATIVE_WARNING_TEXT_LIGHT, danger: NATIVE_DANGER_LIGHT, dangerText: NATIVE_DANGER_TEXT_LIGHT,
}

// The look that follows the app's theme, light or dark, with no call to read the theme. Words take the app's own colour names,
// which the app paints in the theme it shows. A grey for a box is one see-through grey: over the dark ground it lands on the
// dark grey and over the light ground on the light grey, since both are a straight blend. Drawings carry both looks (draw.ts).
const RGB_MAX = 255  // The top of one colour channel
const ALPHA_PLACES = 1000  // A see-through grey's opacity is kept to three decimals
const channel = (hex: string): number => parseInt(hex.slice(1, 3), 16)  // A grey's level (its red, as all three are equal)
// The one grey that lands on `dark` over `darkUnder` and on `light` over `lightUnder`: a(c - under) = target - under in both
export const veil = (dark: string, light: string, darkUnder = DARK.ground, lightUnder = LIGHT.ground): string => {
  const d = channel(dark) - channel(darkUnder)
  const l = channel(light) - channel(lightUnder)
  const a = (d - l) / (channel(lightUnder) - channel(darkUnder))
  const c = Math.round(Math.max(0, Math.min(RGB_MAX, channel(darkUnder) + d / a)))
  return `rgba(${c}, ${c}, ${c}, ${Math.round(a * ALPHA_PLACES) / ALPHA_PLACES})`
}
export type Ink = {  // The colours of the look that follows the app, by what each is for
  ground: string  // The pane's background
  fill: string  // A filled row, over the ground
  hover: string  // A flat row under the pointer, over the ground
  fillHover: string  // A filled row's lit inner box, over the filled row
  track: string  // A grey hairline, over the ground
  divider: string  // The line between group headings, over the ground
  bar: string  // A usage bar's fill
  barTrack: string  // A usage bar's empty part, over the ground
  text: string  // Names and main text
  label: string  // Group labels and quiet values
  warnText: string  // Words and a bar in the warning colour
  dangerText: string  // Words in the danger colour
}
export const INK: Ink = {  // The look that follows the app: its colour names and see-through greys
  ground: 'inverseText',  // The app's colour on its primary fill, which is its pane ground in both looks (#191919, #ffffff)
  fill: veil(DARK.fill, LIGHT.fill),  // See-through grey: #202020 dark, #f7f7f7 light
  hover: veil(DARK.hover, LIGHT.hover),  // See-through grey: #2a2a2a dark, #f2f2f2 light
  fillHover: veil(DARK.fillHover, LIGHT.fillHover, DARK.fill, LIGHT.fill),  // Over a filled row: #313131 dark, #eaeaea light
  track: veil(DARK.track, LIGHT.track),  // See-through grey: #303030 dark, #e6e6e6 light
  divider: veil(DIVIDER_DARK, DIVIDER_LIGHT),  // See-through grey: #252525 dark, #f2f2f2 light
  bar: NATIVE_BAR,  // The app's usage blue, the same in both looks
  barTrack: NATIVE_BAR_TRACK,  // The blue at 12%, see-through so it lands right in both looks
  text: 'text',  // The app's main text colour (#efefef dark, #1a1a1a light)
  label: 'inactive',  // The app's secondary text colour (#9c9c9c dark, #666666 light)
  warnText: 'warning',  // The app's warning text colour (#e49c06 dark, #895902 light)
  dangerText: 'error',  // The app's danger text colour (#f49090 dark, #a42528 light)
}
