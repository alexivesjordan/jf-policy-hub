"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createElement, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronRight, ChevronsUpDown, Menu, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { NotificationBell, type BellItem } from "@/components/notification-bell";
import { ModuleGlyph } from "@/components/module-icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { navIcon } from "@/lib/nav-icons";
import { readSidebarMode, writeSidebarMode, type SidebarMode } from "@/lib/sidebar-pref";
import { navItemActive, visibleNav } from "@/lib/shell-nav";
import { SETTINGS_NAV, switcherModules } from "@/lib/settings-nav";
import type { Profile } from "@/lib/types";
import { moduleFromPath, pulseModules, type ModuleIcon, type ModuleNavItem, type PulseModule } from "@/modules/registry";
import { OwnerTwoStepBanner } from "@/components/owner-two-step-banner";
import { cn } from "@/lib/utils";

function pulseLabel(module: PulseModule) {
  return module.name.replace(/^Pulse /, "");
}

function ItemIcon({ item }: { item: { href: string; label: string } }) {
  return createElement(navIcon(item), {
    className: "size-4 shrink-0",
    "aria-hidden": true,
    strokeWidth: 1.75,
  });
}

function subscribeSidebar(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => observer.disconnect();
}

function sidebarCollapsed() {
  return document.documentElement.dataset.sidebar === "collapsed";
}

export function AppShell({
  profile,
  pending,
  unread,
  isOwner = false,
  nav,
  notifications = [],
  showLogistics = false,
  fieldEngineer = false,
  ownerNotice = false,
  children,
}: {
  profile: Profile;
  pending: number;
  unread: number;
  isOwner?: boolean;
  nav?: ModuleNavItem[];
  notifications?: BellItem[];
  showLogistics?: boolean;
  fieldEngineer?: boolean;
  ownerNotice?: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const inSettings = path.startsWith("/settings");
  const current = moduleFromPath(path);
  const heading = inSettings ? "Settings" : current ? pulseLabel(current) : "Jordan Pulse";
  const counts = { pending, unread };
  const items = visibleNav(inSettings ? SETTINGS_NAV : (nav ?? current?.nav ?? []), profile, isOwner);
  const collapsed = useSyncExternalStore(subscribeSidebar, sidebarCollapsed, () => false);

  useLayoutEffect(() => {
    try {
      const next = readSidebarMode(localStorage, profile.id);
      writeSidebarMode(localStorage, profile.id, next);
      if ((next === "collapsed") !== sidebarCollapsed()) {
        document.documentElement.dataset.sidebar = next;
      }
    } catch {
      /* ignore private browsing */
    }
  }, [profile.id]);

  function toggleSidebar() {
    const next: SidebarMode = sidebarCollapsed() ? "expanded" : "collapsed";
    document.documentElement.dataset.sidebar = next;
    try {
      writeSidebarMode(localStorage, profile.id, next);
    } catch {
      /* ignore private browsing */
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink md:flex">
      <aside id="pulse-sidebar" className="pulse-sidebar hidden flex-col border-line bg-pine text-ink md:sticky md:top-0 md:z-40 md:flex md:h-screen md:shrink-0 md:border-r">
        <div className="sidebar-head flex items-start gap-1 px-3 py-4">
          <div className="min-w-0 flex-1">
            <PulseSwitcher profile={profile} heading={heading} currentId={current?.id} moduleIcon={current?.icon} showLogistics={showLogistics} />
          </div>
          <SidebarToggle collapsed={collapsed} onToggle={toggleSidebar} />
        </div>
        <SideNav items={items} counts={counts} />
        <div className="mt-auto border-t border-line px-3 py-3">
          <SettingsLink />
          <UserMenu profile={profile} placement="up" fieldEngineer={fieldEngineer} />
        </div>
      </aside>
      <div className="min-w-0 md:flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-paper/95 px-[var(--page-pad-x)] py-2 backdrop-blur">
          <MobileNav
            items={items}
            counts={counts}
            title={heading}
            profile={profile}
            currentId={current?.id}
            moduleIcon={current?.icon}
            showLogistics={showLogistics}
            fieldEngineer={fieldEngineer}
          />
          <p className="mr-auto text-sm font-semibold md:hidden">{heading}</p>
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell items={notifications} />
            <ThemeToggle />
          </div>
        </header>
        <OwnerTwoStepBanner show={ownerNotice} />
        <main className="page-pad">{children}</main>
      </div>
    </div>
  );
}

function SidebarToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="sidebar-toggle hover-surface inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-ink outline-none"
      aria-expanded={!collapsed}
      aria-controls="pulse-sidebar"
      onClick={onToggle}
    >
      <PanelLeftClose className="sidebar-icon-expanded size-4" aria-hidden="true" strokeWidth={1.75} />
      <PanelLeftOpen className="sidebar-icon-collapsed size-4" aria-hidden="true" strokeWidth={1.75} />
      <span className="sr-only sidebar-label-expanded">Collapse sidebar</span>
      <span className="sr-only sidebar-label-collapsed">Expand sidebar</span>
      <span className="nav-tip">Expand</span>
    </button>
  );
}

function PulseSwitcher({
  profile,
  heading,
  currentId,
  moduleIcon,
  showLogistics = false,
}: {
  profile: Profile;
  heading: string;
  currentId?: string;
  moduleIcon?: ModuleIcon;
  showLogistics?: boolean;
}) {
  const choices = switcherModules(pulseModules, profile, showLogistics);
  return (
    <Popover>
      <PopoverTrigger className="nav-leaf hover-surface flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left outline-none">
        {moduleIcon ? <ModuleGlyph name={moduleIcon} className="size-4 shrink-0" /> : <Settings className="size-4 shrink-0" aria-hidden="true" strokeWidth={1.75} />}
        <span className="switcher-copy min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-grey">Jordan Pulse</span>
          <span className="font-display mt-1 block truncate text-xl text-ink">{heading}</span>
        </span>
        <ChevronsUpDown className="switcher-chevron size-4 shrink-0 text-grey" aria-hidden="true" />
        <span className="nav-tip">{heading}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <ul>
          {choices.map((module) => {
            const active = module.id === currentId;
            return (
              <li key={module.id}>
                <Link
                  href={module.href}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "bg-red text-white" : "hover-surface text-ink",
                  )}
                >
                  <ModuleGlyph name={module.icon} className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{pulseLabel(module)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function MobileNav({
  items,
  counts,
  title,
  profile,
  currentId,
  moduleIcon,
  showLogistics = false,
  fieldEngineer = false,
}: {
  items: ModuleNavItem[];
  counts: { pending: number; unread: number };
  title: string;
  profile: Profile;
  currentId?: string;
  moduleIcon?: ModuleIcon;
  showLogistics?: boolean;
  fieldEngineer?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) requestAnimationFrame(() => triggerRef.current?.focus());
      }}
    >
      <SheetTrigger
        ref={triggerRef}
        className="hover-chip inline-flex size-11 items-center justify-center rounded-full border border-line bg-paper text-ink outline-none md:hidden"
        aria-label="Menu"
      >
        <Menu className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="bg-pine text-ink"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setOpen(false);
        }}
      >
        <SheetHeader>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">{title}</SheetDescription>
          <PulseSwitcher profile={profile} heading={title} currentId={currentId} moduleIcon={moduleIcon} showLogistics={showLogistics} />
        </SheetHeader>
        <SideNav items={items} counts={counts} onNavigate={() => setOpen(false)} />
        <SheetFooter>
          <SettingsLink />
          <UserMenu profile={profile} fieldEngineer={fieldEngineer} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function SettingsLink() {
  const path = usePathname();
  const active = path.startsWith("/settings");
  const item = { href: "/settings", label: "Settings" };
  return (
    <Link
      href="/settings"
      data-nav="Settings"
      aria-current={active ? "page" : undefined}
      className={cn(
        "nav-leaf nav-item mb-2 flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "bg-red text-white" : "hover-surface text-ink",
      )}
    >
      <ItemIcon item={item} />
      <span className="nav-label">Settings</span>
      <span className="nav-tip">Settings</span>
    </Link>
  );
}

function SideNav({
  items,
  counts,
  onNavigate,
}: {
  items: ModuleNavItem[];
  counts: { pending: number; unread: number };
  onNavigate?: () => void;
}) {
  const path = usePathname();

  return (
    <nav className="flex flex-col gap-1 px-3 pb-4" aria-label="Module">
      {items.map((item) => {
        if (item.children && item.children.length > 0) {
          return <NavGroup key={item.label} item={item} path={path} onNavigate={onNavigate} />;
        }
        return <NavLink key={item.href} item={item} path={path} counts={counts} onNavigate={onNavigate} />;
      })}
    </nav>
  );
}

function NavGroup({ item, path, onNavigate }: { item: ModuleNavItem; path: string; onNavigate?: () => void }) {
  const children = item.children ?? [];
  const childActive = children.some((child) => navItemActive(child.href, path, child.exact));
  const [open, setOpen] = useState(childActive);
  const [trackedPath, setTrackedPath] = useState(path);
  if (path !== trackedPath) {
    setTrackedPath(path);
    if (childActive) setOpen(true);
  }

  return (
    <div className={cn("nav-group", childActive && "is-current")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="nav-item hover-surface flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 text-sm font-semibold text-ink outline-none"
      >
        <span className="flex min-w-0 items-center gap-2">
          <ItemIcon item={item} />
          <span className="nav-label truncate">{item.label}</span>
        </span>
        <ChevronRight className={cn("nav-chevron size-4 shrink-0 transition-transform", open && "rotate-90")} aria-hidden="true" />
      </button>
      <div className={cn("nav-children ml-3 flex flex-col gap-1 border-l border-line pl-2", !open && "is-closed")}>
        <p className="nav-flyout-title">{item.label}</p>
        {children.map((child) => (
          <NavLink key={child.href} item={child} path={path} counts={{ pending: 0, unread: 0 }} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  );
}

function NavLink({
  item,
  path,
  counts,
  onNavigate,
}: {
  item: ModuleNavItem;
  path: string;
  counts: { pending: number; unread: number };
  onNavigate?: () => void;
}) {
  const tip = item.disabled ? `${item.label} · Soon` : item.label;
  if (item.disabled) {
    return (
      <span className="nav-leaf nav-item relative flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm font-semibold text-grey" aria-disabled="true">
        <ItemIcon item={item} />
        <span className="nav-label">
          {item.label}
          <span className="ml-2 text-[11px] uppercase tracking-wide">Soon</span>
        </span>
        <span className="nav-tip">{tip}</span>
      </span>
    );
  }
  const active = navItemActive(item.href, path, item.exact);
  const count = item.count ? counts[item.count] : 0;
  return (
    <Link
      href={item.href}
      data-nav={item.label}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "nav-leaf nav-item relative flex min-h-11 items-center justify-between gap-3 rounded-2xl px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "bg-red text-white" : "hover-surface text-ink",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <ItemIcon item={item} />
        <span className="nav-label truncate">{item.label}</span>
      </span>
      {count ? <span className="nav-count font-mono text-xs tabular-nums">{count}</span> : null}
      <span className="nav-tip">{tip}</span>
    </Link>
  );
}
