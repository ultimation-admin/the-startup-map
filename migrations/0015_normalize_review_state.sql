-- Older listing creation paths used "approved" while the canonical state is
-- "verified". Normalize existing rows before all readers filter on the
-- canonical value.
UPDATE listings
SET review_state = 'verified'
WHERE review_state = 'approved';
