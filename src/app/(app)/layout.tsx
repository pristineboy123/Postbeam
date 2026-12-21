import Sidebar from "@/components/Sidebar";
import Shortcuts from "@/components/Shortcuts";

/**
 * (app)/layout.tsx — layout for the signed-in app pages only:
 * /dashboard, /create, /posts, /calendar, /accounts.
 *
 * The landing page lives in (marketing)/ and does not get this
 * layout, so it has no sidebar. That is the whole point of
 * route groups: same URL structure, different wrapping.
 */
export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col md:flex-row">
      <Sidebar />
      {/* pb-28: extra room at the bottom so the floating Chat
          button (bottom-right, on every page) never covers the
          last card or its Delete button. */}
      <main className="min-w-0 flex-1 px-5 pb-28 pt-8 sm:px-8">{children}</main>
      {/* Keyboard shortcuts (C / D / P / ?) on every app page. */}
      <Shortcuts />
    </div>
  );
}
