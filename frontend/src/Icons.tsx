// Small drawings for the page. They are only decoration, so screen readers skip them.

export function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" stroke="#1E1B18" strokeWidth="1.5" aria-hidden="true">
      <rect x="3" y="19" width="11" height="8" rx="2" fill="#6E8C75" />
      <rect x="16" y="19" width="11" height="8" rx="2" fill="#EAE3D4" />
      <rect x="9.5" y="9" width="11" height="8" rx="2" fill="#FF6B1A" />
    </svg>
  )
}

export function HouseDrawing() {
  return (
    <svg width="36" height="32" viewBox="0 0 36 32" stroke="#1E1B18" strokeWidth="1.5" aria-hidden="true">
      <polygon points="18,3 4,14 32,14" fill="#C93428" strokeLinejoin="round" />
      <rect x="8" y="14" width="20" height="14" rx="1.5" fill="#FAF6EE" />
      <rect x="15" y="20" width="6" height="8" rx="1" fill="#8B8072" />
    </svg>
  )
}

export function RobotDrawing() {
  return (
    <svg width="36" height="32" viewBox="0 0 36 32" stroke="#1E1B18" strokeWidth="1.5" aria-hidden="true">
      <line x1="18" y1="2" x2="18" y2="6" />
      <rect x="11" y="6" width="14" height="9" rx="1.5" fill="#D4CBB9" />
      <rect x="10" y="16" width="16" height="12" rx="1.5" fill="#EAE3D4" />
      <rect x="27" y="9" width="4" height="10" rx="1" fill="#6E8C75" />
      <rect x="5" y="17" width="4" height="8" rx="1" fill="#6E8C75" />
      <g fill="#1E1B18" stroke="none">
        <rect x="14" y="9" width="2.5" height="2.5" />
        <rect x="19.5" y="9" width="2.5" height="2.5" />
      </g>
    </svg>
  )
}

export function CatDrawing() {
  return (
    <svg width="36" height="32" viewBox="0 0 36 32" stroke="#1E1B18" strokeWidth="1.5" aria-hidden="true">
      <g fill="#FFFFFF" strokeLinejoin="round">
        <polygon points="10,12 10,5 15,10" />
        <polygon points="26,12 26,5 21,10" />
        <rect x="9" y="10" width="18" height="11" rx="2" />
        <rect x="11" y="21" width="14" height="7" rx="1.5" />
        <rect x="26" y="22" width="6" height="3" rx="1" />
      </g>
      <g fill="#1E1B18" stroke="none">
        <rect x="13" y="14" width="2" height="2" />
        <rect x="21" y="14" width="2" height="2" />
        <rect x="17" y="16" width="2" height="2" fill="#FF6B1A" />
      </g>
    </svg>
  )
}

// The line icons inside buttons. Each one is a single path in a 24 x 24 square.
const PATHS = {
  undo: 'M8 5 L4 9 L8 13 M4 9 H14 A5 5 0 0 1 14 19 H9',
  reset: 'M5 5 V19 M20 12 H10 M14 7 L9 12 L14 17', // an arrow back to the start
  download: 'M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19',
  close: 'M6 6 L18 18 M18 6 L6 18',
  trash: 'M4 7 H20 M9 7 V4 H15 V7 M6 7 L7 20 H17 L18 7 M10 11 V16 M14 11 V16',
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor" // the same color as the text of the button
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
