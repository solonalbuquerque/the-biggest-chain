-- The web app may hide a link (reports) but never un-hide it, and reports only grow.
-- Un-hiding is an administrative act done with the owner role (scripts/hide.mjs).
CREATE OR REPLACE FUNCTION tbc_links_guard_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'reports_count') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'reports_count') THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: link #% is immutable (only status may change)', OLD.position
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW.reports_count < OLD.reports_count THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: reports_count only grows' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status = 'hidden' AND NEW.status = 'visible' AND current_user = 'chain_app' THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: only an administrator can un-hide link #%', OLD.position
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
