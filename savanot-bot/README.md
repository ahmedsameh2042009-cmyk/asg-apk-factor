# savanot-bot — Ahmed's personal WhatsApp bot (Cloudflare Pages Functions)

Deployed build: **b201-study** (the `build:` marker inside `_worker.js`; `/diag` reports it).
Live: https://savanot-bot.pages.dev

## What it is
A single-file Cloudflare Pages Function (`_worker.js`) that serves the WhatsApp Cloud API
webhook and answers in Egyptian Arabic through Gemini, with D1 as the durable store.

## Files
- `_worker.js` — the whole worker (webhook, model chain, tools, storage, admin endpoints).
- `index.html` — placeholder asset required by Pages (only `_worker.js` + `index.html` ship).
- `test/harness.mjs` — offline mock harness: stubs KV + Gemini + Graph and drives the real
  `_worker.js` through synthetic webhooks. Used to verify behaviour without touching production.
- `HANDOFF.md` — dated engineering log of what was built and why.

## Deploy (Pages Direct Upload)
1. Zip exactly `_worker.js` and `index.html` (no extra files: a package with extra files
   reports success but never publishes).
2. Cloudflare dashboard → Workers & Pages → `savanot-bot` → Deployments → Create deployment →
   upload the zip → Save and deploy.
3. Verify the marker: `GET /diag` returns `build`.

## Bindings / env (names only — values live in Cloudflare and the vault)
- KV namespace `BOT_KV` (legacy store; still read as a fallback)
- D1 database `savanot-db` bound as `BOT_DB`
- Workers AI binding `AI`
- Secrets: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `GEMINI_KEY`, `GEMINI_KEY_2`, `CRON_SECRET`,
  `MONITOR_TOKEN`, `SERPAPI`/`cfg:serper`

## Storage model (D1)
See `d1-schema.sql`. Everything lives in one `kv` table (key → JSON string), plus `seen`
for inbound dedupe. Per-user state is one row `st:<phone>`; logs are one row `logs`.

## Auth
- Admin endpoints: header `x-admin-key` (value = `cfg:adminkey` → KV → `CRON_SECRET`).
- `/admin/health`: header `x-monitor-key` (read-only) or `x-admin-key`.
- No credentials are accepted in query strings.

## Durable personal library (build b104-lib1)
- `lib` table in D1 (self-migrating: created on first use, no manual SQL needed).
  One row per thing kept about him: kind = fact | pref | task | note | reminder.
- Bot: "احفظ ان ..." saves, "مكتبتي" lists, "فاكره ..." searches, "امسح ..." + "تأكيد:"
  removes. The model also has a `lib` tool for the same actions in natural phrasing.
  Every remembered fact (`addFact`) is also written to `lib`, so nothing lives only in
  the ephemeral profile.
- Admin (header `x-admin-key`):
  - `GET /admin/lib?phone=&kind=&limit=` — list the library.
  - `GET /admin/export` — full JSON dump: `kv` rows + `lib` + `rtask`. This is the
    backup path; keep a copy off Cloudflare.
  - `POST /admin/restore` — body = the same JSON; upserts kv, lib and rtask.
- `rtask` table (recurring tasks) exists and is exported/restored; the scheduler that
  runs it lands next.

## Recurring tasks (build b105-rtask1)
- `rtask` rows are the schedule; each has `next_at` (epoch ms) so it survives redeploys,
  key rotation and storage moves. Times are Cairo (UTC+2).
- Bot: "كل يوم الساعة 7 الصبح فكرني بالمذاكرة", "كل جمعة الساعة 6 بالليل ...",
  "كل ساعة ..." create one; "مهامي المتكررة" lists them. The model can also emit
  `lib` with action=recur and an explicit rule.
- Execution: `runRTasks()` runs inside `runDue()` on every inbound message and tick.
  A blocked send (WhatsApp 24h window) is logged as `rtask_blocked` and the task is
  rescheduled instead of dropped.
- Both tables are in the export/restore path (`GET /admin/export`, `POST /admin/restore`).

## Scheduler heartbeat (GitHub Actions)
`.github/workflows/savanot-tick.yml` calls `GET /tick` every 15 minutes with the
`x-admin-key` header (repository secret `SAVANOT_ADMIN_KEY`) so `rtask` and reminders
fire on time without waiting for an inbound message. The job fails loudly on any
non-200 so a broken pinger shows up in the Actions tab.
Note: GitHub disables scheduled workflows after 60 days of repository inactivity —
re-enable it from the Actions tab if ticks ever stop. Workflow run history:
https://github.com/ahmedsameh2042009-cmyk/asg-apk-factor/actions/workflows/savanot-tick.yml

## Tick credential (build b106-tick1)
`/tick` accepts `x-tick-key` (Pages env var `TICK_KEY`) as well as the admin key. It is the
only endpoint that accepts it: it can run the scheduler, and cannot read health, export,
or change any setting. Value lives in the Cloudflare env var, the GitHub secret
`SAVANOT_TICK_KEY`, and the vault entry "Savanot tick key" — never in the repo.

## Heartbeat #1 (primary): cron-job.org
Job "savanot tick (every 5 min)" — GET https://savanot-bot.pages.dev/tick every 5 minutes
with header x-tick-key, failure notifications on (fails, recovers after failure, disabled
after too many failures). Console: https://console.cron-job.org/jobs/9156035 (login in the
vault as "cron-job.org (Savanot heartbeat)", user ahmedsameh2042009@gmail.com).
It sends the TICK_KEY_2 credential; the worker accepts both TICK_KEY and TICK_KEY_2 on
/tick only (build b107-tick2).

## Heartbeat #2: GitHub Actions
`.github/workflows/savanot-tick.yml` (see above) uses SAVANOT_TICK_KEY (TICK_KEY) and has
only ever fired by manual dispatch so far — GitHub's scheduler has not run it on its own.

## Health activity (build b108-health1)
`/admin/health` activity block now reads the log from wherever it lives: the D1 `logs` row
first, then the legacy KV `log:sends` / `log:events` / `log:brain` keys. `log_source` says
which one answered. New fields: `answered_last_inbound` (reply timestamp is at or after the
last inbound), `last_inbound_age_s`, `last_reply_age_s`, plus the existing `reply_times_ms`
and `avg_model_ms`. A daily report can therefore say whether the bot answered the last
message and how fast the model was.
The coalescer also normalises `sends`/`events`/`brain` to arrays on load (a row written by an
older build without those fields used to stay empty forever), and `/tick` now runs the
scheduler inside the coalescer so tick-driven logs land in the same row.

## The 24-hour window, handled honestly (build b110-sched1)
- Creation time: if a reminder or the first run of a recurring task is due more than 24h from
  now, the reply says so in plain Arabic — it will try, but a full quiet day means WhatsApp
  refuses the message and it waits for him to write first.
- Refusal time: a refused send is logged (`reminder_*`/`rtask_blocked`), the reminder keeps its
  attempts/lastError and stays scheduled, and a short entry goes to `dfail:<phone>`.
- Next message: the queued refusals are prepended to that reply ("قبل ما نكمل: ...") and then
  cleared, so a failure is never silently swallowed.
- Scheduling also fixed: reminders, nudges and page watchers are written to D1 by the coalescer,
  but `env.BOT_KV.list()` only sees raw KV — so `listKeys()` now lists both. Without that,
  anything scheduled after the D1 migration could sit in D1 and never fire.

## b200 — the task manager (current)

The bot is now a task manager and nothing else on the user path: tasks, reminders of any
horizon, recurring tasks, completion, and the full history behind "when did I last do X".

- `task` table (id, phone, title, kind, due_at, rule, status, done_at, late, late_reason) and
  `thist` (every created / done / reminded / late_delivered event with a timestamp).
- `taskManager()` answers the task domain from the rows before the model is called; the model
  is only reached for ordinary chat, with `plan.tool` forced to `none`.
- Voice notes are transcribed to text first, and replies are always text.
- No 24-hour limit is ever mentioned. A reminder whose send WhatsApp refuses is kept, marked
  late, and delivered at the user's next message, marked as late.
- `/admin/tasks?phone=` returns a phone's rows and history (admin key required).

### Archive

The full-feature build before this (site building, video learning, web search, mail, tickets,
watches) is **not deleted**. It is intact at git tag `savanot-bot-b110-sched1`
(commit `22ce8a7`) and the code paths are still present in `_worker.js`, just unreachable from
the user path. Restore by checking out that tag and redeploying its `_worker.js` + `index.html`.

## b200-agent3 — the tool-calling agent (current)

The understanding layer is no longer a parser. Every inbound message goes to the model with four
real tools and the model decides what to do:

- `save_task(title, when, recurrence...)` - callable many times in one turn, so one message can
  carry four tasks and produce four rows.
- `list_tasks(scope, query)` - today / open / reminders / history / next, answered from D1.
- `complete_task(query)` - marks a task done and writes the history row.
- `schedule_message(text, when)` - a message that is actually sent at an absolute time.

The model's final text is the reply, so a message with no task still gets a normal answer, and a
message with a task plus a question gets both. `runTasks()` sends due rows each tick; a refused
send is kept, marked late, and delivered at the next message.

## KV budget (b200-kv6)

The bot is D1-only now. Measured on the live build: a tick, a query and a chat message each cost
**0 KV operations** (`kv_ops` in the /tick and /simtext responses, `KVSTAT` in the worker).

What used to burn the free KV quota:
- `listKeys()` always ran `env.BOT_KV.list()` even when D1 had already answered, so every sweep
  (reminders, nudges, watches) cost a list op on every tick.
- `d1Del()` returned true even when it deleted no row, so a key that only lived in legacy KV was
  never removed; the tick's `jobidx` read then always found it, and the tick re-called itself
  through `fetch('/tick')` - a self-retry loop that could spend hundreds of ops in minutes.
- the tick read `jobidx` straight from KV on every run.

Now: D1 is the only place these keys live, the tick never calls itself, and a KV write only
happens if a D1 write actually fails.

## b201-study — study layer (2026-12-28)

Same worker, same D1, same tick. Adds pomodoro sessions (`focus` table, `start_focus` /
`stop_focus` tools, completion + break bubbles from runDue), a once-a-day morning summary at
08:30 Cairo, a `stats` tool plus a no-model "احصائياتي" fast path, and `subject` / `priority`
on tasks. The agent persona now speaks like the study bot (صاحب مصري، رد قصير، إيموجي) and
each task-path reply gets a context emoji reaction. Voice notes already reached Gemini; they
now feed these same tools, so a voice note produces tasks and sessions like text.

`test/study-test.mjs` is the offline WhatsApp simulator: real SQLite as D1, KV stub, fake
Graph endpoint, synthetic webhooks + /tick. 36 checks, all green.
