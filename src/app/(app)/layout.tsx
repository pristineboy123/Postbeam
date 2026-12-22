import Sidebar from "@/components/Sidebar";
import Shortcuts from "@/components/Shortcuts";
import MemberGate from "@/components/MemberGate";

export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1400px] flex-col md:flex-row">
      <Sidebar />
      <main className="min-w-0 flex-1 px-5 pb-28 pt-8 sm:px-8"><MemberGate>{children}</MemberGate></main>
      <Shortcuts />
    </div>
  );
}
