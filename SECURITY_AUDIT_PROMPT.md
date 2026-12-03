# Reusable Security Audit Prompt

Copy everything inside the block below into an AI coding agent (Claude Code, etc.) opened at the root of any project. It produces one complete audit report file. Edit the three settings at the top first.

````text
You are a senior application-security engineer performing an AUTHORIZED security audit of the
project in the current working directory. I own this project and authorize this review.

═══════════════════════════════════════════════════════════════════════════════
SETTINGS (edit before running)
═══════════════════════════════════════════════════════════════════════════════
REPORT_LANGUAGE   = Roman Urdu          # language of the report prose (code/paths stay English)
REPORT_PATH       = docs/security/security-audit-<YYYY-MM-DD>.md
FIX_MODE          = report-only         # report-only | fix-critical | fix-all

═══════════════════════════════════════════════════════════════════════════════
HARD RULES (never break these)
═══════════════════════════════════════════════════════════════════════════════
1. Default is REPORT-ONLY. Do not change application code, config or data unless FIX_MODE says so.
   Even in fix modes, ask before any database migration, dependency upgrade or deploy-affecting change.
2. Treat every environment as PRODUCTION unless you can prove otherwise (.env files on a dev machine
   often point at production). Live checks must be READ-ONLY:
   - allowed: GET requests, listing public storage, reading config/metadata, `limit 1` reads
   - forbidden: inserts/updates/deletes, sign-ups, sending emails/SMS, payments, uploads, brute force,
     load/DoS tests, fuzzing that writes, anything that costs money or notifies real users.
   If a finding can only be confirmed by writing, mark it "Needs verification" and describe the exact
   safe test to run on staging instead.
3. SECRETS: never print a secret value anywhere — not in chat, not in the report, not in logs.
   Refer to secrets by NAME, and if you must show shape, mask: first 4 chars + "…" + length.
   Never send secrets or the user's data to any external service.
4. Do not exploit beyond proving the issue. One minimal, non-destructive proof is enough.
5. Every finding must cite evidence: file:line, the exact config key, or the read-only request + response
   status. No guessing. If unsure, label it "Possible" and say what would confirm it.
6. Work through the WHOLE checklist below. For each section, either record findings or record
   "checked — OK" with one line of what you verified. Do not skip sections silently; if a section does
   not apply (e.g. no file upload), say "N/A — <reason>".

═══════════════════════════════════════════════════════════════════════════════
PHASE 0 — RECON (map the attack surface before judging anything)
═══════════════════════════════════════════════════════════════════════════════
- Read README / CLAUDE.md / AGENTS.md / docs to learn the stack, auth model, deploy target.
- Identify: framework(s) & versions, languages, package manager, database(s), ORM/query layer,
  auth provider, storage, payment/SMS/email/AI providers, background workers, mobile clients,
  deploy platform (Docker, Vercel, Dokploy, k8s…), CDN/proxy in front.
- Enumerate EVERY entry point and write an inventory table into the report:
  HTTP routes/API handlers (method + path + auth guard used), server actions / RPC endpoints,
  GraphQL resolvers, webhooks, cron/scheduled endpoints, internal/service-to-service endpoints,
  websocket servers, file-upload endpoints, admin panel routes, CLI scripts, edge/middleware.
- Identify roles (anonymous, user, vendor/partner, staff, admin, super-admin, service) and what each
  is supposed to be able to do.
- Find trust boundaries: browser ↔ server, mobile ↔ API, server ↔ DB (RLS?), server ↔ third parties,
  sidecars/microservices.

═══════════════════════════════════════════════════════════════════════════════
PHASE 1 — CHECKLIST (test every item)
═══════════════════════════════════════════════════════════════════════════════

A. SECRETS & ENVIRONMENT (.env)
  A1. List every env file present (.env, .env.local, .env.production, .env.live, *.env, config/*.json,
      docker-compose env, CI files). For each: is it git-ignored? (`git check-ignore`)
  A2. Was any env/secret file EVER committed? Check `git log --all --full-history -- <file>` and search
      history for secret patterns (API keys, private keys, JWT secrets, DB URLs with passwords,
      `sk_live`, `AKIA`, `-----BEGIN`, `xox`, service-role keys). Report the commit, not the value.
  A3. Hard-coded secrets in source: grep for keys/tokens/passwords/connection strings in code,
      tests, seeds, notebooks, mobile app bundles, Dockerfiles, CI YAML.
  A4. Public-exposed variables: any env var shipped to the browser (NEXT_PUBLIC_*, VITE_*,
      REACT_APP_*, EXPO_PUBLIC_*, PUBLIC_*) that holds a secret (service keys, private API keys,
      admin tokens). Check the built client bundle too if a build exists.
  A5. Secret strength: secrets used for signing (JWT, cookie, session, webhook, cron) — are they long
      and random (≥32 bytes)? Any default/dev fallback secret that could run in production?
      Does the app refuse to boot in production when a required secret is missing?
  A6. Does .env.example / docs leak real values? Are local .env files pointing at PRODUCTION
      (prod DB URL, live payment keys) — flag as an operational risk.
  A7. Least privilege: are god-mode keys (DB service role, cloud admin, payment secret) used where a
      scoped key would do? Are they ever reachable from client code paths?
  A8. Rotation: any key that appears exposed must be listed under "Rotate now".

B. AUTHENTICATION
  B1. Login: generic error for wrong user vs wrong password? (no user enumeration, no account-state
      or admin-note leaks before the password is verified)
  B2. Brute force: rate limit on login, signup, password reset, OTP send/verify, refresh, MFA.
      Is the limiter keyed on a spoofable value (left-most X-Forwarded-For, client headers)?
      Is it in-memory per instance (resets on restart / multiple instances)? Can it be evicted?
      Can the auth provider be called directly (public anon key) to bypass the app's limiter?
  B3. Password policy & storage (hashing algorithm, cost), breached-password check.
  B4. Password reset: token entropy, expiry, single-use, bound to user, not leaked in URL/referrer/logs,
      host-header injection in reset links, old sessions revoked after reset.
  B5. Email verification / OTP: code entropy, expiry, attempt limit (atomic, race-safe), hashed at rest,
      constant-time compare, resend limits.
  B6. SMS/voice OTP: can the caller choose ANY destination number? Country allowlist? Per-number,
      per-user and global daily caps (SMS pumping / toll fraud)?
  B7. OAuth/SSO: state parameter, PKCE, redirect_uri allowlist, account-linking takeover by email,
      unverified-email login.
  B8. MFA (if any): bypass paths, recovery codes.
  B9. "Client type" headers or flags that unlock behaviour (e.g. mobile-app header) — client-controlled?
  B10. Mock/dev login paths, impersonation, "sign in as", debug backdoors reachable in production.

C. SESSIONS & TOKENS
  C1. Cookie flags: HttpOnly, Secure, SameSite, Path, Domain, lifetime.
  C2. Signed/encrypted cookie values? Tamper → rejected?
  C3. JWT: algorithm pinned (no `none`, no HS/RS confusion), signature verified, exp/nbf/aud/iss checked,
      secret strength, tokens in localStorage (XSS exposure).
  C4. Logout / password change / role removal / block → are sessions & tokens revoked or still valid?
  C5. Session fixation, concurrent sessions, refresh-token rotation & reuse detection.

D. AUTHORIZATION (most bugs live here — be exhaustive)
  D1. For EVERY route/action in the Phase-0 inventory: is there an auth check? Is it the RIGHT check
      (role/permission/module), done on the SERVER, before any side effect?
  D2. IDOR / BOLA: every endpoint that takes an id/code/slug — does it verify the caller owns or may
      access that object? Try reasoning with another user's id. Include nested resources
      (/orders/:id/items/:itemId), bulk endpoints, exports, file downloads, invoices.
  D3. Vertical privilege escalation: can a normal user hit admin/staff endpoints, or set their own
      role/plan/flags through profile update, signup payload, or mass assignment?
  D4. Mass assignment: does any create/update accept the raw body and write fields like role, isAdmin,
      balance, status, ownerId, verified, price?
  D5. Scoped staff: members limited to certain tenants/shops/regions — enforced on EVERY action or only
      in the UI?
  D6. Multi-tenant isolation: tenant id from session, never from the request body.
  D7. Admin panel: layout/middleware guard AND per-page guard AND per-API guard (defence in depth).
      Admin-only modules really admin-only? Can an admin create another super-admin outside the
      intended flow (unvalidated role on create)? Unsafe defaults (null flag ⇒ full admin)?
  D8. Server actions / RPC functions exported but unguarded (they are public endpoints).

E. DATABASE & BACKEND-AS-A-SERVICE
  E1. Row-Level Security (Supabase/Postgres/Firebase rules): enabled on every table? Any permissive
      policy (`using (true)`, `to public`/`anon`)? Can a user UPDATE their own row's privileged columns
      (role, verified flags, blocked/deleted status, balance, email)? Check triggers/column grants.
  E2. Storage buckets: which are public? Can anonymous users LIST objects (enumerate files / user ids)?
      Any public write/delete policy? Sensitive files (IDs, invoices, chats) in public buckets?
      Verify live with a read-only list call using the PUBLIC key.
  E3. RPC / stored functions: SECURITY DEFINER functions callable by anon/authenticated? search_path set?
  E4. SQL injection: string-built queries, raw SQL, ORM `raw`/`unsafe`, PostgREST/ORM filter strings built
      from user input (`.or(\`id.eq.${input}\`)`), LIKE wildcards from user input, ORDER BY injection.
  E5. NoSQL injection (Mongo operators in JSON bodies), GraphQL depth/complexity limits, introspection on.
  E6. Migrations vs live schema drift: are security migrations actually applied? (read-only check)
  E7. Backups, PITR, who has DB access (note, don't test).

F. INPUT HANDLING & INJECTION
  F1. XSS: `dangerouslySetInnerHTML`, `v-html`, `innerHTML`, markdown/HTML rendering, SVG uploads,
      user-controlled `href`/`src` (javascript: URLs), JSON-LD / inline script escaping, email templates,
      PDF/invoice generators. Stored XSS that reaches ADMIN screens is critical.
  F2. Command injection (exec/spawn with user input), path traversal (file paths from input, zip slip),
      template injection, prototype pollution, unsafe deserialization, regex DoS.
  F3. SSRF: any server-side fetch of a user-supplied URL (image import, webhooks, link preview, PDF
      render, AI tools). Internal IPs / cloud metadata (169.254.169.254) blocked?
  F4. Open redirect: `next`/`redirect`/`returnTo` params — only same-origin relative paths?
  F5. Header injection, CRLF, host-header poisoning (password-reset links, canonical URLs).
  F6. Validation: are request bodies schema-validated (types, lengths, enums, numbers non-negative,
      max array sizes)? Missing validation on money/quantity fields.

G. FILE UPLOAD & MEDIA
  G1. Auth per upload type; owner-bound paths (can user A write into user B's folder?).
  G2. Type checking by magic bytes, not just client MIME/extension; SVG/HTML/JS blocked; max size;
      max files per request; image re-encoding.
  G3. Where files land (public vs private bucket), unguessable names, signed-URL expiry.
  G4. Can anonymous or low-privilege users use storage as free public hosting?

H. BUSINESS LOGIC & MONEY
  H1. Payments / wallet / credits / escrow / refunds / payouts: server-side price & amount calculation,
      negative/zero/overflow amounts, currency/rounding, double-spend.
  H2. Race conditions: check-then-act without compare-and-swap or row locks (accept quote twice,
      redeem coupon twice, withdraw twice, stock decrement twice). Look for read-then-write patterns.
  H3. Workflow skipping: calling step 3 without step 2 (approve own request, mark own job paid).
  H4. Coupons/referrals/promos abuse, free-tier abuse, trial resets.
  H5. Anything that sends email/SMS/calls/AI requests on demand → cost-abuse limits?

I. API & TRANSPORT
  I1. CORS: allowed origins (no `*` with credentials, no reflected Origin).
  I2. CSRF: state-changing endpoints with cookie auth — SameSite, origin check, CSRF token? Any
      state-changing GET?
  I3. Security headers: HSTS, CSP (enforced or report-only?), X-Content-Type-Options, X-Frame-Options /
      frame-ancestors, Referrer-Policy, Permissions-Policy.
  I4. Error handling: do responses leak stack traces, SQL/DB errors, internal paths, versions?
      Count routes that return raw `error.message`.
  I5. Verbose endpoints: debug/health/metrics/admin endpoints publicly reachable; source maps in prod;
      directory listing; `.git` or `.env` served by the web server.
  I6. Pagination/limits: endpoints that return unbounded lists (data scraping, DoS).
  I7. API versioning leftovers: old/deprecated aliases with weaker checks.

J. WEBHOOKS, CRON & INTERNAL SERVICES
  J1. Incoming webhooks (payment, SMS/voice, email, git): signature verified with the provider secret?
      Replay protection (timestamp/nonce)?
  J2. Cron/internal endpoints: secret required, in header not URL, constant-time compare, not guessable.
  J3. Sidecars/workers/websocket servers: authenticated? reachable from the internet? can an attacker
      inject events or consume paid upstream sessions (AI, telephony)?
  J4. Service-to-service tokens scoped and rotated.

K. AI / LLM FEATURES (if present)
  K1. Prompt injection from user-controlled content (messages, reviews, documents) into agents that have
      tools; can injected text trigger writes, money moves, data exfiltration?
  K2. Tool permissions follow the CALLER's permissions (not god-mode)?
  K3. Sensitive data sent to the model provider; output rendered as HTML (XSS)?
  K4. Cost abuse: per-user limits on AI endpoints.

L. DEPENDENCIES & SUPPLY CHAIN
  L1. Run the package manager's audit (`npm audit` / `pnpm audit` / `pip-audit` / `bundle audit` /
      `cargo audit`) — read-only. Report high/critical with the affected path.
  L2. Outdated framework versions with known CVEs (check framework, auth libs, image libs, parsers).
  L3. Lockfile present & committed; postinstall scripts; typosquat-looking packages; unpinned CDN scripts.
  L4. CI/CD: secrets in workflow logs, `pull_request_target` misuse, third-party actions unpinned.

M. INFRASTRUCTURE & DEPLOYMENT (from repo config; don't attack infra)
  M1. Dockerfile: runs as root? secrets baked into image layers? `.dockerignore` excludes .env/.git?
  M2. Exposed ports, debug mode, NODE_ENV/DEBUG in prod, admin panels of DB/queues exposed.
  M3. Reverse proxy: which header carries the real client IP; is it trusted correctly?
  M4. TLS everywhere, HSTS, HTTP→HTTPS.
  M5. Logging & monitoring: auth failures, admin actions and money moves audited? PII/secrets in logs?

N. PRIVACY & DATA EXPOSURE
  N1. API responses over-returning fields (password hashes, tokens, other users' phone/email, internal
      notes, admin-only fields) — check serializers / `select("*")` passed straight to clients.
  N2. PII in URLs, analytics, error trackers, third-party scripts.
  N3. Public pages / sitemaps / search indexes exposing private records.
  N4. Account deletion actually removes or anonymises data; exports protected.

O. MOBILE / PUBLIC CLIENT (if a mobile app or SPA talks to the API)
  O1. Secrets inside the app bundle; certificate pinning (note); deep-link hijack; API trusting client
      claims (role, price, user id) sent from the app.

═══════════════════════════════════════════════════════════════════════════════
PHASE 2 — SEVERITY
═══════════════════════════════════════════════════════════════════════════════
Rate each finding:
  🔴 Critical — remote, unauthenticated, full compromise / mass data leak / money theft
  🔴 High     — auth bypass, privilege escalation, sensitive data exposure, cost abuse at scale
  🟠 Medium   — needs an account or specific conditions; partial data; abuse limited by other controls
  🟢 Low      — hardening, defence-in-depth, hard-to-exploit
  ℹ️ Info     — design notes, no direct exploit
Also state CONFIDENCE: "Confirmed live (read-only)", "Confirmed in code", "Possible — needs verification".

═══════════════════════════════════════════════════════════════════════════════
PHASE 3 — REPORT (write to REPORT_PATH, in REPORT_LANGUAGE)
═══════════════════════════════════════════════════════════════════════════════
Structure exactly:

  # <Project> — Security Audit (<date>)
  - Scope, branch/commit, stack summary, what was and wasn't tested, the read-only rule.

  ## Khulasa / Summary
  - Counts by severity.
  - Table: # | Title | Severity | Confidence | Area | Status

  ## Attack surface inventory
  - Table of routes/endpoints with method, auth guard, role required (from Phase 0).

  ## Findings (most severe first). For EACH:
    ### <#>. <Severity emoji> <Title>
    - **Where:** file:line (and config key / bucket / route)
    - **What:** the flaw in 2–3 sentences
    - **How an attacker uses it:** step-by-step, with a minimal NON-destructive proof
      (request shape with placeholders, never real secrets)
    - **Impact:** what data/money/accounts are at risk
    - **Evidence:** code excerpt (≤10 lines) or read-only response status
    - **Fix:** concrete change (code/config/migration), and how to verify the fix
    - **Confidence:** Confirmed live / Confirmed in code / Needs verification (+ safe staging test)

  ## Secrets & .env review
  - Table: secret NAME | where defined | exposed to client? | committed in git history? | strength |
    action (OK / rotate / move server-side). NEVER the value.

  ## Checked and OK ✅
  - One line per checklist area verified clean, so the reader knows it was covered.

  ## Not applicable / not tested
  - With reasons (e.g. "write test skipped — production").

  ## Fix plan
  - Ordered list: "Rotate now", "Fix this week", "Hardening backlog".
  - Deploy checklist (migrations to run, env vars to set, dashboard settings to change).

After writing the file, reply in chat with: the report path, the severity counts, the top 5 findings
in one line each, and anything that needs my action (rotate a key, apply a migration, staging test).
If FIX_MODE is not report-only, list exactly what you changed and how you verified it
(type-check, build, tests), and update each finding's Status in the report.
````

## Kaise istemal karein

1. Kisi bhi project ki root par AI agent (jaise Claude Code) kholein.
2. Prompt ke upar `SETTINGS` badlein:
   - `REPORT_LANGUAGE`: report ki zubaan (default Roman Urdu);
   - `FIX_MODE`: `report-only` rakhein to sirf report banegi. `fix-critical` ya `fix-all` par woh fix bhi karega, lekin migration aur dependency upgrade se pehle poochega.
3. Poora block paste karein. Report `docs/security/security-audit-<date>.md` mein ban jayegi.
4. Bara project ho to agent ko kahein ke pehle sirf Phase 0 (inventory) kare, phir sections A–O ek ek kar ke.

**Note:** prompt production par sirf read-only checks ki ijazat deta hai. Brute-force, load test, signup, SMS ya kuch bhi likhne wala test staging par khud chalayein. Report mein "Needs verification" wale points ke saath bataya hoga ke staging par kya test karna hai.
