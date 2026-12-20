export function Mark() {
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 44 44"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 16 22 6l19 10-19 10zM3 23l19 10 19-10M3 30l19 10 19-10" />
      <path d="M6 40 38 4" stroke="white" strokeWidth="6" />
      <path d="M6 40 38 4M27 12h8m-4-4v8" stroke="#d92d20" strokeWidth="3" />
    </svg>
  );
}
export default function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2 font-bold tracking-[-.055em] text-[22px] whitespace-nowrap">
      <Mark />
      Redline Review
    </span>
  );
}
