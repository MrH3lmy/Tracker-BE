/** A split top bar and angled stem form the Tracker "T". */
export function TrackerMark() {
  return (
    <svg aria-hidden="true" className="size-7 shrink-0 text-brand" viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <g className="text-brand-fg" fill="currentColor">
        <path d="M5.5 12.5 8 7.5h11l-8.8 17.6H5.9l6.3-12.6z" opacity=".65" />
        <path d="M12.5 25.1 21.3 7.5h6l-2.5 5h-3.1l-6.3 12.6z" />
      </g>
    </svg>
  );
}
