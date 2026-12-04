-- THE BIGGEST CHAIN — initial schema.
-- The chain is append-only: links can never be updated (except status and
-- reports_count) nor deleted. These guards apply to every role, owner included.

CREATE TYPE link_kind   AS ENUM ('text', 'image', 'code', 'audio');
CREATE TYPE author_kind AS ENUM ('human', 'agent');
CREATE TYPE link_status AS ENUM ('visible', 'hidden');

-- Single row holding the head of the chain. Locking it serializes appends.
CREATE TABLE chain_state (
  id            smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  head_position bigint   NOT NULL DEFAULT 0,
  head_hash     char(64) NOT NULL DEFAULT repeat('0', 64),
  updated_at    timestamptz(3) NOT NULL DEFAULT now()
);
INSERT INTO chain_state (id) VALUES (1);

CREATE TABLE batons (
  id               bigserial PRIMARY KEY,
  code             text   NOT NULL UNIQUE,
  origin_position  bigint NOT NULL,
  used_by_position bigint,
  opened_count     integer NOT NULL DEFAULT 0,
  created_at       timestamptz(3) NOT NULL DEFAULT now(),
  used_at          timestamptz(3)
);

CREATE TABLE links (
  position      bigint PRIMARY KEY CHECK (position > 0),
  kind          link_kind NOT NULL,
  text          text,
  code          text,
  code_lang     text,
  media_sha256  char(64),
  media_mime    text,
  media_meta    jsonb,
  author_name   text,
  author_url    text,
  author_kind   author_kind NOT NULL,
  agent_model   text,
  via_baton_id  bigint REFERENCES batons(id),
  locale        text,
  content_hash  char(64) NOT NULL,
  prev_hash     char(64) NOT NULL,
  hash          char(64) NOT NULL UNIQUE,
  status        link_status NOT NULL DEFAULT 'visible',
  reports_count integer NOT NULL DEFAULT 0,
  ip_hash       text,
  created_at    timestamptz(3) NOT NULL
);

ALTER TABLE batons
  ADD CONSTRAINT batons_origin_fk FOREIGN KEY (origin_position) REFERENCES links(position);
CREATE INDEX batons_origin_idx ON batons (origin_position);
CREATE INDEX links_baton_idx ON links (via_baton_id);

CREATE TABLE reports (
  id         bigserial PRIMARY KEY,
  position   bigint NOT NULL REFERENCES links(position),
  ip_hash    text   NOT NULL,
  reason     text,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  UNIQUE (position, ip_hash)
);

CREATE TABLE moderation_log (
  id         bigserial PRIMARY KEY,
  position   bigint NOT NULL REFERENCES links(position),
  action     text   NOT NULL CHECK (action IN ('hide', 'unhide')),
  source     text   NOT NULL CHECK (source IN ('reports', 'admin')),
  reason     text,
  created_at timestamptz(3) NOT NULL DEFAULT now()
);

CREATE TABLE rate_limits (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- ───────────────────────── Guards ─────────────────────────

CREATE FUNCTION tbc_reject_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'THE BIGGEST CHAIN: table % is append-only (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'P0001';
END $$;

CREATE FUNCTION tbc_reject_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'THE BIGGEST CHAIN: table % is append-only (UPDATE refused)', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END $$;

-- links: on insert, must extend the current head with the right prev_hash.
CREATE FUNCTION tbc_links_guard_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st chain_state%ROWTYPE;
BEGIN
  SELECT * INTO st FROM chain_state WHERE id = 1;
  IF NEW.position <> st.head_position + 1 THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: link #% must be #% (next after head)', NEW.position, st.head_position + 1
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW.prev_hash <> st.head_hash THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: prev_hash of link #% does not match head hash', NEW.position
      USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'visible' OR NEW.reports_count <> 0 THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: a new link starts visible with zero reports'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- links: only status and reports_count may ever change.
CREATE FUNCTION tbc_links_guard_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'status' - 'reports_count') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'reports_count') THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: link #% is immutable (only status may change)', OLD.position
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- batons: only usage bookkeeping may change; a baton is used at most once.
CREATE FUNCTION tbc_batons_guard_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'used_by_position' - 'used_at' - 'opened_count')
     IS DISTINCT FROM (to_jsonb(OLD) - 'used_by_position' - 'used_at' - 'opened_count') THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: baton % is immutable', OLD.code USING ERRCODE = 'P0001';
  END IF;
  IF OLD.used_by_position IS NOT NULL AND
     (NEW.used_by_position IS DISTINCT FROM OLD.used_by_position OR NEW.used_at IS DISTINCT FROM OLD.used_at) THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: baton % was already passed on', OLD.code USING ERRCODE = 'P0001';
  END IF;
  IF NEW.opened_count < OLD.opened_count THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: opened_count only grows' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

-- chain_state: the head only moves forward one link at a time, to an existing link.
CREATE FUNCTION tbc_state_guard_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  h char(64);
BEGIN
  IF NEW.head_position <> OLD.head_position + 1 THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: head can only advance by one' USING ERRCODE = 'P0001';
  END IF;
  SELECT hash INTO h FROM links WHERE position = NEW.head_position;
  IF h IS NULL OR h <> NEW.head_hash THEN
    RAISE EXCEPTION 'THE BIGGEST CHAIN: head hash must match link #%', NEW.head_position USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER links_guard_insert BEFORE INSERT ON links FOR EACH ROW EXECUTE FUNCTION tbc_links_guard_insert();
CREATE TRIGGER links_guard_update BEFORE UPDATE ON links FOR EACH ROW EXECUTE FUNCTION tbc_links_guard_update();
CREATE TRIGGER links_no_delete    BEFORE DELETE ON links FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER links_no_truncate  BEFORE TRUNCATE ON links FOR EACH STATEMENT EXECUTE FUNCTION tbc_reject_delete();

CREATE TRIGGER batons_guard_update BEFORE UPDATE ON batons FOR EACH ROW EXECUTE FUNCTION tbc_batons_guard_update();
CREATE TRIGGER batons_no_delete    BEFORE DELETE ON batons FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER batons_no_truncate  BEFORE TRUNCATE ON batons FOR EACH STATEMENT EXECUTE FUNCTION tbc_reject_delete();

CREATE TRIGGER state_guard_update BEFORE UPDATE ON chain_state FOR EACH ROW EXECUTE FUNCTION tbc_state_guard_update();
CREATE TRIGGER state_no_delete    BEFORE DELETE ON chain_state FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER state_no_truncate  BEFORE TRUNCATE ON chain_state FOR EACH STATEMENT EXECUTE FUNCTION tbc_reject_delete();

CREATE TRIGGER reports_no_update   BEFORE UPDATE ON reports FOR EACH ROW EXECUTE FUNCTION tbc_reject_update();
CREATE TRIGGER reports_no_delete   BEFORE DELETE ON reports FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER modlog_no_update    BEFORE UPDATE ON moderation_log FOR EACH ROW EXECUTE FUNCTION tbc_reject_update();
CREATE TRIGGER modlog_no_delete    BEFORE DELETE ON moderation_log FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER modlog_no_truncate  BEFORE TRUNCATE ON moderation_log FOR EACH STATEMENT EXECUTE FUNCTION tbc_reject_delete();
