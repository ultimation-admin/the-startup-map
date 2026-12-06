import { NextRequest } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { isAdminUser } from "./db";

export const STRICT_ADMIN_EMAIL = "ultimation.teams@gmail.com";

export async function isAuthorizedAdmin(req?: NextRequest): Promise<boolean> {
  // Keep the request argument for existing route call sites; Clerk auth is
  // resolved from the server request context rather than caller-controlled data.
  void req;
  try {
    const { userId } = await auth();

    if (userId) {
      const user = await currentUser().catch(() => null);
      const primaryEmail = user?.primaryEmailAddress;
      const email = primaryEmail?.emailAddress?.toLowerCase().trim() || "";
      const isVerified = primaryEmail?.verification?.status === "verified";
      const envAdminEmail = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
      if (isVerified && (email === STRICT_ADMIN_EMAIL || (envAdminEmail && email === envAdminEmail))) return true;
      // Keep database-assigned admin roles usable if Clerk's profile lookup is
      // temporarily unavailable, but never infer privilege from profile email.
      if (await isAdminUser(userId)) {
        return true;
      }
    }
  } catch (err) {
    console.error("Error in isAuthorizedAdmin:", err);
  }

  return false;
}
