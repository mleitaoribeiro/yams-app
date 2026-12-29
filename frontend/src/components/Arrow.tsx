interface Props {
  to: 'left' | 'right' | 'up' | 'down'
}

const TURN = { right: 0, down: 90, left: 180, up: 270 }

/**
 * One drawing turned four ways. The characters ← and → can come from different fonts on a phone,
 * and then have different sizes.
 */
export function Arrow({ to }: Props) {
  return (
    <svg className="arrow" viewBox="0 0 20 20" aria-hidden="true" style={{ transform: `rotate(${TURN[to]}deg)` }}>
      <path d="M3 10h14M11.5 4.5 17 10l-5.5 5.5" />
    </svg>
  )
}
