import PublicAccountProfile from "@/components/PublicAccountProfile";
import { AppTabPage } from "@/components/AppTabPage";
import { fetchPublicUserProfileByHandle } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PersonSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await fetchPublicUserProfileByHandle("person", slug);
  if (profile) {
    return <PublicAccountProfile profile={profile} />;
  }
  return <AppTabPage tab="explore" />;
}
