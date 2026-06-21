/**
 * Violet Monitoring logo — a stylized violet flower. Pure SVG so it stays crisp
 * at any size and carries no external/licensing dependencies. No wordmark or
 * other sign: just the flower.
 */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  const petals = [0, 72, 144, 216, 288];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="Violet Monitoring"
      className={className}
    >
      <defs>
        <radialGradient id="vm-petal" cx="50%" cy="64%" r="62%">
          <stop offset="0%" stopColor="#c4b5fd" />
          <stop offset="55%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#7c3aed" />
        </radialGradient>
        <radialGradient id="vm-core" cx="50%" cy="44%" r="58%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
      </defs>
      <g>
        {petals.map((a) => (
          <path
            key={a}
            transform={`rotate(${a} 50 50)`}
            d="M50 50 C36 35 38 13 50 7 C62 13 64 35 50 50 Z"
            fill="url(#vm-petal)"
          />
        ))}
      </g>
      <circle cx="50" cy="50" r="10" fill="url(#vm-core)" />
      <circle cx="46.5" cy="46" r="3" fill="#fff8e1" opacity="0.85" />
    </svg>
  );
}
