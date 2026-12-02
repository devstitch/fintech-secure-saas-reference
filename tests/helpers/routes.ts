import fs from "node:fs";
import path from "node:path";
import { callRoute } from "./call-route";

/**
 * Discovers Route Handlers on disk so "every staff route" tests (FT-21, FT-23, step-up) cover
 * routes added in later phases automatically. The `action:` option is read from the source.
 */
export type DiscoveredRoute = {
  file: string;
  route: string; // e.g. /api/finance/customers/[id]
  methods: string[];
  action: string | null;
  handlers: Record<string, (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>>;
};

const root = path.resolve(__dirname, "../..");
const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"];
export const SAMPLE_ID = "00000000-0000-4000-8000-0000000000ff";

function walk(dir: string, out: string[] = []): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repo's own src/app/api
  if (!fs.existsSync(dir)) return out;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repo's own src/app/api
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name === "route.ts") out.push(full);
  }
  return out;
}

export async function discoverRoutes(prefixes: string[]): Promise<DiscoveredRoute[]> {
  const files = prefixes.flatMap((p) => walk(path.join(root, "src/app/api", p)));
  const routes: DiscoveredRoute[] = [];
  for (const file of files.sort()) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- discovered route file
    const src = fs.readFileSync(file, "utf8");
    const mod = (await import(file)) as Record<string, unknown>;
    const handlers = Object.fromEntries(
      // eslint-disable-next-line security/detect-object-injection -- keys are HTTP method names / typed matrix rows
      METHODS.filter((m) => typeof mod[m] === "function").map((m) => [m, mod[m]]),
    ) as DiscoveredRoute["handlers"];
    const rel = path.relative(path.join(root, "src/app"), path.dirname(file)).replace(/\\/g, "/");
    routes.push({
      file: path.relative(root, file).replace(/\\/g, "/"),
      route: `/${rel}`,
      methods: Object.keys(handlers),
      action: src.match(/action:\s*"([a-z-]+:[a-z-]+)"/)?.[1] ?? null,
      handlers,
    });
  }
  return routes;
}

/** Call a discovered route with a valid-looking request (Origin set, sample ids, empty JSON body). */
export function callDiscovered(r: DiscoveredRoute, method: string, cookie?: string): Promise<Response> {
  const concrete = r.route.replace(/\[[^\]]+\]/g, SAMPLE_ID);
  const params = Object.fromEntries([...r.route.matchAll(/\[([^\]]+)\]/g)].map((m) => [m[1]!, SAMPLE_ID]));
  const write = method !== "GET";
  // eslint-disable-next-line security/detect-object-injection -- keys are HTTP method names / typed matrix rows
  return callRoute(r.handlers[method] as never, {
    method,
    url: `http://localhost:3000${concrete}`,
    headers: {
      origin: "http://localhost:3000",
      ...(write ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: write ? "{}" : undefined,
    params,
  });
}
