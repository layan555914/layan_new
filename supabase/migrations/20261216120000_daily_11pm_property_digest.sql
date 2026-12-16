-- Replace the weekly all-content email with one daily property digest at 23:00 Africa/Cairo.
-- Supabase pg_cron uses GMT in this project. The function is invoked at both possible
-- UTC hours and sends only when its own Africa/Cairo clock is exactly 23:00 (DST-safe).
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid
    FROM cron.job
    WHERE jobname IN (
      'asyut-aqar-thursday-email-digest',
      'asyut-aqar-daily-property-digest'
    )
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;
END;
$$;

SELECT cron.schedule(
  'asyut-aqar-daily-property-digest',
  '0 20,21 * * *',
  $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'asyutq_weekly_digest_project_url')
             || '/functions/v1/email-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'asyutq_weekly_digest_publishable_key'),
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'asyutq_weekly_digest_publishable_key'),
        'x-asyut-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'asyutq_weekly_digest_cron_token')
      ),
      body := jsonb_build_object('action', 'daily_property_digest'),
      timeout_milliseconds := 120000
    );
  $job$
);
