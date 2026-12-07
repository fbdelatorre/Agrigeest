BEGIN;
-- A client-generated primary key lets a retried creation recover its own row.
-- This grants no update of IDs and leaves tenant RLS and geometry guards intact.
GRANT INSERT (id) ON public.precision_zones TO authenticated;
COMMIT;
