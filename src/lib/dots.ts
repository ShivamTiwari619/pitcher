// Paths for the dot-matrix panels (see components/DotPanel.tsx).

/*
 * The dot-matrix panels on the tiles. Dots sit on an 8px grid; a dot's centre
 * is at 4 + 8n. Lit dots are drawn as path segments with a "0 8" dash and
 * round caps, so "M4 20H36" lights five dots in a row and "M84 36h0" one dot.
 */

const at = (n: number) => 4 + 8 * n

/** One dot at grid column c, row r. */
const dot = (c: number, r: number) => `M${at(c)} ${at(r)}h0`

export const GLYPHS = {
  prompt: 'M84 36h0M92 44h0M100 52h0M108 60h0M100 68h0M92 76h0M84 84h0M124 84H164',
  check:
    'M84 60h0M92 68h0M100 76h0M108 84h0M116 76h0M124 68h0M132 60h0M140 52h0M148 44h0M156 36h0M164 28h0' +
    'M84 68h0M92 76h0M100 84h0M108 92h0M116 84h0M124 76h0M132 68h0M140 60h0M148 52h0M156 44h0M164 36h0',
  globe:
    'M108 20H140M100 28h0M148 28h0M92 36h0M156 36h0M84 44V76M164 44V76M92 84h0M156 84h0M100 92h0M148 92h0M108 100H140' +
    'M92 60H156M124 28V92',
  arrow: 'M76 60H164M140 36h0M148 44h0M156 52h0M156 68h0M148 76h0M140 84h0',
  frame: 'M68 28H180M68 92H180M84 12V108M164 12V108',
  page: 'M100 12H140M100 12V108M100 108H148M148 20V108M108 36H132M108 52H140M108 68H140M108 84H124',
  brackets:
    'M84 20H108M84 20V44M140 20H164M164 20V44M84 100H108M84 76V100M140 100H164M164 76V100M116 52H132M116 60H132M116 68H132',
  waiting: 'M108 60h0M124 60h0M140 60h0',
  cross: Array.from({ length: 9 }, (_, i) => dot(11 + i, 3 + i) + dot(11 + i, 11 - i)).join(''),
  clock:
    Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2
      return `M${(124 + 40 * Math.cos(a)).toFixed(1)} ${(60 + 40 * Math.sin(a)).toFixed(1)}h0`
    }).join('') + 'M124 60V36M124 60H148',
}

/** Vertical bars, one per input; the filled ones are lit. Fits a 248×120 panel. */
export function barsPath(filled: number, total: number): string {
  const n = Math.max(1, Math.min(total, 15))
  const step = Math.max(2, Math.floor(30 / n))
  const width = Math.max(1, step - 1)
  const start = Math.floor((31 - (step * n - 1)) / 2)
  let d = ''
  for (let b = 0; b < Math.min(filled, n); b++) {
    for (let w = 0; w < width; w++) d += `M${at(start + b * step + w)} 20V100`
  }
  return d
}

/** A row of n lit dots in a 248×40 strip, for counts. */
export function countPath(n: number): string {
  if (n <= 0) return ''
  const k = Math.min(n, 31)
  return `M4 20H${at(k - 1)}`
}

/**
 * The phase strip on the Live run screen: one block per phase in a 520×120
 * panel, finished phases fully lit and the current one half lit.
 */
export function phasePath(phase: number, phases: number, done: boolean): { lit: string; cursor: string } {
  const cols = 65
  const gap = 1
  const width = Math.floor((cols - gap * (phases - 1)) / phases)
  let lit = ''
  let cursor = ''
  for (let p = 0; p < phases; p++) {
    const from = p * (width + gap)
    let to = -1
    if (done || p < phase) to = from + width - 1
    else if (p === phase) to = from + Math.floor(width / 2) - 1
    if (to >= from) {
      for (let r = 4; r <= 10; r++) lit += `M${at(from)} ${at(r)}H${at(to)}`
    }
    if (!done && p === phase) cursor = `M${at(to + 1)} ${at(4)}V${at(10)}`
  }
  return { lit, cursor }
}
