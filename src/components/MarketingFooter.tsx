
import Image from "next/image";
import Link from "next/link";
import CopyrightLine from "@/components/CopyrightLine";
import PlatformIcon from "@/components/PlatformIcon";
import { PLATFORMS } from "@/lib/types";

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: { label: string; href: string }[];
}) {
  return (
    <nav aria-label={title}>
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
        {title}
      </h3>
      <ul className="mt-3 space-y-2.5 text-sm">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              className="text-zinc-500 transition hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function MarketingFooter() {
  return (
    <footer className="mt-20 border-t border-zinc-900/10 pt-12 dark:border-white/10">
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <Image
              src="/postbeam-logo.jpg"
              alt="Postbeam logo"
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-zinc-900/10 dark:ring-white/15"
            />
            <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
              Postbeam
            </span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            Beam your videos to every platform — one upload, scheduled or
            posted instantly.
          </p>
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
            Support:{" "}
            <a
              href="mailto:postbeamhq@gmail.com"
              className="font-medium text-red-600 underline decoration-red-500/50 underline-offset-4 hover:text-red-500 dark:text-red-400"
            >
              postbeamhq@gmail.com
            </a>
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {PLATFORMS.map((platform) => (
              <a
                key={platform.id}
                href="#"
                aria-label={`Postbeam on ${platform.name} (coming soon)`}
                title={`Postbeam on ${platform.name} — coming soon`}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-900/10 bg-white/60 transition hover:border-red-500/40 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
              >
                <PlatformIcon id={platform.id} size={20} />
              </a>
            ))}
          </div>
        </div>

        <FooterColumn
          title="Product"
          links={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Create a post", href: "/create" },
            { label: "Calendar", href: "/calendar" },
            { label: "Pricing & billing", href: "/billing" },
            { label: "Status", href: "/status" },
          ]}
        />
        <FooterColumn
          title="Company"
          links={[
            { label: "Changelog", href: "/changelog" },
            { label: "Developers", href: "/developers" },
            { label: "Contact", href: "/contact" },
            { label: "Support", href: "/support" },
            { label: "Status", href: "/status" },
          ]}
        />
        <FooterColumn
          title="Legal"
          links={[
            { label: "Privacy policy", href: "/privacy" },
            { label: "Terms of service", href: "/terms" },
            { label: "Refund policy", href: "/refunds" },
            { label: "Security", href: "/security" },
          ]}
        />
      </div>

      <div className="mt-12 flex flex-col items-center justify-between gap-2 border-t border-zinc-900/10 pt-6 text-sm text-zinc-500 dark:border-white/10 dark:text-zinc-500 sm:flex-row">
        <p>Postbeam — built by Pristine</p>
        <p>YouTube, TikTok, Instagram &amp; Facebook · X &amp; Snapchat coming soon</p>
      </div>
      <CopyrightLine className="pb-2 pt-6" />
    </footer>
  );
}
