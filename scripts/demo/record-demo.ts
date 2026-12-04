/**
 * Records the FH12 demo walkthrough with Playwright (real browser, real Stripe TEST MODE pages,
 * real MFA enrolment) and writes a timeline of narration cues for compose.mjs.
 *
 * Prereqs (see scripts/demo/README.md): fresh demo DB (reset-demo-db.sh), `next dev` running on
 * APP_ORIGIN, `stripe listen` forwarding to it, voice clips prepared (voice.ts).
 * Output: ../secureflow-fintech-private/demo/<run>/ — never inside the repo.
 *
 *   npx tsx scripts/demo/record-demo.ts [--only=customer,support,finance,admin] [--headed]
 */
import { createHmac, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Frame, type Locator, type Page } from "@playwright/test";
import * as OTPAuth from "otpauth";
import { PrismaClient } from "@prisma/client";
import { NARRATION, type BeatId } from "./narration";
import { DEMO_DIR, prepareAll, type Clip } from "./voice";

process.loadEnvFile(".env");
const BASE = process.env.APP_ORIGIN ?? "http://localhost:3000";
const PASSWORD = fs
  .readFileSync(path.resolve("../secureflow-fintech-private/local-seed-password.txt"), "utf8")
  .trim();
const DANA = "dana+kycreview@example.test";
const DANA_PASSWORD = `${PASSWORD}-dana`;
const SIZE = { width: 1600, height: 900 };

const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k!, v ?? "true"] as const;
  }),
);
const ONLY = new Set((args.get("only") ?? "intro,customer,support,finance,admin,outro").split(","));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- timeline ------------------------------------------------------------------------------
type Cue = { id: BeatId; file: string; atMs: number };
const cues: Cue[] = [];
let clips: Map<BeatId, Clip>;
let t0 = 0;
let page: Page;
let currentCaption = "";
let currentChip = "";

/** Overlay (caption bar, scene chip, fake cursor) drawn with CSSOM only, so the app's CSP is untouched. */
async function drawOverlay(): Promise<void> {
  await page
    .evaluate(
      ({ caption, chip }) => {
        const d = document;
        const portal = d.querySelector("nextjs-portal") as HTMLElement | null;
        if (portal) portal.style.display = "none";
        let bar = d.getElementById("__demo_caption");
        if (!bar) {
          bar = d.createElement("div");
          bar.id = "__demo_caption";
          Object.assign(bar.style, {
            position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)",
            maxWidth: "1200px", width: "calc(100% - 160px)", padding: "14px 22px", borderRadius: "12px",
            background: "rgba(15,23,42,0.88)", color: "#fff", font: "500 21px/1.45 system-ui, sans-serif",
            zIndex: "2147483647", pointerEvents: "none", textAlign: "center", boxShadow: "0 8px 30px rgba(0,0,0,.35)",
          });
          d.documentElement.appendChild(bar);
        }
        bar.textContent = caption;
        bar.style.display = caption ? "block" : "none";
        let pill = d.getElementById("__demo_chip");
        if (!pill) {
          pill = d.createElement("div");
          pill.id = "__demo_chip";
          Object.assign(pill.style, {
            position: "fixed", left: "50%", transform: "translateX(-50%)", top: "10px", padding: "6px 14px", borderRadius: "999px",
            background: "rgba(79,70,229,0.92)", color: "#fff", font: "600 15px system-ui, sans-serif",
            zIndex: "2147483647", pointerEvents: "none",
          });
          d.documentElement.appendChild(pill);
        }
        pill.textContent = chip;
        pill.style.display = chip ? "block" : "none";
        if (!d.getElementById("__demo_cursor")) {
          const c = d.createElement("div");
          c.id = "__demo_cursor";
          Object.assign(c.style, {
            position: "fixed", left: "-40px", top: "-40px", width: "22px", height: "22px", borderRadius: "50%",
            background: "rgba(250,204,21,0.55)", border: "2px solid rgba(202,138,4,0.95)",
            zIndex: "2147483647", pointerEvents: "none", transition: "left .55s ease, top .55s ease",
            transform: "translate(-50%,-50%)",
          });
          d.documentElement.appendChild(c);
        }
      },
      { caption: currentCaption, chip: currentChip },
    )
    .catch(() => undefined);
}

/** Start a narration beat: caption + voice cue. Returns a waiter for the end of the clip. */
async function say(id: BeatId): Promise<() => Promise<void>> {
  const clip = clips.get(id)!;
  cues.push({ id, file: clip.file, atMs: Date.now() - t0 });
  currentCaption = NARRATION[id];
  await drawOverlay();
  const endAt = Date.now() + clip.durationMs + 700;
  return async () => {
    const left = endAt - Date.now();
    if (left > 0) await sleep(left);
  };
}

/** Say a beat while running actions; continue when both are done. */
async function beat(id: BeatId, actions?: () => Promise<void>): Promise<void> {
  const done = await say(id);
  if (actions) await actions();
  await done();
}

async function chip(text: string) {
  currentChip = text;
  await drawOverlay();
}

async function titleCard(title: string, subtitle: string, id: BeatId) {
  currentChip = "";
  currentCaption = "";
  await page.goto("about:blank");
  await page.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;
    background:linear-gradient(135deg,#0f172a,#312e81);font-family:system-ui,sans-serif;color:#fff">
    <div style="text-align:center"><div style="font-size:58px;font-weight:700;letter-spacing:-1px">${title}</div>
    <div style="margin-top:14px;font-size:24px;opacity:.85">${subtitle}</div>
    <div style="margin-top:28px;font-size:15px;opacity:.6">Stripe TEST MODE · synthetic @example.test data</div></div></body></html>`);
  const done = await say(id);
  currentCaption = "";
  await page.evaluate(() => document.getElementById("__demo_caption")?.remove()).catch(() => undefined);
  await done();
}

// ---- interaction helpers -------------------------------------------------------------------
async function go(p: string) {
  await page.goto(`${BASE}${p}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => undefined);
  await drawOverlay();
}

async function pointAt(target: Locator) {
  target = target.first();
  await target.scrollIntoViewIfNeeded().catch(() => undefined);
  const box = await target.boundingBox();
  if (!box) return;
  await page
    .evaluate(
      ({ x, y }) => {
        const c = document.getElementById("__demo_cursor");
        if (c) Object.assign(c.style, { left: `${x}px`, top: `${y}px` });
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    )
    .catch(() => undefined);
  await sleep(600);
}

async function click(target: Locator) {
  target = target.first();
  await target.waitFor({ state: "visible", timeout: 30_000 });
  await drawOverlay();
  await pointAt(target);
  await target.click();
}

async function type(target: Locator, text: string, delay = 55) {
  await click(target);
  await target.fill("");
  await target.pressSequentially(text, { delay });
}

async function dwell(ms: number) {
  await sleep(ms);
}

async function scrollBy(px: number) {
  await page.mouse.wheel(0, px);
  await sleep(700);
}

/** Demo-DB TOTP secrets captured at enrolment (private folder; cleared by reset-demo-db.sh). */
const SECRETS_FILE = path.join(DEMO_DIR, "demo-totp-secrets.json");
const totpSecrets = new Map<string, string>(
  fs.existsSync(SECRETS_FILE) ? Object.entries(JSON.parse(fs.readFileSync(SECRETS_FILE, "utf8")) as Record<string, string>) : [],
);
function rememberSecret(email: string, secret: string) {
  totpSecrets.set(email, secret);
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(Object.fromEntries(totpSecrets), null, 2));
}
function totp(email: string): string {
  const secret = totpSecrets.get(email);
  if (!secret) throw new Error(`no TOTP secret captured for ${email}`);
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30, algorithm: "SHA1" }).generate();
}

/** Real login; staff go through MFA (enrol on first login — secret read from the page's otpauth URI). */
async function login(email: string, password = PASSWORD, beats: { enrol?: BeatId; code?: BeatId } = {}) {
  await page.context().clearCookies();
  await go("/login");
  await type(page.locator('input[name="email"]'), email);
  await type(page.getByTestId("login-password"), password, 30);
  await click(page.getByTestId("login-form").locator('button[type="submit"]'));
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  await page.waitForLoadState("domcontentloaded");
  if (!new URL(page.url()).pathname.startsWith("/mfa")) {
    await drawOverlay();
    return;
  }
  await drawOverlay();
  const uri = page.getByTestId("mfa-otpauth-uri");
  const enrolling = await page.getByTestId("mfa-qr-panel").isVisible().catch(() => false);
  if (enrolling) {
    await uri.waitFor({ state: "attached", timeout: 30_000 });
    const text = (await uri.textContent()) ?? "";
    const secret = new URL(text.trim()).searchParams.get("secret");
    if (!secret) throw new Error("otpauth URI without secret");
    rememberSecret(email, secret);
    await page.getByTestId("mfa-qr-image").waitFor({ timeout: 30_000 });
    if (beats.enrol) await beat(beats.enrol, () => pointAt(page.getByTestId("mfa-qr-image")));
  }
  const codeInput = page.locator('[data-testid="mfa-challenge"] input[name="code"]');
  const go2 = async () => {
    await type(codeInput, totp(email), 120);
    await click(page.locator('[data-testid="mfa-challenge"] button[type="submit"]'));
    await page.waitForURL((u) => !u.pathname.startsWith("/mfa"), { timeout: 30_000 });
  };
  if (beats.code) await beat(beats.code, go2);
  else await go2();
  await page.waitForLoadState("domcontentloaded");
  await drawOverlay();
}

/** After a dangerous-action confirm: complete step-up if the dialog asks for it. */
async function stepUpIfAsked(email: string, stepUpTestId: string, narrate?: BeatId) {
  const form = page.getByTestId(stepUpTestId).locator('[data-testid="step-up-form"]');
  const asked = await form.waitFor({ state: "visible", timeout: 6000 }).then(() => true, () => false);
  if (!asked) return;
  const run = async () => {
    await type(form.locator('input[name="password"]'), PASSWORD, 30);
    await type(form.locator('input[name="code"]'), totp(email), 120);
    await click(form.locator('button[type="submit"]'));
  };
  if (narrate) await beat(narrate, run);
  else await run();
}

/** Pick the first option that has a value (skips "Choose…" placeholders). */
async function selectFirstReal(sel: Locator) {
  await click(sel);
  const values = await sel.locator("option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  if (values[0]) await sel.selectOption(values[0]);
}

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } } });
async function accountIdOf(email: string): Promise<string> {
  const a = await prisma.account.findFirstOrThrow({ where: { owner: { email } }, select: { id: true } });
  return a.id;
}

// ---- KYC provider stand-in -----------------------------------------------------------------
async function sendKycWebhook(providerRef: string) {
  const body = JSON.stringify({ id: randomUUID(), type: "verification.completed", providerRef, created: Math.floor(Date.now() / 1000) });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", process.env.KYC_WEBHOOK_SECRET!).update(`${t}.${body}`).digest("hex");
  const res = await fetch(`${BASE}/api/webhooks/kyc`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-kyc-signature": `t=${t},v1=${sig}` },
    body,
  });
  if (!res.ok) throw new Error(`kyc webhook ${res.status}`);
}

// ---- scenes --------------------------------------------------------------------------------
async function intro() {
  await titleCard("FinTech Secure SaaS", "Secure subscription billing — demo walkthrough", "intro1");
  await go("/");
  await chip("Public");
  await beat("intro2", async () => {
    await dwell(2500);
    await scrollBy(500);
  });
  await beat("landing", async () => {
    await go("/pricing");
    await pointAt(page.getByText("$19.00").first());
    await pointAt(page.getByText("$49.00").first());
  });
}

async function customer() {
  await titleCard("1 · Customer", "Register, pay on Stripe, manage the subscription", "custTitle");
  await chip("Customer · Dana");
  await beat("register", async () => {
    await page.context().clearCookies();
    await go("/register");
    await type(page.locator('[data-testid="register-form"] input[name="email"]'), DANA);
    await type(page.getByTestId("register-password"), DANA_PASSWORD, 30);
    await click(page.getByTestId("register-form").locator('button[type="submit"]'));
    await page.waitForURL(/\/login/, { timeout: 30_000 });
  });
  await beat("login", () => login(DANA, DANA_PASSWORD));
  await beat("billingEmpty", async () => {
    await go("/billing");
    await dwell(1500);
  });
  await beat("pricing", async () => {
    await go("/pricing");
    await click(page.getByTestId("subscribe-button").first().locator("button"));
    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  });
  await page.waitForLoadState("domcontentloaded");
  await chip("Stripe Checkout (hosted)");
  // Stripe's Payment Element lives in an iframe; card fields appear after choosing "Card".
  let pay: Frame | undefined;
  await beat("stripePage", async () => {
    await drawOverlay();
    for (let i = 0; i < 40 && !pay; i++) {
      for (const f of page.frames()) {
        if (await f.locator('div[role="button"]', { hasText: "Cash App" }).count().catch(() => 0)) pay = f;
      }
      if (!pay) await sleep(500);
    }
    if (!pay) throw new Error("Stripe payment element not found");
    const number = pay.locator('input[name="number"]');
    if (!(await number.isVisible().catch(() => false))) await click(pay.locator('div[role="button"]', { hasText: "Card" }).first());
    await number.waitFor({ timeout: 30_000 });
  });
  await beat("stripeCard", async () => {
    const f = pay!;
    await type(f.locator('input[name="number"]'), ["4242", "4242", "4242", "4242"].join(""), 70);
    await type(f.locator('input[name="expiry"]'), "1234", 90);
    await type(f.locator('input[name="cvc"]'), "123", 90);
    const name = f.locator('input[name="name"]');
    if (await name.isVisible().catch(() => false)) await type(name, "Dana Demo", 50);
    const country = f.locator('select[name="country"]');
    if (await country.isVisible().catch(() => false)) await country.selectOption("US").catch(() => undefined);
    const zip = f.locator('input[name="postalCode"]');
    if (await zip.waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false)) await type(zip, "10001", 80);
    const linkOptIn = f.locator('input[name="linkOptIn"]');
    if (await linkOptIn.isChecked().catch(() => false)) await linkOptIn.uncheck().catch(() => undefined);
  });
  await click(pay!.getByTestId("payment-form-submit-button"));
  const appOrigin = new URL(BASE).origin;
  await page.waitForURL((u) => u.origin === appOrigin && u.pathname === "/billing/success", { timeout: 90_000 });
  await chip("Customer · Dana");
  await beat("success", () => drawOverlay());
  await beat("successActive", async () => {
    await page.getByTestId("active-state").waitFor({ timeout: 90_000 });
    await drawOverlay();
  });
  await beat("billingActive", async () => {
    await go("/billing");
    await pointAt(page.getByTestId("entitlement-badge"));
    await pointAt(page.getByTestId("card-display"));
    await scrollBy(450);
    await pointAt(page.getByTestId("invoice-table"));
  });
  await beat("portal", async () => {
    await go("/billing");
    await click(page.getByTestId("portal-button").locator("button"));
    await page.waitForURL(/billing\.stripe\.com/, { timeout: 60_000 });
    await page.waitForLoadState("domcontentloaded");
    await chip("Stripe Customer Portal (hosted)");
    await dwell(3000);
  });
  await chip("Customer · Dana");
  await beat("portalBack", () => go("/billing"));
  await beat("cancel", async () => {
    await click(page.getByTestId("cancel-open"));
    await page.getByTestId("cancel-dialog").waitFor();
    await dwell(1500);
    await click(page.getByTestId("cancel-confirm"));
    await page.getByTestId("cancel-done").waitFor({ timeout: 30_000 });
  });
  await beat("cancelled", async () => {
    for (let i = 0; i < 20; i++) {
      await go("/billing");
      if (await page.getByTestId("reactivate-button").isVisible().catch(() => false)) break;
      await sleep(1500);
    }
    await pointAt(page.getByTestId("entitlement-badge"));
  });
  await beat("reactivate", async () => {
    await click(page.getByTestId("reactivate-button").locator("button"));
    for (let i = 0; i < 20; i++) {
      await sleep(1500);
      await go("/billing");
      if (await page.getByTestId("cancel-open").isVisible().catch(() => false)) break;
    }
    await pointAt(page.getByTestId("entitlement-badge"));
  });

  // KYC via the mock provider; the hosted page is played by the recorder.
  let providerRef = "";
  await page.route("**/kyc/mock**", async (route) => {
    providerRef = new URL(route.request().url()).searchParams.get("ref") ?? "";
    await route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;height:100vh;display:grid;place-items:center;background:#f1f5f9;font-family:system-ui">
        <div style="background:#fff;padding:40px 48px;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.1);max-width:560px;text-align:center">
        <div style="font-size:13px;letter-spacing:2px;color:#64748b">SIMULATED IDENTITY PROVIDER · DEMO STAND-IN</div>
        <h1 style="font-size:30px;margin:14px 0">Verify your identity</h1>
        <p style="color:#475569;font-size:18px">Document and selfie capture happen here, on the provider's site.<br>Nothing is uploaded to FinTech Secure SaaS.</p>
        <div style="margin-top:24px;padding:12px 20px;border-radius:10px;background:#dcfce7;color:#166534;font-weight:600">Checks submitted ✓</div></div></body></html>`,
    });
  });
  await beat("kyc", async () => {
    await go("/kyc");
    await click(page.getByTestId("kyc-start"));
    await page.waitForURL(/\/kyc\/mock/, { timeout: 30_000 });
  });
  await chip("Identity provider (simulated)");
  await beat("kycProvider", async () => {
    await drawOverlay();
    await sleep(2500);
    if (!providerRef) throw new Error("no provider ref captured");
    await sendKycWebhook(providerRef);
  });
  await page.unroute("**/kyc/mock**");
  await chip("Customer · Dana");
  await beat("kycPending", async () => {
    await go("/kyc");
    await pointAt(page.getByTestId("customer-kyc-card"));
  });

  await chip("Customer · Bob");
  await beat("graceIntro", () => login("cu-b@example.test"));
  await beat("grace", async () => {
    await go("/billing");
    await pointAt(page.getByTestId("entitlement-banner"));
    await pointAt(page.getByTestId("portal-button").locator("button"));
  });
  await beat("notFound", async () => {
    await go("/finance");
    await dwell(2500);
  });
}

let danaAccountId = "";

async function supportStaff() {
  await chip("Support · Sam");
  await beat("supLookup", async () => {
    await go("/support");
    await type(page.getByTestId("lookup-query"), DANA);
    await click(page.getByTestId("lookup-submit"));
    await page.getByTestId("lookup-result-row").first().waitFor({ timeout: 30_000 });
  });
  await beat("supDetail", async () => {
    const row = page.getByTestId("lookup-result-row").first();
    const link = row.locator("a").first();
    await click((await link.count()) ? link : row);
    await page.getByTestId("support-customer-detail").waitFor({ timeout: 30_000 });
    danaAccountId = new URL(page.url()).pathname.split("/").pop() ?? "";
    await drawOverlay();
    await pointAt(page.getByTestId("support-payment-status"));
    await pointAt(page.getByTestId("support-card"));
    await scrollBy(400);
  });
  await beat("supRefund", async () => {
    await click(page.getByTestId("refund-request-open"));
    await page.getByTestId("refund-request-form").waitFor();
    await selectFirstReal(page.getByTestId("refund-invoice"));
    await type(page.getByTestId("refund-amount"), "15.00", 120);
    await click(page.getByTestId("refund-request-submit"));
    await page.getByTestId("refund-request-success").waitFor({ timeout: 30_000 });
  });
  await beat("supRefundDone", () => pointAt(page.getByTestId("refund-request-success")));
  await beat("supNotFound", async () => {
    await go("/finance/refunds");
    await dwell(2000);
  });
}

async function finance() {
  await titleCard("3 · Finance", "Approve a refund with step-up, export, audit", "finTitle");
  await chip("Finance · Fatima");
  await login("fin-1@example.test", PASSWORD, { enrol: "finLogin" });
  await beat("finDash", async () => {
    await go("/finance");
    await dwell(1500);
    await scrollBy(500);
  });
  await beat("finQueue", async () => {
    await go("/finance/refunds");
    await pointAt(page.getByTestId("refund-row").first());
  });
  await beat("finApprove", async () => {
    await click(page.locator('[data-testid^="approve-open-"]').first());
    await page.getByTestId("approve-refund-dialog").waitFor();
    await type(page.getByTestId("approve-confirm-text"), "REFUND", 140);
    const amount = page.getByTestId("approve-amount");
    if (await amount.isVisible().catch(() => false)) await pointAt(amount);
    await click(page.getByTestId("approve-refund-submit"));
  });
  await stepUpIfAsked("fin-1@example.test", "approve-step-up", "finStepUp");
  await beat("finApproved", async () => {
    await page.getByTestId("approve-refund-done").waitFor({ timeout: 60_000 }).catch(() => undefined);
    await sleep(4000);
    await go("/finance/refunds");
    // The executed refund leaves the pending queue; point at the queue panel.
    await pointAt(page.getByTestId("refund-queue"));
  });
  await beat("finCustomer", async () => {
    await go(`/finance/customers/${danaAccountId}`);
    await pointAt(page.getByTestId("finance-customer-detail"));
    await scrollBy(450);
  });
  await beat("finExport", async () => {
    await go("/finance");
    const exp = page.getByTestId("reconciliation-export");
    await pointAt(exp);
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 8)}01`;
    await pointAt(page.getByTestId("export-from"));
    await page.getByTestId("export-from").fill(monthStart);
    await page.getByTestId("export-to").fill(today);
    await click(page.getByTestId("export-submit"));
    const confirm = page.getByTestId("export-confirm");
    if (await confirm.isVisible({ timeout: 4000 }).catch(() => false)) await click(confirm);
    await stepUpIfAsked("fin-1@example.test", "export-step-up");
    await dwell(2000);
  });
  await beat("finAudit", async () => {
    await go("/finance/audit");
    await pointAt(page.getByTestId("audit-event-list"));
  });
  await beat("finNotFound", async () => {
    await go("/admin/users");
    await dwell(2000);
  });
}

async function admin() {
  await titleCard("4 · Admin", "Users, webhooks, KYC, overrides, audit trail", "admTitle");
  await chip("Admin · Alex");
  await login("adm-1@example.test", PASSWORD, { enrol: "admLogin" });
  await beat("admHome", async () => {
    await go("/admin");
    await dwell(2500);
  });
  await beat("admUsers", async () => {
    await go("/admin/users");
    await pointAt(page.getByTestId("admin-users-table"));
  });
  await beat("admWebhooks", async () => {
    await go("/admin/webhooks");
    await pointAt(page.getByTestId("webhooks-table"));
    await scrollBy(400);
  });
  await beat("admKyc", async () => {
    await go("/admin/kyc");
    await click(page.locator('[data-testid^="kyc-decide-open-"]').first());
    await page.getByTestId("kyc-decision-form").waitFor();
    await page.getByTestId("kyc-decision").selectOption({ index: 0 }).catch(() => undefined);
    const decision = page.getByTestId("kyc-decision");
    const approve = await decision.locator("option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).find((v) => /approve/i.test(v)));
    if (approve) await decision.selectOption(approve);
    await selectFirstReal(page.getByTestId("kyc-reason"));
  });
  await beat("admKycDone", async () => {
    await click(page.getByTestId("kyc-decision-submit"));
    await dwell(2500);
  });
  await beat("admAccess", async () => {
    await go("/admin/access-review");
    await click(page.getByTestId("access-review-export"));
    const confirm = page.getByTestId("access-review-confirm");
    if (await confirm.isVisible({ timeout: 4000 }).catch(() => false)) await click(confirm);
    await stepUpIfAsked("adm-1@example.test", "access-review-step-up");
    await page.getByTestId("access-review-result").waitFor({ timeout: 30_000 }).catch(() => undefined);
  });
  const bobAccount = await accountIdOf("cu-b@example.test");
  await beat("admOverride", async () => {
    await go(`/admin/accounts/${bobAccount}`);
    await pointAt(page.getByTestId("entitlement-badge").or(page.getByTestId("admin-account-page")).first());
    await page.getByTestId("override-state").selectOption("ACTIVE").catch(() => undefined);
    await type(page.getByTestId("override-reason"), "Bank transfer confirmed by Finance; access restored until it clears.", 25);
    const expires = page.getByTestId("override-expires");
    const inFiveDays = new Date(Date.now() + 5 * 86_400_000);
    const local = new Date(inFiveDays.getTime() - inFiveDays.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    await expires.fill(local);
  });
  await beat("admOverrideConfirm", async () => {
    await click(page.getByTestId("override-submit"));
    await type(page.getByTestId("override-confirm-text"), "OVERRIDE", 140);
    await click(page.getByTestId("override-confirm"));
    await stepUpIfAsked("adm-1@example.test", "override-step-up");
  });
  await beat("admOverrideDone", async () => {
    await sleep(2000);
    await go(`/admin/accounts/${bobAccount}`);
    await pointAt(page.getByTestId("manual-override-badge"));
  });
  await beat("admAudit", async () => {
    await go("/admin/audit");
    await pointAt(page.getByTestId("audit-chain-status"));
    await pointAt(page.getByTestId("audit-event-list"));
    await scrollBy(500);
  });
}

async function outro() {
  await titleCard("Recap", "Card data on Stripe · webhook-driven access · least privilege · audited", "outro1");
  await titleCard("FinTech Secure SaaS", "FT-01 … FT-30 security tests · Stripe TEST MODE", "outro2");
}

// ---- main ----------------------------------------------------------------------------------
async function main() {
  clips = prepareAll();
  const run = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = path.join(DEMO_DIR, run);
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ channel: "chrome", headless: args.get("headed") !== "true" });
  const context = await browser.newContext({
    viewport: SIZE,
    recordVideo: { dir: outDir, size: SIZE },
    acceptDownloads: true,
    locale: "en-US",
  });
  page = await context.newPage();
  t0 = Date.now();
  page.on("load", () => void drawOverlay());
  page.on("response", (res) => {
    const u = new URL(res.url());
    if (u.origin === BASE && u.pathname.startsWith("/api/") && res.status() >= 400 && u.pathname !== "/api/me") {
      void res.text().then((t) => console.warn(`API ${res.request().method()} ${u.pathname} -> ${res.status()} ${t.slice(0, 300)}`)).catch(() => undefined);
    }
  });
  // React can re-render <html> (e.g. not-found); keep the overlay present.
  const ticker = setInterval(() => void drawOverlay(), 1000);

  let failed: unknown = null;
  try {
    if (ONLY.has("intro")) await intro();
    if (ONLY.has("customer")) await customer();
    if (ONLY.has("support")) {
      await titleCard("2 · Support", "Look up, view a limited profile, request a refund", "supTitle");
      await chip("Support · Sam");
      await say("supLogin").then((w) => w());
      await login("sup-1@example.test", PASSWORD, { enrol: "mfaEnrol", code: "mfaCode" });
      await supportStaff();
    }
    if (ONLY.has("finance")) {
      if (!danaAccountId) danaAccountId = await accountIdOf(DANA);
      await finance();
    }
    if (ONLY.has("admin")) await admin();
    if (ONLY.has("outro")) await outro();
  } catch (error) {
    failed = error;
    await page.screenshot({ path: path.join(outDir, "failure.png") }).catch(() => undefined);
    console.error("demo failed at", page.url(), error);
  } finally {
    clearInterval(ticker);
    const video = page.video();
    await context.close();
    await browser.close();
    await prisma.$disconnect();
    const videoPath = video ? await video.path() : null;
    fs.writeFileSync(path.join(outDir, "timeline.json"), JSON.stringify({ video: videoPath, cues }, null, 2));
    console.log(`video: ${videoPath}\ntimeline: ${path.join(outDir, "timeline.json")}`);
  }
  if (failed) process.exit(1);
}

void main();
