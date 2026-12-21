/**
 * icons.tsx — Postbeam's professional line icons.
 *
 * Clean stroke SVGs in the Lucide style, drawn inline so we need
 * no extra dependency. Every icon is the same size (20px), uses
 * `currentColor` (so it inherits the link's text colour — grey
 * normally, accent when active/hovered), a 2px stroke and
 * rounded line caps/joins for a consistent, polished look.
 *
 * Usage:  import { DashboardIcon } from "@/components/icons";
 *         <DashboardIcon />
 *         <DashboardIcon className="h-5 w-5" />  (size override)
 */

import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement>;

/** Shared SVG shell so every icon looks like part of one set. */
function Base({ children, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      {...props}
    >
      {children}
    </svg>
  );
}

/** Dashboard — layout grid. */
export function DashboardIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect width="7" height="9" x="3" y="3" rx="1" />
      <rect width="7" height="5" x="14" y="3" rx="1" />
      <rect width="7" height="9" x="14" y="12" rx="1" />
      <rect width="7" height="5" x="3" y="16" rx="1" />
    </Base>
  );
}

/** Create post — plus in a circle. */
export function CreatePostIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h8" />
      <path d="M12 8v8" />
    </Base>
  );
}

/** Posts — stacked layers. */
export function PostsIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </Base>
  );
}

/** Calendar. */
export function CalendarIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
    </Base>
  );
}

/** Analytics — bar chart. */
export function AnalyticsIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <path d="M7 16v-5" />
      <path d="M12 16V8" />
      <path d="M17 16v-8" />
    </Base>
  );
}

/** Accounts — people / connected accounts. */
export function AccountsIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Base>
  );
}

/** Billing & plans — credit card. */
export function BillingIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect width="20" height="14" x="2" y="5" rx="2" />
      <line x1="2" x2="22" y1="10" y2="10" />
    </Base>
  );
}

/** Profile — user in a circle. */
export function ProfileIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="10" r="3" />
      <path d="M7 20.66a6 6 0 0 1 10 0" />
    </Base>
  );
}

/** Admin — shield (owner panel). */
export function AdminIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </Base>
  );
}

/** Support — life buoy. */
export function SupportIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m4.93 4.93 4.24 4.24" />
      <path d="m14.83 9.17 4.24-4.24" />
      <path d="m14.83 14.83 4.24 4.24" />
      <path d="m9.17 14.83-4.24 4.24" />
      <circle cx="12" cy="12" r="4" />
    </Base>
  );
}
