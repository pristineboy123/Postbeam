export type FeatureIconName =
  | "upload"
  | "schedule"
  | "calendar"
  | "platforms"
  | "best-time"
  | "hashtags"
  | "week";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function IconPaths({ name }: { name: FeatureIconName }) {
  switch (name) {
    case "upload":
      return (
        <>
          <path {...stroke} fill="currentColor" fillOpacity="0.14" d="M7.2 18.5h9.6a4.2 4.2 0 0 0 .7-8.3A6 6 0 0 0 6.1 8.7 4.7 4.7 0 0 0 7.2 18.5Z" />
          <path {...stroke} d="M12 16.8V8.2m0 0L8.9 11.3M12 8.2l3.1 3.1" />
          <path {...stroke} opacity="0.55" d="M5.4 20.4h13.2" />
        </>
      );
    case "schedule":
      return (
        <>
          <circle {...stroke} fill="currentColor" fillOpacity="0.12" cx="10.2" cy="13.2" r="6.7" />
          <path {...stroke} d="M10.2 9.4v3.9l2.8 1.8" />
          <path {...stroke} fill="currentColor" fillOpacity="0.2" d="m17.1 3.4-3 5h2.5l-1.2 4.2 4.1-5.5h-2.6l1.5-3.7h-1.3Z" />
          <circle cx="10.2" cy="13.2" r="1" fill="currentColor" />
        </>
      );
    case "calendar":
      return (
        <>
          <rect {...stroke} fill="currentColor" fillOpacity="0.1" x="3.5" y="5" width="17" height="15.5" rx="2.6" />
          <path {...stroke} d="M3.5 9.4h17M7.5 3v4M16.5 3v4" />
          <circle cx="7.6" cy="13" r="1.15" fill="currentColor" />
          <circle cx="12" cy="13" r="1.15" fill="currentColor" opacity="0.72" />
          <circle cx="16.4" cy="13" r="1.15" fill="currentColor" opacity="0.45" />
          <path {...stroke} opacity="0.65" d="M7.2 17h4.2m3.4 0h2" />
        </>
      );
    case "platforms":
      return (
        <>
          <rect {...stroke} fill="currentColor" fillOpacity="0.13" x="3.2" y="3.2" width="7.4" height="7.4" rx="2" />
          <rect {...stroke} fill="currentColor" fillOpacity="0.08" x="13.4" y="3.2" width="7.4" height="7.4" rx="2" />
          <rect {...stroke} fill="currentColor" fillOpacity="0.08" x="3.2" y="13.4" width="7.4" height="7.4" rx="2" />
          <rect {...stroke} fill="currentColor" fillOpacity="0.16" x="13.4" y="13.4" width="7.4" height="7.4" rx="2" />
          <path d="m6 5.4 3.2 1.5L6 8.4V5.4Z" fill="currentColor" />
          <circle cx="17.1" cy="6.9" r="1.55" fill="currentColor" opacity="0.85" />
          <path {...stroke} d="m5.4 18.5 1.5-2 1.3 1.4 1.4-1.7" />
          <path {...stroke} d="M15.3 17.1h3.6m-3.6 1.8h2.5" />
        </>
      );
    case "best-time":
      return (
        <>
          <path {...stroke} opacity="0.55" d="M4 4v15.2A1.8 1.8 0 0 0 5.8 21H20" />
          <path {...stroke} d="m5.2 16.4 3.7-4 3 2.3 4.8-6" />
          <path {...stroke} d="M13.4 8.5h3.5v3.5" />
          <circle cx="8.9" cy="12.4" r="1.15" fill="currentColor" />
          <circle cx="16.7" cy="8.7" r="2.55" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
          <path {...stroke} strokeWidth="1.35" d="M16.7 7.3v1.5l1 .7" />
        </>
      );
    case "hashtags":
      return (
        <>
          <path {...stroke} fill="currentColor" fillOpacity="0.11" d="M4.2 4.2h7.1L20 13a2.2 2.2 0 0 1 0 3.1l-3.9 3.9a2.2 2.2 0 0 1-3.1 0L4.2 11.3V4.2Z" />
          <circle cx="8" cy="8" r="1.25" fill="currentColor" />
          <path {...stroke} d="m10.4 17.8 1.2-6.4m3 6.4 1.2-6.4M9.7 13.5h7.2M9.1 16.2h7.2" />
          <path {...stroke} opacity="0.8" d="m18.7 3.2.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4Z" />
        </>
      );
    case "week":
      return (
        <>
          <rect {...stroke} fill="currentColor" fillOpacity="0.1" x="3.5" y="5" width="17" height="15.5" rx="2.6" />
          <path {...stroke} d="M3.5 9.4h17M7.5 3v4M16.5 3v4M8.3 9.4v11.1M15.7 9.4v11.1" />
          <path {...stroke} d="m5.2 13.2 1 1 1.6-1.8m2.2 1.8 1 1 1.6-1.8m2.2 1.8 1 1 1.6-1.8" />
          <path {...stroke} opacity="0.6" d="M5.4 18h2.5m2.8 0h2.6m2.8 0h2.5" />
        </>
      );
  }
}

export default function FeatureIcon({ name }: { name: FeatureIconName }) {
  return (
    <span
      aria-hidden
      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-red-500/25 via-red-600/15 to-zinc-950/10 text-red-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_20px_rgba(220,38,38,0.14)] ring-1 ring-red-500/35 transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_12px_24px_rgba(220,38,38,0.2)] dark:from-red-500/30 dark:via-red-950/40 dark:to-black/40 dark:text-red-300"
    >
      <span className="pointer-events-none absolute -right-3 -top-4 h-9 w-9 rounded-full bg-red-400/25 blur-md" />
      <svg viewBox="0 0 24 24" className="relative h-7 w-7 drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]" role="img">
        <IconPaths name={name} />
      </svg>
    </span>
  );
}
