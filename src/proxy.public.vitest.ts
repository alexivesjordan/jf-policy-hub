import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

describe("order tracker routes stay public", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  it("does not send the customer page or its photos to login", async () => {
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

    const track = await proxy(new NextRequest("https://pulse.example/track/example-token"));
    const media = await proxy(new NextRequest("https://pulse.example/api/track/media/example-token/photo"));
    const sales = await proxy(new NextRequest("https://pulse.example/sales/orders"));

    expect(track.headers.get("location")).toBeNull();
    expect(media.headers.get("location")).toBeNull();
    expect(sales.headers.get("location") ?? "").toMatch(/\/login/);
  });

  it("sends a signed-out visit to login and keeps the public waiver and auth routes", async () => {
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

    const home = await proxy(new NextRequest("https://pulse.example/"));
    const installs = await proxy(new NextRequest("https://pulse.example/sales/installs?tab=open"));
    const duplicate = await proxy(new NextRequest("https://pulse.example/operations?next=/admin&next=/login"));
    const waiver = await proxy(new NextRequest("https://pulse.example/waiver/public-token"));
    const confirm = await proxy(new NextRequest("https://pulse.example/auth/confirm?type=recovery&token_hash=hashed"));
    const callback = await proxy(new NextRequest("https://pulse.example/auth/callback?code=pkce"));

    expect(new URL(home.headers.get("location") ?? "", "https://pulse.example").pathname).toBe("/login");
    expect(new URL(home.headers.get("location") ?? "", "https://pulse.example").searchParams.get("next")).toBeNull();
    const installUrl = new URL(installs.headers.get("location") ?? "", "https://pulse.example");
    expect(installUrl.pathname).toBe("/login");
    expect(installUrl.searchParams.get("next")).toBe("/sales/installs");
    const duplicateUrl = new URL(duplicate.headers.get("location") ?? "", "https://pulse.example");
    expect(duplicateUrl.pathname).toBe("/login");
    expect(duplicateUrl.searchParams.get("next")).toBe("/operations");
    expect(waiver.headers.get("location")).toBeNull();
    expect(confirm.headers.get("location")).toBeNull();
    expect(callback.headers.get("location")).toBeNull();
  });

  it("writes refreshed Supabase session cookies back onto the response", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
    globalThis.fetch = async (input, init) => {
      const href = String(input instanceof Request ? input.url : input);
      if (href.includes("/auth/v1/token")) {
        expect(init?.method ?? "GET").toBe("POST");
        return new Response(JSON.stringify({
          access_token: refreshedAccessToken(),
          refresh_token: "refreshed-token",
          expires_in: 3600,
          expires_at: 2_000_000_000,
          token_type: "bearer",
          user: sessionUser(),
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/auth/v1/user")) {
        return new Response(JSON.stringify(sessionUser()), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/rpc/")) {
        return new Response("false", { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    };

    const response = await proxy(new NextRequest("https://pulse.example/sales", { headers: { cookie: expiredSessionCookie() } }));
    const setCookie = response.headers.getSetCookie().join(";");
    const encoded = setCookie.match(/sb-example-auth-token=base64-([^;]+)/)?.[1] ?? "";
    const session = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as { refresh_token?: string; access_token?: string };
    expect(response.headers.get("location")).toBeNull();
    expect(session.refresh_token).toBe("refreshed-token");
    expect(session.access_token).toBe(refreshedAccessToken());
  });
});

function sessionUser() {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "due@jordanfitness.com",
  };
}

function refreshedAccessToken() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ exp: 2_000_000_000, sub: sessionUser().id, role: "authenticated" })).toString("base64url");
  return `${header}.${payload}.refreshed`;
}

function expiredSessionCookie() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ exp: 1_700_000_000, sub: sessionUser().id, role: "authenticated" })).toString("base64url");
  const session = {
    access_token: `${header}.${payload}.sig`,
    refresh_token: "stale-refresh-token",
    expires_at: 1_700_000_000,
    expires_in: 0,
    token_type: "bearer",
    user: sessionUser(),
  };
  return `sb-example-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}
