/** Three screens of one job, projected onto a single recipe the way a drawing projects its views. One line is corrected in red. */
type Point = [x: number, y: number];
const VIEWS = {
  wide: {
    box: "0 0 1240 560", sheet: [850, 40, 330, 480], rows: [130, 200, 270, 340, 410],
    screens: [[150, 130], [390, 270], [630, 410]] as Point[], ends: [0, 2, 4],
  },
  tall: {
    box: "0 0 620 760", sheet: [50, 440, 520, 300], rows: [500, 550, 600, 650, 700],
    screens: [[130, 110], [310, 185], [490, 260]] as Point[], ends: [0, 2, 4],
  },
};
const LENGTHS = [0.86, 0.62, 0.94, 0.7, 0.96];

/** Seen at an angle, drawn around the place the person clicked. */
function Screen({ at: [x, y], turn }: { at: Point; turn: number }) {
  return (
    <g transform={`translate(${x} ${y}) skewY(-12)`}>
      <path d="M-118 -84H118V84H-118Z" fill="var(--background)" />
      <path d="M-118 -60H118M-104 -72H-92M-84 -72H-72" />
      <g strokeWidth={1.5}>
        {turn === 0 && <path d="M-98 -36H-28M-98 -18H-46M-98 36H98M-98 54H40M46 -36H98V12H46Z" />}
        {turn === 1 && <path d="M-98 -40H98V60H-98ZM-98 -20H98M-98 20H98M-98 40H98M-49 -40V60M49 -40V60" />}
        {turn === 2 && <path d="M-98 -36H-40M-98 -36V60H-40V-36M-20 -36H98M-20 -18H70M-20 26H98M-20 44H54" />}
      </g>
      <circle r={9} fill="var(--background)" />
      <path d="M-16 0H16M0 -16V16" />
    </g>
  );
}

export function RecipeDrawing({ view, className }: { view: keyof typeof VIEWS; className?: string }) {
  const { box, sheet: [left, top, width, height], rows, screens, ends } = VIEWS[view];
  const start = left + 44;
  const span = width - 88;
  return (
    <svg viewBox={box} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden className={className}>
      <path d={`M${left} ${top}H${left + width - 34}L${left + width} ${top + 34}V${top + height}H${left}Z`} fill="var(--background)" />
      <path d={`M${left + width - 34} ${top}V${top + 34}H${left + width}`} />
      {rows.map((y, index) => (
        <g key={y}>
          <path d={`M${start} ${y}H${start + span * LENGTHS[index]}`} strokeWidth={6} />
          <path d={`M${start} ${y + 18}H${start + span * LENGTHS[(index + 2) % 5] * 0.7}`} strokeWidth={1.5} />
        </g>
      ))}
      {screens.map((at, index) => {
        const y = rows[ends[index]];
        return (
          <g key={index}>
            <path d={view === "wide" ? `M${at[0]} ${at[1]}H${start - 14}` : `M${at[0]} ${at[1]}V${y - 9}`} strokeWidth={1.5} strokeDasharray="14 5 3 5" />
            <circle cx={view === "wide" ? start - 14 : at[0]} cy={view === "wide" ? y : y - 9} r={5} fill="currentColor" />
            <Screen at={at} turn={index} />
          </g>
        );
      })}
      <g stroke="var(--mark)" strokeWidth={4} strokeLinecap="round" className="write-in" style={{ "--delay": "0.7s" } as React.CSSProperties}>
        <path d={`M${start - 6} ${rows[3] + 4}L${start + span * 0.72} ${rows[3] - 5}`} />
        <path d={`M${start + span * 0.76} ${rows[3] + 8}q6 -22 12 -4t12 -4t12 -4t12 -4`} strokeWidth={3} />
      </g>
    </svg>
  );
}
