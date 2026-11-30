-- Permit the private service-matching intake to use the existing guest rate limiter.
-- Preserve all existing submission kinds and historical rate-limit events.
ALTER TABLE private.guest_submission_rate_events
  DROP CONSTRAINT IF EXISTS guest_submission_rate_events_submission_kind_check;

ALTER TABLE private.guest_submission_rate_events
  ADD CONSTRAINT guest_submission_rate_events_submission_kind_check
  CHECK (submission_kind = ANY (ARRAY['property'::text, 'buyer'::text, 'upload'::text, 'service'::text]));
