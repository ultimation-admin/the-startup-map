export interface ProfileReadinessFields {
  profile_setup_completed_at?: string | null;
  username?: string | null;
  profile_type?: string | null;
}

/** The single readiness rule used by account gates throughout the app. */
export function isAccountProfileReady(
  profile: ProfileReadinessFields | null | undefined
): profile is ProfileReadinessFields & {
  profile_setup_completed_at: string;
  username: string;
  profile_type: string;
} {
  return Boolean(
    profile?.profile_setup_completed_at &&
    profile.username?.trim() &&
    profile.profile_type
  );
}
