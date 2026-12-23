import { redirect } from "next/navigation";

export const instant = false;

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const { ref } = await searchParams;
  redirect(ref ? `/?ref=${encodeURIComponent(ref)}` : "/");
}
