/** The Math HQ symbol: two summits built from right triangles, a plotted route between them, and the point you are heading for. */
export function Mark({ size = 36 }: { size?: number }) {
  return <svg viewBox="0 0 64 64" width={size} height={size} className="mark" aria-hidden="true" focusable="false">
    <rect className="mk-ground" width="64" height="64" rx="15" /><path className="mk-light" d="M8 51L27 17V51z" /><path className="mk-mid" d="M27 17L45 51H27z" /><path className="mk-gold" d="M35 51L48 30V51z" /><path className="mk-light" d="M48 30L58 51H48z" />
    <path className="mk-route" d="M13 57C24 47 32 50 38 41S46 36 48 26" /><circle className="mk-point" cx="48" cy="17" r="5.5" /></svg>;
}
