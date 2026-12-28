import { PWA_ICONS } from "@/lib/pwaIcons";

// Serves the dedicated v2 PWA icons as real PNGs at fresh URLs
// (/icons/icon-maskable-512-v2.png etc.) so Samsung/Android fetch
// new icons for the OS launch splash instead of the cached
// white-framed shortcut icon.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const base64 = PWA_ICONS[name];
  if (!base64) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
