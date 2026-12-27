import { useId } from 'react'

interface Props {
  d: string
  /** Colour of the lit dots. */
  lit: string
  /** Colour of the unlit grid: white on dark tiles, black on light ones. */
  grid: 'light' | 'dark'
  width?: number
  height?: number
  /** A second path in another colour, such as the "now" cursor. */
  accent?: { d: string; color: string }
  className?: string
}

/**
 * Single dots ("M84 36h0") only draw without a dash pattern, and lines only
 * break into dots with one, so each kind goes in its own path.
 */
function Lit({ d, color }: { d: string; color: string }) {
  const parts = d.match(/M[^M]*/g) ?? []
  const single = parts.filter((p) => /h0\s*$/.test(p)).join('')
  const lines = parts.filter((p) => !/h0\s*$/.test(p)).join('')
  return (
    <>
      {single && <path d={single} stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />}
      {lines && <path d={lines} stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray="0 8" fill="none" />}
    </>
  )
}

export function DotPanel({ d, lit, grid, width = 248, height = 120, accent, className }: Props) {
  const id = 'g' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const gridColor = grid === 'light' ? '#ffffff' : '#000000'
  const gridOpacity = grid === 'light' ? 0.1 : 0.11
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={`dots ${className ?? ''}`} aria-hidden="true">
      <defs>
        <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.2" fill={gridColor} fillOpacity={gridOpacity} />
        </pattern>
      </defs>
      <rect width={width} height={height} rx={height > 50 ? 16 : 10} fill={gridColor} fillOpacity={0.035} />
      <rect width={width} height={height} rx={height > 50 ? 16 : 10} fill={`url(#${id})`} />
      {d && <Lit d={d} color={lit} />}
      {accent?.d && <Lit d={accent.d} color={accent.color} />}
    </svg>
  )
}

/** The Pitcher mark: a "P" in dots on a lime tile. */
export function Logo({ size = 36, tile = '#d7f04a', ink = '#111111' }: { size?: number; tile?: string; ink?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill={tile} />
      <path
        d="M12 6h0M16 6h0M20 6h0M12 10h0M24 10h0M12 14h0M24 14h0M12 18h0M16 18h0M20 18h0M12 22h0M12 26h0M12 30h0"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}
