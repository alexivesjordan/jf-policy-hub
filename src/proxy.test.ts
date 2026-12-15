import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

describe("customer upload routes stay public", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  it("does not send sign or register to login when Supabase env is set", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    globalThis.fetch = async (input) => {
      const href = String(input instanceof Request ? input.url : input);
      if (href.includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ message: "no session" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    };

    const sign = await proxy(new NextRequest("https://pulse.example/api/access/media/sign", { method: "POST" }));
    const register = await proxy(new NextRequest("https://pulse.example/api/access/media/register", { method: "POST" }));
    const track = await proxy(new NextRequest("https://pulse.example/track/example-token"));
    const media = await proxy(new NextRequest("https://pulse.example/api/track/media/example-token/photo"));
    const sales = await proxy(new NextRequest("https://pulse.example/sales/installs"));

    assert.equal(sign.headers.get("location"), null);
    assert.equal(register.headers.get("location"), null);
    assert.equal(track.headers.get("location"), null);
    assert.equal(media.headers.get("location"), null);
    assert.match(sales.headers.get("location") ?? "", /\/login/);
  });
});

function sessionCookie() {
  const payload = Buffer.from(JSON.stringify({ exp: 2_000_000_000, sub: "11111111-1111-4111-8111-111111111111", role: "authenticated" })).toString("base64url");
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const session = {
    access_token: `${header}.${payload}.sig`,
    refresh_token: "refresh-token-value",
    expires_at: 2_000_000_000,
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      aud: "authenticated",
      role: "authenticated",
      email: "due@jordanfitness.com",
    },
  };
  return `sb-example-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

describe("a due user is not sent to Settings", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  it("keeps the requested page and fails closed on protected API and server actions", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    globalThis.fetch = async (input) => {
      const href = String(input instanceof Request ? input.url : input);
      if (href.includes("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "11111111-1111-4111-8111-111111111111",
            aud: "authenticated",
            role: "authenticated",
            email: "due@jordanfitness.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (href.includes("/rpc/two_step_due")) {
        return new Response("true", { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/rpc/device_trusted")) {
        return new Response("false", { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    };

    const cookie = sessionCookie();
    const page = await proxy(new NextRequest("https://pulse.example/sales/installs", { headers: { cookie } }));
    const security = await proxy(new NextRequest("https://pulse.example/settings/account/security", { headers: { cookie } }));
    const preview = await proxy(new NextRequest("https://pulse.example/two-step-preview", { headers: { cookie } }));
    const media = await proxy(new NextRequest("https://pulse.example/api/access/media/sign", { method: "POST", headers: { cookie } }));
    const cron = await proxy(new NextRequest("https://pulse.example/api/sales/radar/ingest", { headers: { cookie } }));
    const webhook = await proxy(new NextRequest("https://pulse.example/api/orbit/inbound-email", { method: "POST", headers: { cookie } }));
    const signOut = await proxy(new NextRequest("https://pulse.example/auth/sign-out", { method: "POST", headers: { cookie } }));
    const trust = await proxy(new NextRequest("https://pulse.example/auth/two-step/trust", { method: "POST", headers: { cookie } }));
    const api = await proxy(new NextRequest("https://pulse.example/api/logistics/pack-estimate", { headers: { cookie } }));
    const action = await proxy(
      new NextRequest("https://pulse.example/sales/installs", { method: "POST", headers: { cookie, "next-action": "abc" } }),
    );

    assert.equal(page.headers.get("location"), null);
    assert.notEqual(page.status, 403);
    assert.equal(security.headers.get("location"), null);
    assert.equal(preview.status, 200);
    assert.equal(media.status, 200);
    assert.equal(cron.status, 200);
    assert.equal(webhook.status, 200);
    assert.equal(signOut.status, 200);
    assert.equal(trust.status, 200);
    assert.equal(api.status, 403);
    assert.equal(action.status, 403);
    assert.deepEqual(await api.json(), { ok: false, error: "two_step_required" });
    assert.equal(api.headers.get("location"), null);
    assert.equal(String(api.headers.get("location") ?? "").includes("/settings"), false);
  });
});

describe("a field engineer follows pulse grants", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  function installFetch(operationsView: boolean) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    globalThis.fetch = async (input, init) => {
      const href = String(input instanceof Request ? input.url : input);
      if (href.includes("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "11111111-1111-4111-8111-111111111111",
            aud: "authenticated",
            role: "authenticated",
            email: "ben.coe@jordanfitness.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (href.includes("/rpc/two_step_due") || href.includes("/rpc/guest_home_only")) {
        return new Response("false", { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/rpc/install_field_role")) {
        return new Response(JSON.stringify("engineer"), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/rpc/workspace_can")) {
        const body = typeof init?.body === "string" ? init.body : "";
        const allowed = body.includes("operations") && operationsView;
        return new Response(allowed ? "true" : "false", { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    };
  }

  it("opens Logistics and keeps an Operations grant on the office", async () => {
    installFetch(true);
    const cookie = sessionCookie();
    const logistics = await proxy(new NextRequest("https://pulse.example/logistics/commercial-invoices", { headers: { cookie } }));
    const operations = await proxy(new NextRequest("https://pulse.example/operations", { headers: { cookie } }));
    const documents = await proxy(new NextRequest("https://pulse.example/operations/documents", { headers: { cookie } }));
    const people = await proxy(new NextRequest("https://pulse.example/people", { headers: { cookie } }));
    const sales = await proxy(new NextRequest("https://pulse.example/sales", { headers: { cookie } }));
    const service = await proxy(new NextRequest("https://pulse.example/service", { headers: { cookie } }));

    assert.equal(logistics.headers.get("location"), null);
    assert.equal(operations.headers.get("location"), null);
    assert.equal(documents.headers.get("location"), null);
    assert.equal(people.headers.get("location"), null);
    assert.equal(sales.headers.get("location"), null);
    assert.equal(service.headers.get("location"), null);
  });

  it("sends an engineer without Operations back to the field home", async () => {
    installFetch(false);
    const cookie = sessionCookie();
    const operations = await proxy(new NextRequest("https://pulse.example/operations/installs", { headers: { cookie } }));
    const logistics = await proxy(new NextRequest("https://pulse.example/logistics/pack-estimate", { headers: { cookie } }));

    assert.match(operations.headers.get("location") ?? "", /\/field$/);
    assert.equal(logistics.headers.get("location"), null);
  });
});
