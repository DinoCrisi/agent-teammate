/** Pixel-style orange ghost mascot (HermesPet). */
export function HermesPetGhost(props: {
  readonly size?: number;
  readonly className?: string;
}): JSX.Element {
  const size = props.size ?? 28;
  return (
    <span
      className={props.className}
      aria-hidden
      style={{
        width: size,
        height: size,
        display: 'inline-grid',
        placeItems: 'center',
        fontSize: Math.round(size * 0.72),
        lineHeight: 1,
        filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.15))',
      }}
    >
      👻
    </span>
  );
}
