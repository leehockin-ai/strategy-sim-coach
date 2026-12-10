CREATE TABLE public.engagement_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 160),
  candidate_ref text NOT NULL DEFAULT '' CHECK (length(candidate_ref) <= 160),
  data_basis text NOT NULL CHECK (data_basis IN ('synthetic','real')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  admin_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.engagement_cases TO authenticated;
GRANT ALL ON public.engagement_cases TO service_role;
ALTER TABLE public.engagement_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_cases_read ON public.engagement_cases FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY engagement_cases_insert ON public.engagement_cases FOR INSERT TO authenticated
  WITH CHECK (created_by = (select auth.uid()) AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin'))));
CREATE POLICY engagement_cases_update ON public.engagement_cases FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));

CREATE FUNCTION public.engagement_cases_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.data_basis IS DISTINCT FROM OLD.data_basis OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Case identity and data basis are immutable';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER engagement_cases_guard BEFORE UPDATE ON public.engagement_cases
  FOR EACH ROW EXECUTE FUNCTION public.engagement_cases_guard();

CREATE TABLE public.engagement_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.engagement_cases(id),
  basis text NOT NULL CHECK (basis IN ('synthetic','real')),
  statement text NOT NULL CHECK (length(statement) BETWEEN 1 AND 2000),
  attested_by uuid NOT NULL DEFAULT auth.uid(),
  attested_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX engagement_authorizations_case_idx ON public.engagement_authorizations(case_id);
GRANT SELECT, INSERT ON public.engagement_authorizations TO authenticated;
GRANT ALL ON public.engagement_authorizations TO service_role;
ALTER TABLE public.engagement_authorizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_authorizations_read ON public.engagement_authorizations FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY engagement_authorizations_insert ON public.engagement_authorizations FOR INSERT TO authenticated
  WITH CHECK (attested_by = (select auth.uid()) AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')))
    AND EXISTS (SELECT 1 FROM public.engagement_cases c WHERE c.id = case_id AND c.data_basis = basis));

CREATE TABLE public.engagement_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.engagement_cases(id),
  seq integer NOT NULL CHECK (seq > 0),
  parent_id uuid REFERENCES public.engagement_evidence(id),
  kind text NOT NULL CHECK (kind IN ('file','archive','pasted_text')),
  source_class text NOT NULL CHECK (source_class IN ('session_record','correspondence','client_feedback','coach_self_report','team_artifact','other')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
  format text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes >= 0),
  sha256 text NOT NULL,
  storage_path text,
  extraction_status text NOT NULL CHECK (extraction_status IN ('extracted','needs_text','unsupported','error','container')),
  extraction_note text NOT NULL DEFAULT '',
  truncated boolean NOT NULL DEFAULT false,
  segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  excluded_at timestamptz,
  excluded_reason text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (case_id, seq)
);
CREATE INDEX engagement_evidence_case_idx ON public.engagement_evidence(case_id);
GRANT SELECT, INSERT, UPDATE ON public.engagement_evidence TO authenticated;
GRANT ALL ON public.engagement_evidence TO service_role;
ALTER TABLE public.engagement_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_evidence_read ON public.engagement_evidence FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY engagement_evidence_insert ON public.engagement_evidence FOR INSERT TO authenticated
  WITH CHECK (created_by = (select auth.uid()) AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin'))));
CREATE POLICY engagement_evidence_update ON public.engagement_evidence FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));

-- Evidence content is append-only; only the exclusion marker may change.
CREATE FUNCTION public.engagement_evidence_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF (to_jsonb(NEW) - 'excluded_at' - 'excluded_reason') IS DISTINCT FROM (to_jsonb(OLD) - 'excluded_at' - 'excluded_reason') THEN
    RAISE EXCEPTION 'Evidence is append-only; only exclusion can change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER engagement_evidence_guard BEFORE UPDATE ON public.engagement_evidence
  FOR EACH ROW EXECUTE FUNCTION public.engagement_evidence_guard();

CREATE TABLE public.engagement_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.engagement_cases(id),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  evidence_ids uuid[] NOT NULL DEFAULT '{}',
  rubric_version text NOT NULL,
  methodology_version text NOT NULL,
  threshold_status text NOT NULL,
  model text NOT NULL,
  coverage jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  guard_report jsonb,
  error text,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (case_id, version)
);
GRANT SELECT, INSERT, UPDATE ON public.engagement_assessments TO authenticated;
GRANT ALL ON public.engagement_assessments TO service_role;
ALTER TABLE public.engagement_assessments ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_assessments_read ON public.engagement_assessments FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY engagement_assessments_insert ON public.engagement_assessments FOR INSERT TO authenticated
  WITH CHECK (created_by = (select auth.uid()) AND status = 'running' AND result IS NULL
    AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')))
    AND EXISTS (SELECT 1 FROM public.engagement_authorizations a WHERE a.case_id = engagement_assessments.case_id));
CREATE POLICY engagement_assessments_update ON public.engagement_assessments FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')))
  WITH CHECK ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));

-- A run may only be settled once: running -> completed | failed. Finished AI output is immutable.
CREATE FUNCTION public.engagement_assessments_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF OLD.status <> 'running' THEN RAISE EXCEPTION 'A finished assessment version is immutable'; END IF;
  IF NEW.status NOT IN ('completed','failed') OR NEW.id IS DISTINCT FROM OLD.id OR NEW.case_id IS DISTINCT FROM OLD.case_id
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.evidence_ids IS DISTINCT FROM OLD.evidence_ids
     OR NEW.rubric_version IS DISTINCT FROM OLD.rubric_version OR NEW.methodology_version IS DISTINCT FROM OLD.methodology_version
     OR NEW.threshold_status IS DISTINCT FROM OLD.threshold_status OR NEW.model IS DISTINCT FROM OLD.model
     OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only the outcome of a running assessment can be recorded';
  END IF;
  NEW.completed_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER engagement_assessments_guard BEFORE UPDATE ON public.engagement_assessments
  FOR EACH ROW EXECUTE FUNCTION public.engagement_assessments_guard();

CREATE TABLE public.engagement_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.engagement_cases(id),
  assessment_id uuid REFERENCES public.engagement_assessments(id),
  decision text NOT NULL CHECK (decision IN ('in_progress','approve','revise','request_evidence')),
  overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  flag_resolutions jsonb NOT NULL DEFAULT '{}'::jsonb,
  candidate_feedback text NOT NULL DEFAULT '',
  reviewer_note text NOT NULL DEFAULT '',
  evidence_request text NOT NULL DEFAULT '',
  signed_off boolean NOT NULL DEFAULT false,
  admin_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewer_name text NOT NULL DEFAULT '',
  reviewer_id uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT signed_off OR (decision = 'approve' AND length(reviewer_name) > 0))
);
CREATE INDEX engagement_reviews_case_idx ON public.engagement_reviews(case_id, created_at);
GRANT SELECT, INSERT ON public.engagement_reviews TO authenticated;
GRANT ALL ON public.engagement_reviews TO service_role;
ALTER TABLE public.engagement_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_reviews_read ON public.engagement_reviews FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY engagement_reviews_insert ON public.engagement_reviews FOR INSERT TO authenticated
  WITH CHECK (reviewer_id = (select auth.uid()) AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin'))));

-- Private originals: reviewer/admin read and add only; no update or delete from the app.
CREATE POLICY engagement_evidence_objects_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'engagement-evidence' AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin'))));
CREATE POLICY engagement_evidence_objects_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'engagement-evidence' AND ((select public.has_role((select auth.uid()),'reviewer')) OR (select public.has_role((select auth.uid()),'admin'))));

-- Capability probe: reports whether the private (non-public) store exists so the app can fail closed.
CREATE FUNCTION public.engagement_assessment_capability() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public, storage AS $$
  SELECT jsonb_build_object('schema', 1, 'private_storage',
    EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'engagement-evidence' AND b.public = false))
$$;
REVOKE ALL ON FUNCTION public.engagement_assessment_capability() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.engagement_assessment_capability() TO authenticated, service_role;