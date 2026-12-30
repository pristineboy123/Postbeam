export const instant = false;

import { Suspense } from "react";
import { ConnectInner } from "./ConnectClient";

export default async function ConnectPage({ params }: { params: Promise<{ partner: string }> }) {
  const { partner } = await params;
  return (
    <Suspense>
      <ConnectInner partnerId={partner} />
    </Suspense>
  );
}
