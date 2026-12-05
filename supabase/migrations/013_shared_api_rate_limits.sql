-- 013_shared_api_rate_limits.sql
-- Shared, atomic rate limiting for Vercel Serverless instances.
BEGIN;

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket TEXT NOT NULL,
  subject_hash TEXT NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (bucket, subject_hash)
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window
  ON public.api_rate_limits(window_started_at);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_bucket TEXT,
  p_subject_hash TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_started_at TIMESTAMPTZ;
  v_count INTEGER;
  v_retry_after INTEGER;
  v_reset BOOLEAN;
BEGIN
  IF p_bucket IS NULL OR length(p_bucket) NOT BETWEEN 1 AND 64
     OR p_subject_hash IS NULL OR p_subject_hash !~ '^[0-9a-f]{64}$'
     OR p_limit NOT BETWEEN 1 AND 1000
     OR p_window_seconds NOT BETWEEN 1 AND 86400 THEN
    RAISE EXCEPTION 'OZ_INVALID_RATE_LIMIT_ARGUMENTS';
  END IF;

  INSERT INTO public.api_rate_limits(bucket, subject_hash, window_started_at, request_count)
  VALUES (p_bucket, p_subject_hash, now(), 1)
  ON CONFLICT (bucket, subject_hash) DO UPDATE
  SET
    window_started_at = CASE
      WHEN public.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      THEN now()
      ELSE public.api_rate_limits.window_started_at
    END,
    request_count = CASE
      WHEN public.api_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      THEN 1
      ELSE public.api_rate_limits.request_count + 1
    END
  RETURNING window_started_at, request_count
  INTO v_started_at, v_count;

  v_reset := v_started_at > now() - make_interval(secs => p_window_seconds);
  v_retry_after := greatest(1, ceil(extract(epoch FROM (v_started_at + make_interval(secs => p_window_seconds) - now())))::INTEGER);

  -- Opportunistic bounded cleanup; the index keeps this inexpensive.
  DELETE FROM public.api_rate_limits
  WHERE window_started_at < now() - interval '1 day';

  RETURN jsonb_build_object(
    'allowed', v_count <= p_limit,
    'retry_after_seconds', CASE WHEN v_count <= p_limit THEN 0 ELSE v_retry_after END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(TEXT, TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(TEXT, TEXT, INTEGER, INTEGER)
  TO service_role;

COMMIT;
