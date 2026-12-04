-- Private contact e-mail of a link's author.
-- Kept out of `links` on purpose: it is never part of the public data nor of any hash.
-- The web app role can only INSERT here (no SELECT grant), so no route, export or
-- live event can ever leak it. Only the owner role can read it (e.g. psql).
CREATE TABLE link_contacts (
  position   bigint PRIMARY KEY REFERENCES links(position),
  email      text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
  created_at timestamptz(3) NOT NULL DEFAULT now()
);

CREATE TRIGGER contacts_no_update   BEFORE UPDATE ON link_contacts FOR EACH ROW EXECUTE FUNCTION tbc_reject_update();
CREATE TRIGGER contacts_no_delete   BEFORE DELETE ON link_contacts FOR EACH ROW EXECUTE FUNCTION tbc_reject_delete();
CREATE TRIGGER contacts_no_truncate BEFORE TRUNCATE ON link_contacts FOR EACH STATEMENT EXECUTE FUNCTION tbc_reject_delete();
