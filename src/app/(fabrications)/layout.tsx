import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PageSkeleton } from "@/components/pulse/states";
import { getCurrentProfile } from "@/lib/auth";
import { canUseFabrications } from "@/lib/access";
import { isFixtureMode, isSupabaseConfigured } from "@/lib/env";
import { pulseModules } from "@/modules/registry";

export const instant = false;

export default function FabricationsLayout({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured() && !isFixtureMode()) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <h1 className="font-display text-4xl">Fabrications needs a database connection</h1>
      </main>
    );
  }
  return (
    <Suspense fallback={<div className="min-h-screen bg-paper p-6"><PageSkeleton /></div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/fabrications");
  if (!profile.access_granted) redirect("/no-access");
  if (!profile.is_active) redirect("/account-inactive");
  if (!canUseFabrications(profile)) redirect("/no-access");
  const nav = pulseModules.find((module) => module.id === "fabrications")?.nav ?? [];
  return (
    <AppShell profile={profile} pending={0} unread={0} isOwner={profile.workspace_role === "owner"} nav={nav}>
      {children}
    </AppShell>
  );
}
