"use client";

export default function ThemeToggle({
  className = "",
}: {
  className?: string;
}) {
  function toggleTheme() {
    const next = document.documentElement.classList.contains("dark")
      ? "light"
      : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("postbeam-theme", next);
    } catch {
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Switch between dark and light mode"
      title="Switch between dark and light mode"
      className={`inline-flex items-center gap-2 rounded-full border border-zinc-900/10 bg-zinc-900/[0.04] px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-900/[0.08] focus:outline-none focus:ring-2 focus:ring-red-500 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/[0.12] ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="hidden h-[18px] w-[18px] fill-none stroke-current dark:block"
        strokeWidth="2"
        aria-hidden
      >
        <circle cx="12" cy="12" r="4" />
        <path
          strokeLinecap="round"
          d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        />
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px] fill-current dark:hidden"
        aria-hidden
      >
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
      <span className="dark:hidden">Dark</span>
      <span className="hidden dark:inline">Light</span>
    </button>
  );
}
