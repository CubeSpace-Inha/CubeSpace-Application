const paths = {
  plus: "M12 5v14M5 12h14",
  ai: "M11 3c0 4.4 2.6 7 7 7-4.4 0-7 2.6-7 7 0-4.4-2.6-7-7-7 4.4 0 7-2.6 7-7ZM19 14v7m-3.5-3.5h7",
  led: "M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01",
  settings:
    "M10 2h4l.6 2.6 1.6.9 2.5-.8 2 3.5-1.9 1.8v2l1.9 1.8-2 3.5-2.5-.8-1.6.9L14 20h-4l-.6-2.6-1.6-.9-2.5.8-2-3.5L5.2 12v-2L3.3 8.2l2-3.5 2.5.8 1.6-.9L10 2Z",
  panel: "M14 4v16",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  sun: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  home: "M3 11.5 12 4l9 7.5M5.5 10v9h13v-9M10 19v-5h4v5",
};
export function NavIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "panel" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <rect className="preset-icon-pane" x="16" y="7" width="3" height="10" rx="1" />
        </>
      )}
      {name === "led" && <rect x="3" y="3" width="18" height="18" rx="4" />}
      {name === "settings" && <circle cx="12" cy="12" r="3" />}
      {name === "sun" && <circle cx="12" cy="12" r="4" />}
      <path d={paths[name]} strokeWidth={name === "led" ? 2.5 : undefined} />
    </svg>
  );
}
