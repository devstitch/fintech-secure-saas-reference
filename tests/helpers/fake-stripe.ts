import { randomBytes } from "node:crypto";
import { createStripeClientForTests, resetStripeClientForTests, setStripeClientForTests } from "@/server/payments/stripe-client";

/**
 * In-memory Stripe for tests (FJ6+). Speaks the real HTTP API shapes the SDK uses, so the SDK
 * itself is exercised — no network, no real account (docs/fintech/09 §2, CI row).
 *
 * - Idempotency: a POST repeated with the same Idempotency-Key returns the stored response and
 *   creates nothing new (Stripe's behaviour, P9).
 * - Failure injection: failNext(match, kind) makes the next matching request fail once.
 * - Every call is recorded with method, path, parsed form and idempotency key.
 * - Tests mutate objects directly (fake.objects) to simulate what Stripe "currently" says.
 */
type Obj = Record<string, unknown> & { id: string; object: string };
export type FakeCall = { method: string; path: string; form: Record<string, string>; query: Record<string, string[]>; idempotencyKey: string | null };
type Failure = { match: RegExp; kind: "network" | "lost" | number; code?: string };

export class FakeStripe {
  objects = new Map<string, Obj>();
  calls: FakeCall[] = [];
  private idem = new Map<string, { status: number; body: unknown }>();
  private failures: Failure[] = [];
  private seq = 0;
  readonly client = createStripeClientForTests(this.fetch.bind(this) as typeof fetch);

  /** Route getStripe() to this fake until reset(). */
  install(): this {
    setStripeClientForTests(this.client);
    return this;
  }
  static reset(): void {
    resetStripeClientForTests();
  }

  /** Globally unique like real Stripe ids (tests share one database across FakeStripe instances). */
  id(prefix: string): string {
    this.seq += 1;
    return `${prefix}_fake${randomBytes(6).toString("hex")}${this.seq}`;
  }
  put<T extends Obj>(o: T): T {
    this.objects.set(o.id, o);
    return o;
  }
  get<T extends Obj = Obj>(id: string): T {
    const o = this.objects.get(id);
    if (!o) throw new Error(`fake stripe: no object ${id}`);
    return o as T;
  }
  /** "network": fail before Stripe sees it; "lost": Stripe applies it, the response never arrives. */
  failNext(match: RegExp, kind: "network" | "lost" | number = 500, code?: string): void {
    this.failures.push({ match, kind, code });
  }
  writes(path?: RegExp): FakeCall[] {
    return this.calls.filter((c) => c.method !== "GET" && (!path || path.test(c.path)));
  }

  // ---- seeding helpers used by tests --------------------------------------------------------
  subscription(over: Partial<Obj> & { customer: string; price: string }): Obj {
    const now = Math.floor(Date.now() / 1000);
    const { customer, price, ...rest } = over;
    return this.put({
      id: this.id("sub"),
      object: "subscription",
      status: "active",
      customer,
      cancel_at_period_end: false,
      created: now,
      metadata: {},
      items: { object: "list", data: [{ id: this.id("si"), object: "subscription_item", current_period_end: now + 30 * 86400, price: { id: price, object: "price" } }] },
      ...rest,
    });
  }
  invoice(over: Partial<Obj> & { customer: string }): Obj {
    const now = Math.floor(Date.now() / 1000);
    return this.put({
      id: this.id("in"),
      object: "invoice",
      status: "paid",
      amount_due: 1900,
      amount_paid: 1900,
      currency: "usd",
      hosted_invoice_url: "https://invoice.stripe.com/i/fake",
      period_start: now - 30 * 86400,
      period_end: now,
      created: now,
      payments: { object: "list", data: [] },
      last_finalization_error: null,
      ...over,
    });
  }

  // ---- HTTP --------------------------------------------------------------------------------
  private json(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_fake" } });
  }
  private err(status: number, message: string, code?: string): Response {
    return this.json(status, { error: { type: status === 404 ? "invalid_request_error" : "api_error", message, code } });
  }

  private async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const form = Object.fromEntries(new URLSearchParams(typeof init?.body === "string" ? init.body : "").entries());
    const query: Record<string, string[]> = {};
    for (const [k, v] of url.searchParams.entries()) (query[k] ??= []).push(v);
    const idempotencyKey = headers.get("idempotency-key");
    const path = url.pathname;
    this.calls.push({ method, path, form, query, idempotencyKey });

    const failIdx = this.failures.findIndex((f) => f.match.test(`${method} ${path}`));
    let lose = false;
    if (failIdx >= 0) {
      const [f] = this.failures.splice(failIdx, 1);
      if (f!.kind === "network") throw new TypeError("fetch failed (fake network error)");
      if (f!.kind === "lost") lose = true;
      else return this.err(f!.kind, "injected failure", f!.code);
    }

    const replayKey = idempotencyKey && method !== "GET" ? `${method} ${path} ${idempotencyKey}` : null;
    if (replayKey && this.idem.has(replayKey)) {
      const r = this.idem.get(replayKey)!;
      return this.json(r.status, r.body);
    }
    const [status, body] = this.handle(method, path, form, query);
    if (replayKey && status < 500) this.idem.set(replayKey, { status, body });
    if (lose) throw new TypeError("fetch failed (fake: response lost after Stripe applied the request)");
    return status >= 400 ? this.err(status, String((body as { message?: string })?.message ?? "error"), (body as { code?: string })?.code) : this.json(status, body);
  }

  private meta(form: Record<string, string>, prefix = "metadata"): Record<string, string> {
    const out: Record<string, string> = {};
    // Plain string parsing of "<prefix>[<key>]" (no regex built from input).
    const start = `${prefix}[`;
    for (const [k, v] of Object.entries(form)) {
      if (!k.startsWith(start) || !k.endsWith("]")) continue;
      const key = k.slice(start.length, -1);
      if (key && !key.includes("[") && !key.includes("]")) out[key] = v;
    }
    return out;
  }

  private handle(method: string, path: string, form: Record<string, string>, query: Record<string, string[]>): [number, unknown] {
    const seg = path.replace(/^\/v1\//, "").split("/");
    const missing = (id: string): [number, unknown] => [404, { message: `No such object: '${id}'`, code: "resource_missing" }];
    const existing = (id: string) => this.objects.get(id);

    // Generic retrieve: GET /v1/<collection>/<id>
    if (method === "GET" && seg.length === 2 && seg[1] && !seg[1].includes("?")) {
      if (seg[0] === "events" && seg[1] === "") return [200, this.listEvents(query)];
      const obj = existing(seg[1]) as Record<string, unknown> | undefined;
      if (!obj) return missing(seg[1]);
      // Like the real API: an invoice's `payments` list is returned only when expanded.
      if (obj.object === "invoice" && !(query["expand[]"] ?? query["expand[0]"] ?? []).includes("payments")) {
        return [200, Object.fromEntries(Object.entries(obj).filter(([k]) => k !== "payments"))];
      }
      return [200, obj];
    }
    const now = Math.floor(Date.now() / 1000);
    switch (`${method} ${seg[0]}${seg[1] ? "/:id" : ""}${seg[2] ? "/" + seg[2] : ""}`) {
      case "POST customers":
        return [200, this.put({ id: this.id("cus"), object: "customer", email: form.email ?? null, name: form.name ?? null, metadata: this.meta(form), created: now })];
      case "POST checkout/:id":
        if (seg[1] === "sessions") {
          return [200, this.put({
            id: this.id("cs_test"), object: "checkout.session", mode: form.mode, customer: form.customer,
            client_reference_id: form.client_reference_id, metadata: this.meta(form),
            subscription_metadata: this.meta(form, "subscription_data[metadata]"),
            line_items_price: form["line_items[0][price]"], line_items_quantity: form["line_items[0][quantity]"],
            success_url: form.success_url, cancel_url: form.cancel_url, status: "open", payment_status: "unpaid",
            subscription: null, url: `https://checkout.stripe.com/c/pay/fake_${this.seq}`,
          })];
        }
        break;
      case "GET checkout/:id/" + (seg[2] ?? ""): {
        const cs = seg[2] ? existing(seg[2]) : undefined;
        return cs ? [200, cs] : missing(seg[2] ?? "");
      }
      case "POST billing_portal/:id":
        if (seg[1] === "sessions") {
          return [200, this.put({ id: this.id("bps"), object: "billing_portal.session", customer: form.customer, return_url: form.return_url, url: `https://billing.stripe.com/p/session/fake_${this.seq}` })];
        }
        break;
      case "POST subscriptions/:id": {
        const sub = existing(seg[1]!);
        if (!sub) return missing(seg[1]!);
        if (form.cancel_at_period_end !== undefined) sub.cancel_at_period_end = form.cancel_at_period_end === "true";
        return [200, sub];
      }
      case "DELETE subscriptions/:id": {
        const sub = existing(seg[1]!);
        if (!sub) return missing(seg[1]!);
        sub.status = "canceled";
        sub.canceled_at = now;
        return [200, sub];
      }
      case "POST refunds": {
        const refund = this.put({ id: this.id("re"), object: "refund", amount: Number(form.amount), payment_intent: form.payment_intent ?? null, charge: form.charge ?? null, reason: form.reason ?? null, status: "pending", metadata: this.meta(form), created: now });
        return [200, refund];
      }
      case "GET refunds": {
        const charge = query.charge?.[0];
        const data = [...this.objects.values()].filter((o) => o.object === "refund" && (!charge || o.charge === charge));
        return [200, { object: "list", data, has_more: false, url: "/v1/refunds" }];
      }
      case "GET events":
        return [200, this.listEvents(query)];
      case "GET prices": {
        const keys = Object.entries(query).filter(([k]) => k.startsWith("lookup_keys")).flatMap(([, v]) => v);
        const data = [...this.objects.values()].filter((o) => o.object === "price" && o.active && keys.includes(o.lookup_key as string));
        return [200, { object: "list", data: data.slice(0, 1), has_more: false, url: "/v1/prices" }];
      }
      case "POST prices": {
        if (form.transfer_lookup_key === "true") {
          for (const o of this.objects.values()) if (o.object === "price" && o.lookup_key === form.lookup_key) o.lookup_key = null;
        }
        return [200, this.put({ id: this.id("price"), object: "price", active: true, product: form.product, unit_amount: Number(form.unit_amount), currency: form.currency, recurring: { interval: form["recurring[interval]"] }, lookup_key: form.lookup_key ?? null, metadata: this.meta(form) })];
      }
      case "POST prices/:id": {
        const price = existing(seg[1]!);
        if (!price) return missing(seg[1]!);
        if (form.active !== undefined) price.active = form.active === "true";
        return [200, price];
      }
      case "POST products/:id": {
        const product = existing(seg[1]!);
        if (!product) return missing(seg[1]!);
        if (form.name) product.name = form.name;
        return [200, product];
      }
      case "POST products":
        return [200, this.put({ id: form.id ?? this.id("prod"), object: "product", name: form.name, metadata: this.meta(form) })];
      default:
        break;
    }
    return [400, { message: `fake stripe: unhandled ${method} ${path}` }];
  }

  /** GET /v1/events with delivery_success, created[gte]/[lte] and types[] filters. */
  private listEvents(query: Record<string, string[]>) {
    const gte = Number(query["created[gte]"]?.[0] ?? 0);
    const lte = Number(query["created[lte]"]?.[0] ?? Number.MAX_SAFE_INTEGER);
    const types = query["types[]"] ?? Object.entries(query).filter(([k]) => /^types\[\d+\]$/.test(k)).flatMap(([, v]) => v);
    const undelivered = query.delivery_success?.[0] === "false";
    const data = [...this.objects.values()]
      .filter((o) => o.object === "event")
      .filter((e) => (e.created as number) >= gte && (e.created as number) <= lte)
      .filter((e) => !types.length || types.includes(e.type as string))
      .filter((e) => !undelivered || e.delivered === false)
      .sort((a, b) => (b.created as number) - (a.created as number));
    return { object: "list", data, has_more: false, url: "/v1/events" };
  }
}
