/** The one highlight in Asbuilt: a value struck out in red, with the right one written beside it. */
export function Redline({ from, to, delay = 0 }: { from: string; to: string; delay?: number }) {
  const after = (seconds: number) => ({ "--delay": `${seconds}s` }) as React.CSSProperties;
  return (
    <>
      <del className="strike relative inline-block whitespace-nowrap tabular-nums no-underline" style={after(delay)}><span className="sr-only">Was </span>{from}</del>{" "}
      <ins className="write-in inline-block whitespace-nowrap text-mark italic tabular-nums no-underline" style={after(delay + 0.3)}><span className="sr-only">Now </span>{to}</ins>
    </>
  );
}
