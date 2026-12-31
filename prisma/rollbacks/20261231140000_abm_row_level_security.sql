-- Rolls back 20261231140000_abm_row_level_security: drops the app policy and turns row-level
-- security off on every table in the abm schema, then removes its _prisma_migrations row.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'abm' LOOP
    EXECUTE format('DROP POLICY IF EXISTS abm_app_all ON abm.%I', t.tablename);
    EXECUTE format('ALTER TABLE abm.%I DISABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
DELETE FROM abm."_prisma_migrations" WHERE migration_name = '20261231140000_abm_row_level_security';
