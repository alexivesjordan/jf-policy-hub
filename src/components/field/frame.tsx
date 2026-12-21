import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/pulse/page-header";

export function FieldFrame({
  title,
  back,
  eyebrow = "Pulse Operations",
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-6">
      {back ? (
        <Link href={back.href} className="hover-link inline-flex min-h-11 items-center text-sm font-semibold underline">
          {back.label}
        </Link>
      ) : null}
      <PageHeader eyebrow={eyebrow} title={title} />
      {children}
    </div>
  );
}
