-- savanot-db (Cloudflare D1). Verified against sqlite_master on 2026-12-25.
CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS seen (
  id TEXT PRIMARY KEY,   -- WhatsApp message id (wamid...)
  at TEXT                -- ISO timestamp; rows older than 3 days are pruned opportunistically
);

-- Key namespaces inside kv (value is always a JSON/text string):
--   st:<phone>        { profile, hist[], docs[], docRecs{}, rules[], seen[], yt[] }  (per-user state)
--   user:<phone>      legacy profile (migrated into st:)
--   hist:<phone>      legacy history (migrated into st:)
--   didx:<phone>      legacy library index (migrated into st:)
--   rules:<phone>     legacy learned rules (migrated into st:)
--   logs              { day, used, sends[], events[], brain[] }  (all logs in one row)
--   site:<id>         { html, title, theme, checks, fails, at, phone }  served at /s/<id>
--   rem:<id>          reminder records
--   w:<id> / wl:<phone>  page watchers
--   cfg:<name>        config + secrets (model, serper, key2, adminkey, monitorkey, bridgeurl)
--   pending:<phone>   a destructive action waiting for explicit confirmation
