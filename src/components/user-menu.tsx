"use client";

import Link from "next/link";
import { signOut } from "@/features/auth/actions";
import { personInitials } from "@/lib/sidebar-pref";
import { accountMenuItems } from "@/lib/settings-nav";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({
  profile,
  placement = "down",
  fieldEngineer = false,
  className,
}: {
  profile: Profile;
  placement?: "down" | "up";
  fieldEngineer?: boolean;
  className?: string;
}) {
  const name = profile.full_name || profile.email;
  const items = accountMenuItems(fieldEngineer);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn("user-trigger hover-surface flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left outline-none", className)}>
        <span className="nav-avatar" aria-hidden="true">{personInitials(profile.full_name || "", profile.email)}</span>
        <span className="nav-copy min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">{name}</span>
          <span className="block truncate text-sm text-grey">{profile.email}</span>
        </span>
        <span className="nav-tip">{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={placement === "up" ? "top" : "bottom"} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate font-normal text-grey">{profile.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        {items.map((item) => (
          <DropdownMenuItem key={item.href} render={<Link href={item.href} className="hover-surface min-h-11" />}>
            {item.label}
          </DropdownMenuItem>
        ))}
        <div className="flex min-h-11 items-center justify-between px-2">
          <span className="text-sm font-semibold">Theme</span>
          <ThemeToggle />
        </div>
        <form action={signOut}>
          <DropdownMenuItem nativeButton render={<button type="submit" className="hover-surface min-h-11 w-full text-left" />}>
            Sign out
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
