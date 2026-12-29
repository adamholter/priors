/** The field as faint ticks on a line, at places from 0 to 100. One path however many models there are, so a long list stays light. */
export function FieldTicks({ at }: { at: number[] }) {
  return (
    <svg className="mp-ticks" viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true">
      <path d={at.map((v) => `M${Math.round(v * 10)} 0v12`).join("")} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
