-- Row-level security on every table in the abm schema. The app's own role (abm_app) keeps full
-- access through a policy (it does not own every table); table owners and roles with BYPASSRLS
-- are unaffected; every other role, including Supabase's public API roles, gets no rows.
DO $$
DECLARE t record;
DECLARE has_app boolean := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'abm_app');
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'abm' LOOP
    EXECUTE format('ALTER TABLE abm.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    IF has_app AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'abm' AND tablename = t.tablename AND policyname = 'abm_app_all') THEN
      EXECUTE format('CREATE POLICY abm_app_all ON abm.%I FOR ALL TO abm_app USING (true) WITH CHECK (true)', t.tablename);
    END IF;
  END LOOP;
END $$;
