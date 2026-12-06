import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved)) {
    if (typeof value === "string" && value) params.set(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) {
        if (item) params.append(key, item);
      }
    }
  }
  const qs = params.toString();
  redirect(qs ? `/explore?${qs}` : "/explore");
}
