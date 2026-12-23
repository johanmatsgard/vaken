// The pane as a tree: pure views of the sheet. They take the element table and touch nothing else. Colours follow the app's
// look: boxes and words in the app's own colour names and see-through greys (INK), drawings in both looks (draw.ts).
import type { BoxProps, ButtonProps, ElementConstructor, RenderChildren, RenderElement, SvgProps, TextProps } from 'claude-code'

import { capSvg, chevronSvg, emptySvg, headChevronSvg, markSvg, maskSvg, rowPieceSvg } from './draw'
import type { Role } from './draw'
import type { Fold, Line, Press, SessionLine, Sheet } from './sheet'
import { MARK_WORD } from './sheet'
import {
  BAR_AFTER, BAR_GAP, BAR_H, CHEV, COL_PT_MID, CORNER_ALT, MARK, MARK_GAP, NATIVE_CHEV_X,
  NATIVE_FILL_GAP, NATIVE_FILL_HOVER_R, NATIVE_FILL_HOVER_X, NATIVE_FILL_HOVER_Y, NATIVE_FILL_R, NATIVE_FILL_ROW, NATIVE_FLAT_ROW, NATIVE_GUTTER,
  DIVIDER, GROUP_ROW, HEAD_CHEV_GAP, HEAD_CHEV_LONG, HEAD_CHEV_SHORT, HEAD_LIT, NATIVE_INSET, NATIVE_RIGHT_PAD, NATIVE_ROW_R, NATIVE_TEXT_X, HOVER_CLEAR, coverBlanks, INK, ROW_SPARE, SECTION_GAP, ONE, TEXT_ROW, ZERO, fromNativeEdge,
} from './tokens'
import { W } from './words'

// The elements a drawing takes, from the engine
export type El = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  Button: ElementConstructor<ButtonProps>
  Svg: ElementConstructor<SvgProps>
}

// What a press does; the entry file builds these from the engine's calls
export type Actions = {
  fill: (text: string) => void | Promise<void>
  toggle: (id: string) => void
  fold: (id: string, open: boolean) => void  // A group heading pressed: it was open, or closed
  more: () => void
}

type Kids = RenderChildren[]
const FLAT_IN = Math.max(fromNativeEdge(NATIVE_GUTTER), NATIVE_ROW_R)  // Where flat text sits in the padded pane, each side

// The longest words for a value that stand whole beside their label in a pane this many text columns wide (0: not known). Letters are
// narrower than a column: ROW_SPARE more of them fit than the pane has columns
export const wordsThatFit = (l: Line, columns: number): string =>
  columns <= ZERO ? l.value : [l.value, ...(l.short ?? [])].find((v, i, all) => i === all.length - 1 || l.label.length + v.length <= columns + ROW_SPARE) ?? l.value

export function drawSheet(el: El, sheet: Sheet, act: Actions, motion: boolean, columns = ZERO): RenderElement {
  const { Box, Text, Svg, Button } = el
  const p = INK
  // A gap of `pt` points across: a Box sized in text columns (fractions work); a thin drawing that narrow was not placed live
  const spaceX = (key: string, pt: number) => (pt <= ZERO ? null : <Box key={key} flexShrink={ZERO} width={pt / COL_PT_MID} />)
  // A gap of `pt` points down: a Box sized in rows (fractions work), since a drawing a fraction of a cell wide may not be placed at all
  const spaceY = (key: string, pt: number) => (pt <= ZERO ? null : <Box key={key} flexShrink={ZERO} height={pt / TEXT_ROW} />)
  // A row exactly `tall` points high: an empty box of that height (in rows) sets it, the content is centred on it
  const strut = (tall: number) => <Box width={ZERO} flexShrink={ZERO} height={tall / TEXT_ROW} />

  // A rounded shape in the flow: a left cap, a middle that stretches and holds the content, a right cap; `role` is its colour
  const rounded = (key: string, tall: number, r: number, role: Role & keyof typeof INK, middle: Kids, grow = true, under?: Role, caps: 'both' | 'right' = 'both') => {
    const inner = [
      caps === 'both' ? <Svg key={`${key}-l`} source={capSvg('left', tall, r, role)} alt={CORNER_ALT} width={r} height={tall} /> : null,
      <Box key={`${key}-mid`} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} flexDirection="row" alignItems="center" backgroundColor={p[role]}>{middle}</Box>,
      <Svg key={`${key}-r`} source={capSvg('right', tall, r, role, under)} alt={CORNER_ALT} width={r} height={tall} />,
    ]
    return grow
      ? <Box key={key} flexGrow={ONE} flexShrink={ONE} flexDirection="row">{inner}</Box>
      : <Box key={key} flexShrink={ZERO} flexDirection="row">{inner}</Box>
  }

  // A row that lights under the pointer: one keyed box carries the hover fill, two corner masks round it. Only a row that opens,
  // closes or acts lights: a plain fact passes no colour and stays still under the pointer. The middle has no key, so what it shows on
  // hover follows the whole row; `over` is laid on top, inside the row
  const surface = (key: string, tall: number, r: number, hoverColour: string | undefined, middle: Kids, outside: Role, over: RenderChildren = null) => (
    <Box key={key} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} flexDirection="row" {...(hoverColour === undefined ? {} : { hover: { backgroundColor: hoverColour } })}>
      <Svg key={`${key}-ml`} source={maskSvg('left', tall, r, outside)} alt={CORNER_ALT} width={r} height={tall} />
      <Box flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} flexDirection="row" alignItems="center">{middle}</Box>
      <Svg key={`${key}-mr`} source={maskSvg('right', tall, r, outside)} alt={CORNER_ALT} width={r} height={tall} />
      {over}
    </Box>
  )

  // The unseen press over a row that opens and closes: blanks alone, laid inside the box that lights, so the arrow, the words and the
  // empty middle all press. `inPt` is how much narrower the row is than the pane's content
  const cover = (key: string, inPt: number, onPress: () => void) => (
    <Box key={`${key}-cover`} position="absolute" top={ZERO} bottom={ZERO} left={ZERO} right={ZERO} overflow="hidden" justifyContent="center">
      <Button key={key} label={coverBlanks(columns, inPt)} plain hover={{ backgroundColor: HOVER_CLEAR }} onPress={onPress} />
    </Box>
  )

  // A heading's words as the app's own pane headings (Environment, Outputs, Changes): row size, the main text colour, a
  // count dimmer. The grey sidebar-label look read smaller and fainter than every other heading on the screen
  const heading = (words: string, key: string) => {
    const counted = /^(.*) (\d+)$/.exec(words)
    return (
      <Text key={key} color={p.text}>
        {counted === null ? words : counted[1]}
        {counted === null ? null : <Text dimColor>{` ${counted[2]}`}</Text>}
      </Text>
    )
  }

  // A heading's chevron: grey at rest, with a brighter copy shown over it while the heading is lit. No box here has a key, so the copy
  // follows the lit row
  const chevron = (open: boolean) => {
    const [wide, tall] = open ? [HEAD_CHEV_LONG, HEAD_CHEV_SHORT] : [HEAD_CHEV_SHORT, HEAD_CHEV_LONG]
    return (
      <Box flexShrink={ZERO}>
        <Svg source={headChevronSvg(open)} alt={open ? W.altFoldOpen : W.altFoldClosed} width={wide} height={tall} />
        <Box position="absolute" top={ZERO} left={ZERO} display="none" hover={{ display: 'flex' }}>
          <Svg source={headChevronSvg(open, true)} alt={CORNER_ALT} width={wide} height={tall} />
        </Box>
      </Box>
    )
  }

  // A group heading, as the app's own settings group rows (Context, Connectors): the words, a small chevron after them (› closed,
  // ⌄ open), and while closed the group's one-line summary at the right in the quiet grey, row size, where a flat row keeps its
  // figure. A thin line parts it from the group above. Every group opens and closes by an unseen press laid over the whole row
  // (a desktop draws words inside a Button in its own larger button type, and draws its name over any words it holds, so the
  // press is blanks alone and a reader meets the heading's own words beside it)
  const label = (key: string, words: string, f: Fold, first = false) => (
    <Box key={key} flexDirection="column">
      {first ? null : <Box key={`${key}-line`} flexShrink={ZERO} height={DIVIDER / TEXT_ROW} backgroundColor={p.divider} />}
      <Box key={`${key}-row`} flexDirection="row" alignItems="center">
        {strut(GROUP_ROW)}
        {/* the heading opens and closes its group, so it lights under the pointer as the app's sidebar group headings do: a rounded
            box and a brighter chevron. The press lies inside the lit box: laid beside it, it took the pointer and nothing lit */}
        {surface(`${key}-lit`, HEAD_LIT, NATIVE_ROW_R, p.hover, [
          strut(HEAD_LIT),
          spaceX(`${key}-x`, FLAT_IN - NATIVE_ROW_R),
          /* the heading never shrinks: in a narrow pane the folded summary is cut at its end, the heading never wraps onto two lines */
          <Box key={`${key}-wb`} flexShrink={ZERO}>{heading(words, `${key}-w`)}</Box>,
          spaceX(`${key}-g`, HEAD_CHEV_GAP),
          chevron(f.open),
          <Box key={`${key}-s`} flexGrow={ONE} minWidth={MARK_GAP / COL_PT_MID} />,
          f.open ? null : <Box key={`${key}-v`} flexShrink={ONE} minWidth={ZERO}><Text color={p.label} tabular wrap="truncate-end">{f.summary}</Text></Box>,
          f.open || f.age === undefined ? null : <Box key={`${key}-a`} flexShrink={ZERO}><Text color={p.label} tabular wrap="truncate-end">{f.age}</Text></Box>,
          spaceX(`${key}-r`, FLAT_IN - NATIVE_ROW_R),
        ], 'ground', cover(`${key}-fold`, ZERO, () => act.fold(f.id, f.open)))}
      </Box>
    </Box>
  )

  // A flat fact, as the app's own rows: one line, the label whole on the left, the value on the right, cut at its end
  // with an ellipsis when the pane is narrow (it never wraps into a taller row). A fact neither opens nor acts, so it does not light
  // under the pointer. A figure with a detail (a limit's reset time, the chat's size) shows it in its place while the pointer is on the
  // row: one box on the row's own ground, at least as wide as the figure and grown to the left, so it is never cut and nothing moves
  const flat = (l: Line) => {
    const quiet = l.tone === 'warn' ? p.warnText : p.label
    const said = wordsThatFit(l, columns)
    const kids = (k: string, right: RenderChildren) => [
      strut(NATIVE_FLAT_ROW),
      spaceX(`${k}-l`, FLAT_IN - NATIVE_ROW_R),
      <Box key={`${k}-n`} flexShrink={ZERO}><Text color={p.text}>{l.label}</Text></Box>,
      <Box key={`${k}-s`} flexGrow={ONE} minWidth={MARK_GAP / COL_PT_MID} />,
      right,
      spaceX(`${k}-r`, FLAT_IN - NATIVE_ROW_R),
    ]
    return (
      <Box key={`${l.key}-o`} flexDirection="row">
        {surface(l.key, NATIVE_FLAT_ROW, NATIVE_ROW_R, undefined, [
          // No key on these boxes: the detail then follows the whole row
          ...kids(l.key, (
            <Box flexShrink={ONE} minWidth={ZERO}>
              <Text key={`${l.key}-v`} color={quiet} tabular wrap="truncate-end">{said}</Text>
              {l.detail === undefined ? null : (
                <Box position="absolute" top={ZERO} right={ZERO} minWidth="100%" display="none" hover={{ display: 'flex' }} flexDirection="row" justifyContent="flex-end" backgroundColor={p.ground}>
                  <Box flexShrink={ZERO}><Text color={quiet} tabular wrap="truncate-end">{l.detail}</Text></Box>
                </Box>
              )}
            </Box>
          )),
        ], 'ground')}
      </Box>
    )
  }

  // A bar as wide as the text column: the fill is a share of it, the track the rest
  const bar = (l: Line) => {
    if (l.bar === undefined) return null
    const pct = Math.max(0, Math.min(100, l.bar))
    const r = BAR_H / 2
    const colour = l.tone === 'warn' ? 'warnText' : 'bar'
    return (
      <Box key={`${l.key}-bar`} flexDirection="column">
        {spaceY(`${l.key}-a`, BAR_GAP - (NATIVE_FLAT_ROW - TEXT_ROW) / 2)}
        <Box flexDirection="row">
          {spaceX(`${l.key}-l`, FLAT_IN)}
          <Box flexGrow={ONE} flexShrink={ONE} flexDirection="row">
            {pct === 0 ? null : (
              <Box key={`${l.key}-fill`} width={`${pct}%`} flexDirection="row">
                {rounded(`${l.key}-f`, BAR_H, r, colour, [strut(BAR_H)], true, pct === 100 ? undefined : 'barTrack')}
              </Box>
            )}
            {pct === 100 ? null : rounded(`${l.key}-t`, BAR_H, r, 'barTrack', [strut(BAR_H)], true, undefined, pct === 0 ? 'both' : 'right')}
          </Box>
          {spaceX(`${l.key}-rr`, FLAT_IN)}
        </Box>
        {spaceY(`${l.key}-b`, BAR_AFTER)}
        <Svg key={`${l.key}-alt`} source={emptySvg(1, 1)} alt={W.altBar(pct)} width={ONE} height={ONE} />
      </Box>
    )
  }

  // The press is the app's own small button: a native chip, sized by the app. Its words say what it does ("Write a handoff"),
  // so it stands alone at the text's left edge under the row that gives the reason, with no cut-off hint beside it
  const pill = (key: string, words: string, onPress: () => void | Promise<void>) => (
    <Button key={key} label={words} onPress={onPress} />
  )


  const tint = (kind: SessionLine['mark']) => (kind === 'failed' ? p.dangerText : kind === 'needs' ? p.warnText : p.label)

  // A filled row: the fill and its outer corners are a frame of drawings; only the inner box lights under the pointer
  const filled = (key: string, name: (k: string) => RenderChildren, right: string, rightColour: string, mark: SessionLine['mark'] | undefined, open: boolean, onPress: () => void) => {
    const kids = (k: string, end: RenderChildren) => [
      strut(NATIVE_FILL_ROW - 2 * NATIVE_FILL_HOVER_Y),
      spaceX(`${k}-c`, NATIVE_CHEV_X - NATIVE_INSET - NATIVE_FILL_HOVER_X - NATIVE_FILL_HOVER_R),
      <Svg key={`${k}-chev`} source={chevronSvg(open)} alt={open ? W.altChevronOpen : W.altChevronClosed} width={CHEV} height={CHEV} />,
      spaceX(`${k}-t`, NATIVE_TEXT_X - NATIVE_CHEV_X - CHEV),
      <Box key={`${k}-name`} width={ZERO} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO}>{name(k)}</Box>,
      /* a name cut at its end keeps the gap a mark keeps to its words, so it never touches the state word */
      end === null ? null : spaceX(`${k}-n`, MARK_GAP),
      end,
      end !== null && mark !== undefined ? spaceX(`${k}-m`, MARK_GAP) : null,
      mark === undefined ? null : <Svg key={`${k}-mark`} source={markSvg(mark, motion)} alt={MARK_WORD[mark]} width={MARK} height={MARK} />,
      spaceX(`${k}-r`, NATIVE_RIGHT_PAD - NATIVE_FILL_HOVER_X - NATIVE_FILL_HOVER_R),
    ]
    return (
    <Box key={key} flexDirection="column">
      {spaceY(`${key}-gap`, NATIVE_FILL_GAP)}
      <Box flexDirection="row">
        <Box key={`${key}-row`} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} flexDirection="row" backgroundColor={p.fill}>
          <Svg key={`${key}-fl`} source={rowPieceSvg('left', NATIVE_FILL_HOVER_X, NATIVE_FILL_ROW, 0, 0)} alt={CORNER_ALT} width={NATIVE_FILL_HOVER_X} height={NATIVE_FILL_ROW} />
          <Box key={`${key}-fc`} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} flexDirection="column">
            <Box key={`${key}-ft`} flexDirection="row">
              <Svg key={`${key}-ftl`} source={rowPieceSvg('left', NATIVE_FILL_R - NATIVE_FILL_HOVER_X, NATIVE_FILL_HOVER_Y, NATIVE_FILL_HOVER_X, 0)} alt={CORNER_ALT} width={NATIVE_FILL_R - NATIVE_FILL_HOVER_X} height={NATIVE_FILL_HOVER_Y} />
              <Box key={`${key}-ftm`} flexGrow={ONE} flexShrink={ONE}>{strut(NATIVE_FILL_HOVER_Y)}</Box>
              <Svg key={`${key}-ftr`} source={rowPieceSvg('right', NATIVE_FILL_R - NATIVE_FILL_HOVER_X, NATIVE_FILL_HOVER_Y, NATIVE_FILL_HOVER_X, 0)} alt={CORNER_ALT} width={NATIVE_FILL_R - NATIVE_FILL_HOVER_X} height={NATIVE_FILL_HOVER_Y} />
            </Box>
            {surface(`${key}-lit`, NATIVE_FILL_ROW - 2 * NATIVE_FILL_HOVER_Y, NATIVE_FILL_HOVER_R, p.fillHover, [
              ...kids(key, right === '' ? null : <Text key={`${key}-right`} color={rightColour} size="footnote" tabular wrap="truncate-end">{right}</Text>),
            ], 'fill', cover(`${key}-toggle`, 2 * NATIVE_FILL_HOVER_X, onPress))}
            <Box key={`${key}-fb`} flexDirection="row">
              <Svg key={`${key}-fbl`} source={rowPieceSvg('left', NATIVE_FILL_R - NATIVE_FILL_HOVER_X, NATIVE_FILL_HOVER_Y, NATIVE_FILL_HOVER_X, NATIVE_FILL_ROW - NATIVE_FILL_HOVER_Y)} alt={CORNER_ALT} width={NATIVE_FILL_R - NATIVE_FILL_HOVER_X} height={NATIVE_FILL_HOVER_Y} />
              <Box key={`${key}-fbm`} flexGrow={ONE} flexShrink={ONE}>{strut(NATIVE_FILL_HOVER_Y)}</Box>
              <Svg key={`${key}-fbr`} source={rowPieceSvg('right', NATIVE_FILL_R - NATIVE_FILL_HOVER_X, NATIVE_FILL_HOVER_Y, NATIVE_FILL_HOVER_X, NATIVE_FILL_ROW - NATIVE_FILL_HOVER_Y)} alt={CORNER_ALT} width={NATIVE_FILL_R - NATIVE_FILL_HOVER_X} height={NATIVE_FILL_HOVER_Y} />
            </Box>
          </Box>
          <Svg key={`${key}-fr`} source={rowPieceSvg('right', NATIVE_FILL_HOVER_X, NATIVE_FILL_ROW, 0, 0)} alt={CORNER_ALT} width={NATIVE_FILL_HOVER_X} height={NATIVE_FILL_ROW} />
        </Box>
      </Box>
    </Box>
  )
  }

  const textRow = (key: string, words: string, colour: string) => (
    <Box key={key} flexDirection="row" alignItems="center">
      {strut(NATIVE_FLAT_ROW)}
      {spaceX(`${key}-l`, FLAT_IN)}
      <Box width={ZERO} flexGrow={ONE} flexShrink={ONE} minWidth={ZERO}><Text color={colour} size="footnote">{words}</Text></Box>
      {spaceX(`${key}-r`, FLAT_IN)}
    </Box>
  )

  const pressRow = (pr: Press) => (
    <Box key={`${pr.key}-row`} flexDirection="row" alignItems="center">
      {strut(NATIVE_FLAT_ROW)}
      {spaceX(`${pr.key}-l`, FLAT_IN)}
      {pill(pr.key, pr.button, () => act.fill(pr.fill))}
      <Box key={`${pr.key}-rest`} width={ZERO} flexGrow={ONE} />
    </Box>
  )

  const failedRow = (key: string) => textRow(`${key}-bad`, W.failedPart, p.dangerText)

  // One part that throws shows "Could not show this" and the rest still draws
  const guard = (key: string, make: () => RenderChildren): RenderChildren => {
    try {
      return make()
    } catch {
      return failedRow(key)
    }
  }

  const sessionRows = sheet.sessions.lines.map(s =>
    guard(s.key, () => {
      if (s.bad) return failedRow(s.key)
      // The whole row opens and closes it, not its name alone
      const name = (k: string) => <Text key={`${k}-title`} color={p.text} wrap="truncate-end">{s.title}</Text>
      const body: Kids = [filled(s.key, name, s.right, tint(s.mark), s.mark, s.open, () => act.toggle(s.id))]
      if (s.open) body.push(textRow(`${s.key}-note`, s.note, p.label))
      return <Box key={`${s.key}-all`} flexDirection="column">{body}</Box>
    }),
  )

  const chat = sheet.chat.flatMap(l => [flat(l), bar(l)])
  const folds = sheet.folds
  const limits = sheet.limits === undefined ? [] : sheet.limits.flatMap(l => [flat(l), bar(l)])

  return (
    <Box key="root" flexDirection="row" width="100%" backgroundColor={p.ground}>
      {/* Rows fill the pane, as Background tasks' rows do; the app holds a plugin pane at PANE_MIN_PT or wider, so the column never needs a fixed width */}
      <Box key="col" flexDirection="column" flexGrow={ONE} flexShrink={ONE} minWidth={ZERO} overflow="hidden">
        <Box key="g-chat" flexDirection="column">
          {label('l-chat', W.groupChat, folds.chat, true)}
          {folds.chat.open ? guard('chat', () => chat) : null}
          {/* Under each button the gap filled rows keep, so it touches neither the next button nor the line of the group below */}
          {folds.chat.open ? sheet.presses.flatMap(pr => [guard(pr.key, () => pressRow(pr)), spaceY(`${pr.key}-after`, NATIVE_FILL_GAP)]) : null}
        </Box>
        {sheet.limits === undefined ? null : <Box key="g-limits" flexDirection="column">{label('l-limits', W.groupLimits, folds.limits)}{folds.limits.open ? guard('limits', () => limits) : null}</Box>}
        <Box key="g-sessions" flexDirection="column">
          {label('l-sessions', sheet.sessions.label, folds.sessions)}
          {folds.sessions.open ? <Box key="s-body" flexDirection="column">{sessionRows}
          {sheet.sessions.empty === undefined ? null : textRow('s-empty', sheet.sessions.empty, p.label)}
          {/* The press below the last filled row keeps the gap filled rows keep between them */}
          {sheet.sessions.more === undefined ? null : spaceY('more-gap', NATIVE_FILL_GAP)}
          {sheet.sessions.more === undefined ? null : (
            <Box key="more-row" flexDirection="row" alignItems="center">
              {strut(NATIVE_FLAT_ROW)}
              {spaceX('more-l', FLAT_IN)}
              <Button key="more" label={sheet.sessions.more} onPress={() => act.more()}><Text color={p.label} size="footnote">{sheet.sessions.more}</Text></Button>
            </Box>
          )}</Box> : null}
        </Box>
        {sheet.welcome === undefined ? null : <Box key="g-welcome" flexDirection="column">{spaceY('w-gap', SECTION_GAP)}{textRow('welcome', sheet.welcome, p.text)}</Box>}
      </Box>
    </Box>
  )
}
