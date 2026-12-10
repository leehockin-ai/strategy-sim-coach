ALTER TABLE public.engagement_cases ADD COLUMN IF NOT EXISTS readiness jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.engagement_cases.readiness IS 'Reviewer-entered evidence inventory: expected items and per-source completeness notes. Never computed into a rating or outcome.';
NOTIFY pgrst, 'reload schema';