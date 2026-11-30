-- Price and area are often unknown when a flat is shortlisted, especially one
-- started from a RERA project (RERA publishes neither). Allow both to be
-- filled in later. The range checks still apply whenever a value is given.
alter table public.apartments
  alter column price_cr drop not null,
  alter column sqft drop not null;
