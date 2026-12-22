"use client";

import Link from "next/link";
import { featureInfo, type FeatureId } from "@/lib/features";
import { planInfo } from "@/lib/plan";

export default function LockedFeature({ feature }: { feature: FeatureId }) {
  const info = featureInfo(feature);
  const required = planInfo(info.minPlan);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 bg-zinc-900/[0.03] p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <p className="text-sm font-medium text-zinc-900 dark:text-white">
        🔒 {info.label}
        <span className="ml-2 text-xs font-normal text-zinc-500">
          {required.name} plan
        </span>
      </p>
      <Link
        href="/billing"
        className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
      >
        Upgrade
      </Link>
    </div>
  );
}
