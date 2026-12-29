/** Five requests handled by people, then one handled the same way by Asbuilt, and one that Asbuilt refuses to touch. Every line passes the same three teams. */
const GATES = [330, 620, 910];
const STOPS = [40, ...GATES, 1090];
const PEOPLE = [[84, 128, 84, 142, 150], [138, 164, 132, 178, 180], [196, 190, 208, 204, 200], [262, 240, 268, 246, 236], [322, 284, 312, 286, 262]];
const ASBUILT = [196, 214, 186, 222, 214];

export function PassesDrawing({ tall = false, className }: { tall?: boolean; className?: string }) {
  // The tall drawing is the same one, read from top to bottom.
  const at = (x: number, y: number) => (tall ? `${y * 1.25} ${x * 0.5}` : `${x} ${y}`);
  const line = (ys: number[]) => ys.slice(1).reduce((path, y, index) => {
    const middle = (STOPS[index] + STOPS[index + 1]) / 2;
    return `${path}C${at(middle, ys[index])} ${at(middle, y)} ${at(STOPS[index + 1], y)}`;
  }, `M${at(STOPS[0], ys[0])}`);
  return (
    <svg viewBox={tall ? "20 10 536 600" : "0 0 1240 460"} fill="none" stroke="currentColor" strokeWidth={tall ? 2 : 1.5} aria-hidden className={className}>
      {GATES.map((x) => <path key={x} d={`M${at(x - 34, 62)}L${at(x + 34, 24)}L${at(x + 34, 330)}L${at(x - 34, 368)}Z`} fill="var(--background)" stroke="var(--input)" />)}
      {PEOPLE.map((ys, index) => <path key={index} d={line(ys)} stroke="var(--muted-foreground)" strokeDasharray="7 7" />)}
      <path d={line(ASBUILT)} strokeWidth={5} />
      <path d={`M${at(1090, 60)}L${at(1170, 60)}L${at(1200, 90)}L${at(1200, 340)}L${at(1090, 340)}Z`} fill="var(--foreground)" stroke="none" />
      <g stroke="var(--background)" strokeWidth={5}>{[120, 160, 200, 240, 280].map((y, index) => <path key={y} d={`M${at(1108, y)}L${at(1108 + [66, 44, 72, 52, 34][index], y)}`} />)}</g>
      <g stroke="var(--mark)" strokeWidth={5} className="write-in" style={{ "--delay": "0.5s" } as React.CSSProperties}>
        <path d={`M${at(40, 404)}L${at(222, 404)}`} />
        <path d={`M${at(222, 372)}L${at(222, 436)}`} strokeWidth={9} />
      </g>
    </svg>
  );
}
