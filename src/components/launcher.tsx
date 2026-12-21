import Link from "next/link";
import { ModuleGlyph } from "@/components/module-icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { canUsePeople, canUseSales } from "@/lib/access";
import { switcherModules } from "@/lib/settings-nav";
import type { Profile, PulseModuleId } from "@/lib/types";
import { pulseModules } from "@/modules/registry";
import { cn } from "@/lib/utils";

export function Launcher({ profile, fieldEngineer = false }: { profile: Profile | null; fieldEngineer?: boolean }) {
  return (
    <div className="pulse-grid min-h-screen text-ink">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-grey">Jordan Fitness</p>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {profile ? <UserMenu profile={profile} placement="down" fieldEngineer={fieldEngineer} className="w-56" /> : null}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-col px-5 pb-16 pt-6 md:pt-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Jordan Pulse</p>
          <h1 className="mt-2 font-display text-3xl tracking-tight text-foreground sm:text-4xl">Home</h1>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {switcherModules(pulseModules, profile).map((module) => {
            const level = profile?.levels?.[module.id as PulseModuleId];
            if (profile?.levels && level === "none") return null;
            const locked = profile
              ? (module.id === "people" && !canUsePeople(profile)) || (module.id === "sales" && !canUseSales(profile))
              : false;
            if (locked) {
              return (
                <li key={module.id}>
                  <div className="flex min-h-28 items-center gap-4 rounded-3xl border border-line bg-card px-5 py-5 text-ink">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line text-grey">
                      <ModuleGlyph name={module.icon} className="h-6 w-6" />
                    </span>
                    <span className="min-w-0">
                      <span className="text-lg font-semibold text-ink">{module.name}</span>
                      <span className="mt-0.5 block text-sm text-grey">Needs a Pulse People licence</span>
                    </span>
                  </div>
                </li>
              );
            }
            return (
              <li key={module.id}>
                <Link
                  href={module.href}
                  data-pulse={module.id}
                  className={cn(
                    "hover-card group flex min-h-28 items-center gap-4 rounded-3xl border border-line bg-card px-5 py-5",
                  )}
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red/60 bg-red/15 text-white">
                    <ModuleGlyph name={module.icon} className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="text-lg font-semibold text-ink">{module.name}</span>
                    <span className="mt-0.5 block text-sm text-grey">{module.tagline}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {profile ? (
          <Link href="/settings" className="hover-chip mx-auto mt-8 inline-flex min-h-11 items-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink outline-none">
            Settings
          </Link>
        ) : null}
      </main>
    </div>
  );
}
