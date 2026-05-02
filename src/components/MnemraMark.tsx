type SynapseMarkProps = {
  size?: number
  className?: string
}

export function SynapseMark({ size = 32, className }: SynapseMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}>
      <circle cx="50" cy="50" r="18" stroke="currentColor" strokeWidth="3" />
      <circle cx="50" cy="50" r="8" fill="currentColor" />
      <line x1="50" y1="32" x2="50" y2="10" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="50" cy="6" r="5" stroke="var(--accent-light)" strokeWidth="2" />
      <line x1="64" y1="41" x2="80" y2="26" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="84" cy="22" r="5" stroke="var(--accent-light)" strokeWidth="2" />
      <line x1="64" y1="59" x2="80" y2="74" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="84" cy="78" r="5" stroke="var(--accent-light)" strokeWidth="2" />
      <line x1="50" y1="68" x2="50" y2="90" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="50" cy="94" r="5" stroke="var(--accent-light)" strokeWidth="2" />
      <line x1="36" y1="41" x2="20" y2="26" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="16" cy="22" r="5" stroke="var(--accent-light)" strokeWidth="2" />
      <line x1="36" y1="59" x2="20" y2="74" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="16" cy="78" r="5" stroke="var(--accent-light)" strokeWidth="2" />
    </svg>
  )
}
