"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Banner, Button, Field, Input } from "@/components/pulse/ui";
import { safeNextPath } from "@/lib/access";
import { shouldTrustDeviceNow } from "@/lib/two-step-device";

export function LinkError() {
  const params = useSearchParams();
  if (params.get("error") !== "link") return null;
  return (
    <p className="rounded-2xl border border-red bg-card px-4 py-3 text-sm text-ink">
      That link is invalid or has expired. Ask for a new invite, or request another password email.
    </p>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const stay = form.get("stay") === "on";
    const nextPath = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    const supabase = createClient();
    const { error: passwordError } = await supabase.auth.signInWithPassword({ email, password });
    if (passwordError) {
      setPending(false);
      setError("Those details were not recognised. Try again, or use Forgot password if you have not set one yet.");
      return;
    }
    if (stay) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const hash = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      document.cookie = `pulse-device=${hash}; Path=/; Max-Age=604800; SameSite=Lax`;
      const { data: due } = await supabase.rpc("two_step_due");
      if (shouldTrustDeviceNow(true, due === true)) await supabase.rpc("trust_device", { p_hash: hash });
    } else {
      document.cookie = "pulse-device=; Path=/; Max-Age=0; SameSite=Lax";
    }
    setPending(false);
    setMessage("Signed in.");
    router.push(nextPath);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {message ? <Banner tone="success">{message}</Banner> : null}
      <Field label="Email">
        <Input name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input name="stay" type="checkbox" className="size-5" />
        Stay signed in for 7 days
      </label>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Please wait..." : "Sign in"}
      </Button>
      <p className="text-sm leading-6 text-grey">
        <Link href="/login/forgot" className="hover-link font-semibold text-ink underline decoration-red underline-offset-4">
          Forgot password?
        </Link>{" "}
        Use this if you have not chosen a password yet. Invites and sign-in are limited to @jordanfitness.com.
      </p>
    </form>
  );
}
