# Savanot / ASG WhatsApp bot — handoff

## Live pieces (all under Ahmed's Cloudflare account, no card)
- Cloudflare account id: 37ba87987f2250a8905ac1b6c6d7ccfe (login ahmedsameh2042009@gmail.com; password reset done, stored in vault entry "Cloudflare - Savanot WhatsApp bot account", copy link request_Y6S2A3ZY7QY4NCWJZBN7B46KJMZBXWKO)
- Bot: Pages project `savanot-bot`, Direct Upload, advanced mode `_worker.js`
  - URL: https://savanot-bot.pages.dev
  - code source here: _worker.js (site/ is the upload dir, site.zip the artifact)
- KV namespace `savanot-bot-kv` (id aa8e6e31a17a49908a3bf3e7c3ecb1c7) bound as BOT_KV
- Workers AI bound as AI
- Secret WHATSAPP_TOKEN (saved from vault entry "WhatsApp Cloud API token (Savanot bot)")
- Vars: PHONE_NUMBER_ID=1537435856119683, VERIFY_TOKEN=svn_2fc9315273da61392cb42482, PUBLIC_URL=https://savanot-bot.pages.dev, CRON_SECRET=d175cf98336c72ad45f6, GEMINI_MODEL=gemini-2.5-flash
- Also exists: Worker `savanot-wa` (hello world, intended as the 1-minute cron ticker calling /tick?key=CRON_SECRET)

## Meta side
- app "Savanot" id 4694909184100665, WABA 1087566087701458, test number +1 555 656-6282, phone number id 1537435856119683
- Webhook to set by Ahmed: callback https://savanot-bot.pages.dev/ , verify token svn_2fc9315273da61392cb42482 , subscribe field "messages"

## Verified working (through the live deployment)
- GET webhook verification (challenge echoed, wrong token 403)
- Inbound message -> model reply -> per-user KV write (hist:/user: keyed by wa_id)

## Open problems
1. Sending on WhatsApp fails: Graph error 190 Authentication Error from /selftest. Token likely truncated when typed into the Cloudflare secret field, or invalid. Fix: re-save token via vault link request_72GXS5A6UR22L44GI4L4HQRPJCXAUDNH, re-add the WHATSAPP_TOKEN secret (delete row, add again, pause after vault fill so the React state commits), then create a new deployment (Direct Upload -> upload site.zip -> Save and deploy).
2. Reminders need the minute ticker: Worker savanot-wa with cron "* * * * *" and env TICK_URL + CRON_SECRET, code: fetch(`${TICK_URL}/tick?key=${CRON_SECRET}`).
3. GEMINI_KEY not set: bot currently uses Workers AI llama-3.3-70b. Adding the vault "Gemini API key" needs an approval tap (item is limited to google.com) - fill it into a new Pages secret.
4. Then verify each tool end to end through the real API (image understanding, image gen, search, YouTube, PDF, reactions, reminders).

## Cloudflare browser-editor notes (for whoever repeats this)
- Quick Edit Monaco ignores synthetic paste/execCommand; real CDP keystrokes work but ~1400 chars times out (30s cap). Typing 20KB is impractical.
- Working path: Pages Direct Upload with a zip via cloud_browser upload-file on the hidden input[type=file] behind the "file" button.

## Update after the token fix (Dec 24, ~5:10 AM)
- WHATSAPP_TOKEN saved properly (secret, 292 chars). The earlier failure was that the secret had never saved (blank second row blocked Save); the UI needs: Add -> set Type=Secret -> type the name with keystrokes -> vault fill the value -> delete any extra blank rows -> Save -> then a NEW deployment.
- VERIFIED end to end through the real API:
  - /selftest returned a real wamid -> send path works.
  - text message -> Egyptian Arabic reply, ASG identity, stored in KV.
  - "صورة: ..." -> image generated on Workers AI, uploaded, sent (history shows [صورة]).
  - "بحث: ..." -> Bing search + composed answer (returned a real USD/EGP rate).
  - "pdf: ..." -> document delivered; Microlink's free PDF quota is exhausted (429 ERATE), so the code now falls back to sending a .txt document. PDF still needs a real converter.
- /diag?key=<CRON_SECRET>[&user=<wa_id>] returns token length, binding presence and the stored history - useful for testing without the dashboard.
- STILL OPEN: reminders need a minute ticker. Worker savanot-wa exists but its editor could not be driven (Monaco Select All is unreliable in this browser). Options: type the ticker into savanot-wa via a different route, or create the ticker as a Worker from a template with a scheduled handler, then add cron "* * * * *" and vars TICK_URL=https://savanot-bot.pages.dev and CRON_SECRET.
  Ticker code:
    export default { async scheduled(e, env, ctx) { ctx.waitUntil(fetch(env.TICK_URL + '/tick?key=' + env.CRON_SECRET)); }, async fetch() { return new Response('ticker'); } };

## Root cause of "no reply" (Dec 24, 06:17)
- The WhatsApp token EXPIRED at 06:00 Cairo (23-Dec 20:00 PST). Both send and WABA queries return code 190 "Session has expired".
- Meta returns a wamid even when it will not deliver (free-form messages outside the 24h window), so an accepted send is not proof of delivery.
- Fix in progress: System User token from business.facebook.com (never expires). Vault link request_UAJRJTRBZTGMKULYEWRN2EDW76RNI5HK.
- After saving the token: update the WHATSAPP_TOKEN secret (Add -> Secret -> keystrokes name -> vault fill value -> delete extra blank rows -> Save), then new deployment (Direct Upload site.zip -> Save and deploy).
- Then check /subscribe?key=CRON_SECRET (lists subscribed_apps; add &do=1 to POST the subscription). If the WABA is not subscribed to the app, webhooks never fire.
- /diag?key=CRON_SECRET now returns: tokenLen, bindings, hist, events (last 12 webhook events incl. delivery statuses with error codes), sends (last 8 send failures).

## 2026-12-24 06:38 — permanent token in, round trip verified
- Secret WHATSAPP_TOKEN on Pages project savanot-bot = System User token (from vault "WhatsApp Cloud API token (Savanot bot)"). Deployed from site.zip (build at 06:17). Deploy path that works: dash -> pages/view/savanot-bot/deployments/new -> click button "file" -> cloud_browser upload-file --ref=<ref of that button> --file-path /workspace/savanot-bot/site.zip -> click "Save and deploy".
- Cloudflare Pages variable dialog gotcha: deleting the old Secret row is NOT saved until you press Save with no dialog open. Adding a new row with the same name before that fails with "Another variable with this name already exists in this worker."
- Verified: /diag tokenLen=205 (token starts "EAB", not "EAA" - startsEAA check is a red herring), /selftest returns wamid with no error, /subscribe sub success true, synthetic POST to / with a message from 201208875054 -> Arabic reply stored in hist + Meta status webhook "delivered".
- Note: KV log:events was empty before that test (no record of his 06:14 message); log:events/log:sends use expirationTtl 86400.
- No GEMINI_KEY secret in the project: replies are produced by Workers AI (env.AI). Gemini needs a Secret named GEMINI_KEY.
- Known bug in hist: image-generation replies were stored as "[object Object]" instead of the caption.

## Reminder ticker (still not deployed)
- Worker savanot-wa exists (Hello World code). Needs: code = export default { async scheduled(e, env, ctx){ ctx.waitUntil(fetch(env.TICK_URL + '/tick?key=' + env.CRON_SECRET)); }, async fetch(){ return new Response('ticker'); } }; vars TICK_URL=https://savanot-bot.pages.dev, CRON_SECRET=d175cf98336c72ad45f6; cron trigger * * * * *.
- Dashboard quick-edit editor is VS Code web inside iframe A97.../quick-edit-workers.devprod.cloudflare.dev: no global monaco, only an ime-text-area, so scripted code entry failed.
- API-token route attempted: profile/api-tokens -> Create token -> "Edit Cloudflare Workers" template lands on the custom builder, whose first policy is zone-scoped ("Specific zone", resource-type options only All zones / All zones from an account / Specific zone) and does not offer Workers Scripts at account scope in that shape. No token was created; abandoned for time. Next try: delete that zone policy and add a policy with resource type "All zones from an account" or check for an Account resource-type option, then Workers Scripts:Edit + Account Settings:Read, create, and deploy the worker with PUT /accounts/<id>/workers/scripts/savanot-wa and PUT .../schedules.

## 2026-12-24 06:48 — Gemini brain + style + read receipts (deployed)
- GEMINI_KEY secret added to Pages project (from vault "Gemini API key (Savanot bot)"). hasGemini true via /diag.
- Model: DEFAULT_MODEL = 'gemini-3-flash-preview' with thinkingBudget 2048 on the decide call (compose uses thinking 0). KV key cfg:model overrides without a redeploy; /setmodel?key=CRON_SECRET&m=<model> sets it.
- Live model probe on his key (/ask): gemini-2.5-flash 404, gemini-2.5-pro 404, gemini-3.1-pro-preview 429, gemini-pro-latest 429, gemini-3.5-flash 503, gemini-3.6-flash ok but 19s, gemini-3.8-flash hangs, gemini-3-flash-preview ok 1.4s (4s with thinking). Pro models are quota-blocked on the free key.
- SYSTEM prompt rewritten: never "أنا بوت", warm friend tone, no service-desk phrasing, identity "سند من ASG، أحمد عشماوي اللي عملني".
- Read receipts: markRead(env, m.id) posts status=read at the start of handleMessage; errors go to log:sends. Synthetic test ids fail with #131009 (expected); needs a real inbound to confirm blue ticks.
- New test endpoints: /ask?key=&q=&model=&think= (model probe), /models?key= (ListModels), /setmodel?key=&m=.
- Image caption bug fixed: answer coerced to string; caption falls back to "صورة: <prompt>".
- Verified live on his number: normal question, chemistry explanation, python code, web search (dollar rate), image generation, YouTube summary, memory recall, identity answer.
- PDF still falls back to .txt: Microlink returns ERATE (daily limit reached) - verified directly.
- Reminder ticker: still not deployed. Dashboard quick-edit is VS Code web (cross-origin iframe): no global monaco, execCommand('insertText') refused, form-input keystrokes did not reach the model, Ctrl+A is not available as a key-press. Plan: create a scoped Cloudflare API token (Account -> Workers Scripts:Edit) and PUT the worker script + schedules via api.cloudflare.com.

## 2026-12-24 07:20 — reminders verified working, scheduler still missing
- Build marker: /diag now returns build:'b2-remind'.
- YouTube: a message that is mostly a YouTube link now goes straight to the tool (no model round-trip), reply in ~10-14s instead of 23s.
- Reminders: fixed two bugs. (1) The model was given only UTC while told it was Cairo, so it produced times 2h in the past; decide() now passes the Cairo wall clock and an ISO example. (2) Relative Arabic ("بعد ٣ دقايق", "بعد نص ساعة", "بعد يومين") is now parsed by parseArabicWhen() as a fallback, including Arabic-Indic digits.
- Verified live: "فكرني بعد ٣ دقايق أشرب مية" -> reply "عينيا، تلت دقايق وهفكرك علطول. 💧", reminder stored, then GET /tick returned "ticked 1" and the reminder was sent to his number. So the reminder engine works; only the automatic every-minute caller is missing.
- Every inbound webhook now also calls runDue() opportunistically, so reminders still fire on traffic even without the cron.
- log:sends still has a temporary 'remind_dbg' entry written by the remind branch - remove that line in the next deploy.
- deploy_ticker.sh + ticker.js are ready in /workspace/savanot-bot: needs a Cloudflare API token (Account -> Workers Scripts:Edit), then TOKEN_FILE=<vault path> bash deploy_ticker.sh sets the script, TICK_URL/CRON_SECRET bindings and the * * * * * cron.

## 2026-12-24 08:47 — 24h window reality, duplicate-send fix, identity honesty (build b4-probe)
- Meta facts (docs): non-template messages only inside an open 24h customer service window that resets on each user message; outside it the send fails with 131047 "Send the recipient a template message instead"; template delivery is billed per message (Egypt has its own utility rate card). Reminders are therefore an in-window feature unless a template is approved.
- runDue rewritten: 5-minute claim lock ('remlock:<id>', TTL 300) + 30-minute retry backoff (r.lastTry) so a timer tick and an incoming-message sweep cannot double-send; a failed send KEEPS the reminder (attempts/lastError/lastTry on the record) and it is retried when a window opens; dropped after 7 days or 30 attempts, logged as reminder_dropped.
- Mock verification: /remtest?key=&to=10000000000&in=0&text= stores a reminder for a non-allowlisted number; /tick returns ticked 0, Meta answers 131030 "Recipient phone number not in allowed list", the reminder survives, and an immediate second tick does not retry it.
- New no-send probe: /probe?key=&q=&name= runs decide() with a fake profile and returns the plan without touching WhatsApp - use this for prompt/style tests instead of messaging the real number.
- System prompt now also requires honesty when asked directly ("انت انسان؟"): answer that it is an AI assistant from ASG, never claim to be human.

## 2026-12-24 12:36 — reactions gate, video, voice (build b8-voice)
- Reactions: prompt tells the model to skip most; code fires only when Math.random() < 0.35 (handleMessage). Model proposes on ~75% of messages, so effective ~26%.
- Video: watchVideo() handles YouTube (file_data, works), direct .mp4/.mov/.webm URLs (download + inline_data, works - verified real description of footage), TikTok/Instagram/Facebook (all blocked: TikTok CDN 403, IG 429, FB no video url). Failure sends an honest message asking him to send the file, logged as video_fail.
- Voice out: ttsMp3() chunks the text and pulls MP3 from translate.google.com/translate_tts (tl=ar), uploaded as audio/mpeg and sent with type audio + voice:true. Verified live: a voice note was delivered. Not an emotional voice; it is Google's standard Arabic TTS.
- Voice in: inbound audio -> downloadMedia -> inline_data to Gemini; verified accurate Arabic transcript + summary via /aprobe.
- Test endpoints (all key-protected, none send to WhatsApp): /probe (model plan with fake user), /vprobe (video pipeline), /tts (Arabic TTS bytes), /aprobe (audio -> transcript).
- Live evidence from his own testing: image request "القمر خلف برج" -> image delivered, he replied "تحفه"; identity question -> "أنا سند من ASG، واللي عملني هو أحمد عشماوي صاحب ASG".
- Access: only numbers on the test number's recipient list (max 5) can be reached; a non-listed number returns 131030. Opening it needs a real business number + verification + Live mode + App Review + a payment method on the WABA (card).

## 2026-12-24 12:45 — voice bubble (ogg/opus) investigation
- WhatsApp rejects a "voice note" unless the file is OGG/Opus; sending MP3 with voice:true produced the "audio file is wrong" error on his phone. Interim build b10-voiceapi sends audio/mpeg WITHOUT the voice flag (plays as a normal audio message; needs his confirmation).
- Tried and failed this round: (1) Microsoft Edge TTS websocket for native opus output -> 403 from this network with both old and current Sec-MS-GEC version strings; (2) wasm-media-encoders npm package -> its audio/ogg encoder actually emits VORBIS ("\x01vorbis" BOS header, ffprobe: codec_name=vorbis), not Opus, so unusable; (3) ffmpeg exists only in the agent workspace, not inside a Cloudflare Worker.
- Confirmed working pieces: 20ms-frame encoding is required (1s frames produce a corrupt stream) - relevant once a real Opus encoder is in place.
- Next plan: @evan/opus ships a wasm build (package/wasm/index.mjs) that returns raw Opus packets; write a small OGG muxer (OpusHead + OpusTags + pages) in the worker and feed it 24kHz mono PCM from Gemini TTS (also gives the better voice). Test the muxed file locally with ffprobe before deploying.

## 2026-12-24 12:50 — Opus pipeline built and validated locally; deploy not landing yet
- Working local proof: /tmp/evopus/package/wasm (npm @evan/opus) gives raw Opus packets; a hand-written OGG muxer (OpusHead + OpusTags + pages with the OGG CRC) produces a file that ffprobe reports as codec_name=opus, 1 channel, 24kHz input, and that ffmpeg decodes with no errors. Encoder needs 20-40ms frames (960 samples at 24kHz).
- site/opus.mjs = ported encoder glue (wasm loader replaced by fetch) + OGG muxer + encodeOggOpus(origin, pcm, rate). site/opus.wasm = libopus wasm (331KB).
- _worker.js now imports encodeOggOpus, adds geminiPcm() (gemini-2.5-flash-preview-tts, responseModalities AUDIO, voice Sadaltager by default via TTS_VOICE), voiceNote(), and sendAudio(env,to,mediaId,isVoice) which sets audio.voice=true only for the ogg path. mp3 remains the fallback. Build marker b11-opus.
- TWO BLOCKERS found: (1) the Pages worker answers EVERY path (its default branch returns text), so GET /opus.wasm never reaches the static asset - the wasm must be embedded as base64 inside _worker.js instead of fetched; (2) after three deploys that each reported "Success ... deployed to https://savanot-bot.pages.dev", /diag still reports build b10-voiceapi, so the new version is not being served. Next: inline module + wasm into _worker.js, redeploy, then verify the build marker before testing /voice.

## 2026-12-24 12:54 — YouTube search + invented-link guard (build b13-ytest)
- Root cause of his bad YouTube answer: there was no YouTube search at all, and the rickroll URL from my earlier test was in the conversation history, so the model reused it.
- Added youtubeSearch(query, limit): fetches https://www.youtube.com/results?search_query=...&hl=ar&gl=EG, parses var ytInitialData, walks videoRenderer nodes -> {id,title,channel,dur,url}. Verified locally and live.
- New tool 'ytsearch' (schema + prompt + handler); compose() writes the Arabic answer strictly from the parsed results.
- Code-level link guard in handleMessage: allowed = links from tool results this turn + links in the user's own message; any other URL is stripped, logged as link_blocked, and replaced with "مش لاقي لينك متأكد منه" if nothing is left.
- Test endpoint /ytest?key=&q= runs the whole search pipeline and sends nothing.
- DEPLOY LESSON: uploading extra files (opus.mjs + opus.wasm) made three deploys report "Success" while production stayed on the old build. Keep the Pages package to _worker.js + index.html; inline any module/wasm into the worker.
- site/opus.mjs + opus.wasm now live in /workspace/savanot-bot/opus-parts/ for the inline attempt.

## 2026-12-24 13:00 — dedupe + follow-up nudge (build b18-nudge)
- Duplicate replies: two real causes fixed. (1) No inbound id dedupe - now 'seen:<wamid>' in KV (TTL 24h) is checked before any work; redelivery is skipped and logged as {dup: id}. (2) The model's quick 'say' line was sent even when identical to the final answer - now it only goes out if different, and the final send is skipped if say already carried the same text.
- Proof: same wamid POSTed twice -> one user + one assistant entry, second POST logged as dup.
- Follow-up nudge: 'nudge:<phone>' record created when a reminder is set; first nudge ~45 min after the reminder if no reply, then every 45-60 min, max 6, cleared on ANY inbound message from that user, stopped when WhatsApp rejects (window closed). Runs inside runDue so it never bursts with the reminder sweep. Test hook: /nudgetest?key=&to=&in=&text=
- Deploy lesson repeated: packages containing extra files (.mjs/.wasm) deploy "successfully" but never publish. Only _worker.js + index.html for now; opus wasm work parked in /workspace/savanot-bot/opus-parts/ (blocked: Workers refuse runtime wasm compilation, and a static wasm import stops the deploy from publishing).
- Gmail: vault request minted for the app password (entry "Gmail app password - Savanot bot", sites google.com). Mailbox to use: ahmedsameh2042009@gmail.com. Flow must be compose -> send draft to him on WhatsApp -> only send after his yes.

## 2026-12-24 13:15 — learning phase live + mail guard (build b26-mailguard)
- Learning: 'learn' tool stores rules per user ('rules:<phone>', last 40) and knowledge cards from material ('docs:<phone>', last 20; YouTube/page/text/PDF). Rules are injected into decide()'s system prompt; relevant docs (keyword match, max 2) are injected only when they match.
- BUG FOUND AND FIXED: const sys in decide() was being appended to -> "Assignment to constant variable" killed replies silently for users with saved rules. Now let sys.
- Proved live: taught "لما أقولك ابدأ يومي، اعمل جدول مهام في نقاط وابدأ بأهم 3 حاجات" -> confirmation; later "ابدأ يومي" -> a plan leading with the top three items.
- safeJson rewritten (balanced-brace extraction + fence stripping) and a raw-plan leak guard: if an answer looks like plan JSON it is salvaged, never sent raw.
- Mail guard: while !env.GMAIL_REFRESH_TOKEN, any email-ish message gets one fixed honest reply and never reaches the model. Verified live.
- Gmail IMAP/SMTP from Workers is DEAD: port 143 refused by Cloudflare's proxy; 993 and 465 open but deliver zero bytes (no server greeting) on imap.gmail.com and smtp.gmail.com. GMAIL_APP_PASSWORD secret is set but unusable. Approved path = Gmail API + OAuth (Google Cloud project, OAuth web client, callback on this Pages site, refresh token as secret).

## Gmail: why it goes through an Apps Script bridge (24 Dec 2026)
- Workers cannot do IMAP/SMTP to Gmail (sockets open, zero bytes). GMAIL_APP_PASSWORD is set but unusable.
- Google Cloud OAuth route is blocked: the only console-capable Google account, asg.bot.sanad@gmail.com,
  was locked by Google (unavailable since 18 Dec 2026). Ahmed can appeal until 13 Nov 2027.
- OAuth would also need a client in his own account (password + device check) and Testing-mode refresh
  tokens die every 7 days.
- Chosen route: Google Apps Script web app inside Ahmed's own account. Script source of truth lives in
  _worker.js as BRIDGE_SCRIPT; served ready-to-copy at /bridge?key=CRON_SECRET with the secret already filled in.
- Wiring: /setbridge?key=CRON_SECRET&url=<.../exec> stores cfg:bridgeurl in KV. Bridge secret = CRON_SECRET.
  Bridge functions: bridgeCfg/bridgeOn/mailReady/bridgeCall; gmailList/gmailGet/gmailSend use the bridge when set,
  otherwise the Gmail API (kept for a future OAuth client).
- Mail guard: webhook refuses to answer mail questions when !(await mailReady(env)).
- Send is hard-gated: tool maildraft stores draft:<phone> in KV, tool mailsend only sends when the user's new
  message reads as confirmation ("ابعت"). Draft TTL 6h.
- Build markers: b29-gmailbridge (deployed). Endpoints: /bridge, /setbridge, /mailstatus, /mailtest, /mailget, /mailsend.

## Voice notes (24 Dec 2026, evening)
- WhatsApp voice bubbles need OGG/Opus. libopus wasm is embedded in _worker.js as OPUS_WASM_B64.
- Pages Functions refuse runtime wasm compile: "WebAssembly.Module(): Wasm code generation disallowed by embedder".
- A separate Worker (savanot-opus, https://savanot-opus.ahmedsameh2042009.workers.dev) was created in the dashboard
  to host the encoder, but the Quick Edit editor cannot take a wasm file (no upload, no monaco global, cross-origin
  iframe at quick-edit-workers.devprod.cloudflare.dev). Deploying it needs either a scoped Cloudflare API token +
  wrangler/API upload, or the dashboard's zip upload for Workers.
- Prepared locally: opus-worker.js (encoder Worker source, static wasm import) + opus.wasm (331,270 bytes).
- Interim: voiceOrAudio() falls back to Google TTS mp3 and sends it as an audio message (not a bubble).
  Proven live: 71,232 bytes audio/mpeg, media id returned, send blocked only by the fake test number.

## Brain reliability (24 Dec 2026)
- Per-attempt 15s timeout, 32s overall deadline in gemini(); Workers AI fallbacks raced against 12s.
- decide() now logs plan (tool, input, first 160 chars) and the final reply text (400 chars) to log:sends,
  so a silent failure is diagnosable from /diag.
- 429/503 on gemini-3-flash-preview hits BOTH keys: the model itself is throttled. gemini-3.1-flash-lite
  (~1.5s) is the workhorse right now.

## Search state
- Free scraping is dead from Workers: Google News RSS returns nothing, DDG blocked, Bing RSS junk.
- serperSearch()/tavilySearch() are wired; only SERPER_KEY or TAVILY_KEY (env or KV cfg:key2-style) is missing.
- Tickets tool verified end to end: plan -> search -> compose -> reply, and it honestly reports when a result
  is only a generic list. Quality depends on Serper.

## 2026-12-24 ~15:20 — YouTube learning + voice input fixed (build b73-histfix2)

- **YouTube learning is real now**: `youtubeInfo()` sends the YouTube URL to Gemini as `file_data.file_uri` (video understanding, 5–25s). Transcript scrapers (watch page, pipedapi, invidious, youtubetranscript) are all dead from Workers — they stay as a fallback only.
- **Video model**: call `gemini()` without an explicit model (uses `cfg:model` = gemini-3.1-flash-lite) and pass `{noCool:true}` so a 503 cooldown on one model does not kill the video path.
- **Job queue** for `learn` on YouTube links: `enqueueJob` writes `jobq:<id>` + appends the id to the single key `jobidx`. **Never use KV `list()` for this** — list() lags behind writes and silently loses jobs. `runJobs()` reads `jobidx`, processes, rewrites it. The reply for a queued job is `__QUIET__` (no ack bubble); exactly one bubble is sent when the job finishes.
- Tick: POST webhook fires `/tick` in waitUntil after each inbound; `/tick` re-kicks itself while jobs remain. Each tick gets its own 30s budget, so a 20s video analysis survives. A real cron still needs the Cloudflare token on the right account.
- Debug endpoints: `/runjobs?key=` (full trace, processes the queue), `/jobs?key=` (index + records), `/jobtest?key=&phone=&url=`, `/ytwatch?key=&id=`, `/voicesim?key=&text=` (TTS → WhatsApp media upload → synthetic voice inbound → full voice path), `/histfix?key=&phone=` (drops fabricated assistant turns).
- `/diag` reads can come back cached for ~60s: always add `&t=<random>` when checking the build marker. KV `get` is cached per colo too, so log reads can look stale.
- Voice input proven: real Arabic audio through the live number → downloadMedia → Gemini audio → correct answer (46.9s). Voice reply sends audio only (no text twin).

## 2026-12-24 ~15:26 — final state build b77-ytforce

- YouTube learn now runs **inline** in the webhook (no queue). The KV queue lost jobs repeatedly because `list()` and even `get()` of a just-written key can lag/cache null for up to 60s. Queue helpers (`enqueueJob`/`runJobs`/`jobidx`) are still in the file for a future cron, but the learn path does not use them.
- **Forced routing**: any message containing a YouTube URL is routed to the real video path regardless of what the model decided (`b77-ytforce`). Prevents "فهمت، هتعلم" promises with no work.
- **Envelope salvage**: replies that come back as `tool: x / input: y / answer: z` (non-JSON) are logged as `blocked_raw`, parsed into tool/input, and never forwarded raw.
- `youtubeInfo()` order: Gemini video (`file_uri`, timeout 20s) → transcript scrapers (all dead from Workers).
- History cleaned with `/histfix?key=&phone=` (drops fabricated assistant turns).
- Proven live: voice note (real Arabic audio via WhatsApp media) understood and answered in 46.9s; YouTube link wVba3CE1RYI produced a real 2k-char technical summary, stored in the library and delivered as one bubble.

## 2026-12-24 ~17:00 — KV write limit outage + D1

- **Outage**: Cloudflare KV free tier = 1000 writes/day per account. We hit it at ~16:46 EET. Symptom: every message failed at getProfile's put → "حصلت مشكلة". Resets 00:00 UTC.
- **Write coalescer** (`makeKV`/`withKV` in `_worker.js`): all KV access inside one request goes through an in-memory layer. Per-user keys (user:, hist:, didx:, doc:, rules:, seen:, ytdoc:) collapse into ONE key `st:<phone>`; log:sends/log:events/log:brain collapse into ONE key `logs`. Measured 14.5 → 3 writes per message. Deletes of missing keys are skipped (a read instead of a write). flush() is fully try/caught and can never throw; if writes fail the bot runs in no-persist mode and still replies.
- **D1 is the storage now**: database `savanot-db` (id 84379432-c2e7-4056-a2e5-5e8fe1e9649f), bound to the Pages project as `BOT_DB`. Table `kv (k TEXT PRIMARY KEY, v TEXT, updated_at TEXT)`. Reads prefer D1 then KV; writes go to D1 and only fall back to KV. 17 keys migrated with `/migrate`. With D1 healthy, KV writes per message are ~0.
- Admin endpoints (all need `?key=d175cf98336c72ad45f6`): `/admin/health`, `/dbstat`, `/dbsetup`, `/migrate`, `/simtext?from=&text=`, `/voicesim`, `/histfix`, `/docs?phone=`, `/runjobs`, `/jobs`.
- Open: b87-health2 (health reads `logs` from D1 first) was uploaded but had not propagated when the run ended — verify it, then build the durable library export/restore.

## 2026-12-24 ~18:00 — website builder (b99-site6)

- New `site` tool: 3 staged Gemini calls (HTML / CSS / JS, maxTokens 8000 each, `noCool: true`), auto-continue when a stage does not close, assembly, then `siteChecks()` (doctype, closed html, JS present, box-sizing, min-height, @media, button states, Cairo link, rtl, logical props, no alert, total_when_list). One repair round if checks fail.
- Pages stored in D1 as `site:<id>` and served at `/s/<id>`. The bot replies with the link only, never a code wall.
- Themes vary by project type (SITE_THEMES). Debug: `/sitelist?key=`.
- Still thin: portfolio-style pages; SVG text centering not exercised; grammar only prompt-enforced.

## 2026-12-25 00:43 — credential rotation + header auth (b103-keyd1)

- **No credentials in URLs anywhere.** All 52 admin endpoints now require the `x-admin-key` header; `/admin/health` also accepts `x-monitor-key` (read-only). A `?key=` attempt returns 403.
- Keys: `cfg:adminkey` / `cfg:monitorkey` are read from **D1 first, then KV, then env** (`CRON_SECRET` / `MONITOR_TOKEN`), so rotation needs no redeploy. Set them with `/setkey?name=adminkey&v=…` (header auth) — it writes to D1 while the KV write limit is exhausted.
- Vault entries: **`Savanot admin key`** and **`Savanot monitor token`**. Monitor header: `x-monitor-key`.
- `/admin/health` no longer returns any message text: only timestamps, type, counters, averages, quota fields, build.
- The old secret `d175…` is retired (403 everywhere).

## 2026-12-25 ~04:00 — durable personal library (b104-lib1)

- Source was lost when the previous agent's sandbox expired; it was pushed to
  GitHub (folder savanot-bot) at commit 78feb42 and work resumed from there.
  Rule from now on: after every deploy, push the folder back.
- New: `lib` table (D1, self-migrating) = durable personal library; `rtask` table for
  recurring tasks. Helpers libAdd/libList/libFind/libForget/libCount/libTool/libExport/libRestore.
- Bot routes: "احفظ ان…" / "مكتبتي" / "فاكره…" / "امسح…"+"تأكيد:" plus a `lib` model tool.
  addFact now also writes to lib, so remembered facts are permanent.
- Admin: GET /admin/lib, GET /admin/export, POST /admin/restore (header x-admin-key).
- Verified on the mock harness (test/lib-test.mjs): save, dedupe, list, find, forget.
- Open: scheduler that runs rtask rows (runDue), and wiring the export to a scheduled
  off-Cloudflare backup.

## 2026-12-25 ~04:06 — recurring tasks (b105-rtask1)

- `rtask` scheduler: rtaskAdd/rtaskList/rtaskDue/rtaskBump + runRTasks() called from runDue().
  next_at is stored in D1, so a redeploy or key change never loses the schedule.
- Arabic parser arRecurRule(): "كل يوم الساعة 7 الصبح", "كل جمعة الساعة 6 بالليل",
  "كل ساعة / كل نص ساعة / كل ربع ساعة" -> {kind:daily|weekly|interval}. Cairo offset +02:00.
- Bot triggers: recurring phrases + "مهامي المتكررة"; the lib tool gained action=recur|recurlist.
- Harness test test/rtask-test.mjs: creates daily 07:00 and weekly Friday 18:00, lists them,
  forces one due and confirms the ⏰ message fires and next_at moves forward.
- Deployed b105-rtask1. Open: rtask runs only when a message or tick arrives (no external cron
  on this account yet), and free-form sends outside the 24h window are blocked by Meta.

## 2026-12-25 ~05:06 — tick credentials + external heartbeats (b107-tick2)

- /tick now accepts x-tick-key matching env.TICK_KEY or env.TICK_KEY_2 (or cfg:tickkey in D1).
  Nothing else accepts those keys: health/export/migrate return 403 with them.
- Primary heartbeat: cron-job.org job 9156035, every 5 minutes, header x-tick-key = TICK_KEY_2,
  notifications on. Proven with two real executions: 05:00:04 and 05:05:00 Cairo, both 200 OK.
- Secondary: GitHub Actions workflow savanot-tick (manual dispatch works; GitHub's own cron
  had not fired once after ~3 hours).
- Cloudflare Workers cron on the other account: Worker deployed and inert (schedules API
  returns 400 "Could not parse request body"; dashboard has no access to that account).

## 2026-12-25 ~08:34 — health activity fixed (b108-health1)

- Symptom: /admin/health activity block empty (last_inbound, last_reply, reply_times_ms,
  avg_model_ms all null) while inbound_messages_today counted 2.
- Cause: the `logs` row in D1 had only {day, used} — loadLogs() normalised only `brain`, and it
  read the raw KV copy, not D1, so the arrays were never (re)created; logs written outside the
  coalescer (the /tick path) went to KV keys the health reader never looked at.
- Fix: loadLogs reads D1 first and normalises all three arrays; /tick runs inside withKV;
  health falls back to the legacy KV log keys and reports log_source.
- Verified: harness (including a seeded broken row) and live — one simulated inbound produced
  last_inbound/last_reply 2026-12-25T06:34:26Z, reply_times_ms [5763], avg_model_ms 5763,
  answered_last_inbound true.

## 2026-12-25 ~08:45 — 24h window honesty + scheduler listing bug (b110-sched1)

- New: windowWarning() on reminder/recurring creation when due > 24h; noteDeliveryFail()/
  takeDeliveryFails() queue refused sends and surface them at the next message.
- Found while testing: runDue/runNudges/runWatches listed keys with env.BOT_KV.list(), which
  only sees raw KV, while the coalescer writes those keys to D1. listKeys() now unions D1
  (SELECT k FROM kv WHERE k LIKE ?) with KV.
- Verified live on a dummy number 201000000777: 3-day reminder reply carried the warning;
  a 1-minute reminder was refused (131030), row kept attempts:1/lastError:131030, dfail
  recorded with the reason, and the next reply opened with the "قبل ما نكمل" note and cleared it.
- Dummy rows left in D1 (rem:97057abc for 3 days out, rem:d6f6bd87 retrying) — harmless, they
  only touch the dummy number.

## 2026-12-28 12:05 — study layer (b201-study) + bot restored from the pause stub

Why: Ahmed asked for the reply logic and the task/study features of a second bot
(whatsapp_study_bot, Node/Baileys/SQLite) to live inside this worker — same personality,
same replies, same features — without changing how the bot runs or where it stores anything.

Added (same D1, same tick, no new service, no new secret):
- `focus` table: pomodoro sessions as rows (started_at / ends_at), so a redeploy or a quiet
  tick never loses one. One session per user; starting a new one closes the old as stopped.
- Agent tools: `start_focus(subject, minutes)`, `stop_focus`, `stats`. `save_task` now also
  takes `subject` and `priority` (columns added by ALTER on first use).
- runFocus() inside runDue(): closes a finished session (completed=1, break_ends_at=+5m),
  sends the "عاش يا بطل" bubble, then "الاستراحة خلصت". A refused send (24h window) keeps the
  session, drops the break ping and queues the text in dfail for the next message.
- runMorning() inside runDue(): one summary per Cairo day after 08:30, marker row
  `morn:<date>:<phone>` in D1 so a burst of ticks cannot repeat it.
- studyStatsText(): tasks done/pending, focus minutes today and over 7 days, top subjects.
  "احصائياتي" is answered from the rows with no model call.
- Persona: the agent prompt now carries the study bot's tone (صاحب مصري، رد قصير، إيموجي)
  on top of the strict task rules. A context emoji reaction goes on every task-path reply
  (task ⏰ / focus 🔥 / done 👏 / stats 📊 / list 📋 / question 🤔).

Voice: the audio path already downloaded the Meta media and handed the audio to Gemini; it
now feeds the same task tools, so a voice note becomes tasks/sessions exactly like text.
Proved in the simulator: audio inbound -> media download -> transcript -> agent with inline
audio -> task row with subject/priority.

Verified offline (test/study-test.mjs, 36 checks): reminder, multi-task with subject/priority,
focus start/finish/break/stop, stats without a model call, morning summary once per day, list,
complete, duplicate wamid, refused send keeps the session, state survives a new isolate
(restart), plain chat reply + reaction, voice -> task.

Deploy lesson: the Pages API "create deployment" multipart (manifest + files) accepts the
upload and reports success, but the deployment then serves 500 on every path.
`wrangler pages deploy` with the same two files publishes correctly. Use wrangler.

## 2026-12-28 12:22 — deployed cf6abcef, checked with the real model

Two test suites now live in test/:
- `study-test.mjs` — offline simulator, scripted model, 41 checks (routing, D1 rows, focus
  lifecycle, break, stop, stats, morning summary once a day, dedupe, refused send, restart,
  scheduled message, recurring roll-forward, multi-task in one message, voice -> task).
- `live-model-test.mjs` — same simulator but the model calls go to the REAL Gemini
  (gemini-3.1-flash-lite) with real function calling, and the voice test uses a real Arabic
  audio note (Google TTS -> ogg/opus). 6 checks, all green: reminder +20m, focus 45m فيزياء,
  stats with no model call, natural chat, voice note -> task (subject كيمياء, due 19:00 next
  day), /tick.

Prompt fixes that came out of the live run: "فكرني بـ..." now routes to save_task (the model
was using schedule_message), and a study task must carry `subject` even when the word is in
the title.

Deployed: production = cf6abcef (marker b201-study). Live checks: GET / -> "savanot bot ok",
GET /?hub.mode=subscribe with the verify token echoes the challenge, wrong token -> 403,
/admin/health without a key -> 403. The admin-key endpoints (/diag, /simtext, /admin/tasks)
were NOT exercised on the live instance because the vault item "Savanot admin key" is not
sandbox-allowed and the approval was not given.

## 2027-01-01 — b202-pa1: Ahmed's own agent file ported in (owner-only)

Ahmed sent a complete Node bot (`ahmed-agent-raw.js`: Baileys + better-sqlite3 + luxon) and asked for its
logic inside this bot, with the deployment and the WhatsApp connection untouched. Telegram had stripped
every backtick from the file, so it was read as the specification, not as runnable code.

Ported onto this Pages Function, same Meta Cloud API path, same KV/D1 bindings, same project:
- **Storage in D1** (`savanot-db`), his schema carried over: `memories`, `reminders`, `followups`,
  `outbound_log` (with two added columns, `last_try` and `attempts`, for retry backoff).
- **Nine tools, his schemas**: create_reminder, list_reminders, cancel_reminder, create_followup,
  list_followups, stop_followup, save_memory, search_memory, update_followup_context.
- **Cairo time via Intl**, so DST is right; repeats are calendar steps (`daily/weekly/monthly/yearly`),
  not fixed milliseconds — 31 Jan + 1 month lands on 28/29 Feb at the same wall time.
- **Outbound log**: one row per (task, scheduled time); a `sent` row means it never goes again, a refused
  send stays `failed` with the Meta error and is retried after a 10-minute backoff instead of being lost.
- **Model**: OpenAI-compatible call (`PA_BASE_URL`, `PA_API_KEY`, `PA_MODEL`) against Gemini's
  `/v1beta/openai` endpoint with the bot's free key; default `gemini-3.1-flash-lite`, falling back to
  `gemini-3-flash-preview` and the second key on 429/5xx.
- **Images**: inbound media is downloaded and handed to the model as a `data:` URL, as his code expects.
- **Reactions**: his mapping (❤️ thanks, 😂 laughing, 🎉 done, 👍 ok, 🤔 question).
- **Owner-only**: the layer answers only `OWNER_NUMBER` (default 201208875054); every other number keeps
  the previous pipeline unchanged.
- **Scheduler**: `paSchedulerTick()` runs inside `runDue()` (every tick and every inbound) and is exposed
  as `GET /pa/tick?k=` with a key kept in D1 (`cfg:pa_cron`), called every minute by the Worker
  `savanot-pa-cron` (`* * * * *`, D1 bound, no secrets of its own).
- `/pa/diag` (admin key) reports counts and the last rows.

Deliberate consequences, stated so nobody is surprised later:
- The old daily morning summary is off (`runMorning` commented out in `runDue`): his spec has no such
  message and it was arriving right after the new agent's reply.
- The old pomodoro/study tools are still in the file but unreachable from chat, because the new tool set
  replaces the task domain for the owner.
- Old rows in `task`/`rtask` still fire through `runTasks()`, so nothing he had scheduled is lost.

Tests: `test/pa-test.mjs` (35 checks, offline: scripted model, real SQLite, fake Graph) and
`test/pa-live.mjs` (12 checks with the real Gemini key: relative Arabic times, memory recall, a photo,
reactions, monthly/weekly repeats, follow-ups, listing). Both green on 2027-01-01.
