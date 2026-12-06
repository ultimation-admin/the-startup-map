import "server-only";
import { fetchListings, fetchUserListings, type ListingSearchFilters } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";

export class ForbiddenDataAccessError extends Error {
  constructor(message = "You do not have access to this resource.") {
    super(message);
    this.name = "ForbiddenDataAccessError";
  }
}

export async function listDirectoryData(input: {
  actorId: string | null;
  ownerId?: string;
  filters: ListingSearchFilters;
}) {
  if (!input.ownerId) return fetchListings(input.filters);

  if (input.ownerId !== input.actorId) {
    if (!input.actorId || !(await isAuthorizedAdmin())) {
      throw new ForbiddenDataAccessError("You can only view your own private listings.");
    }
  }

  return {
    listings: await fetchUserListings(input.ownerId),
    hasMore: false,
    nextCursor: null,
  };
}
