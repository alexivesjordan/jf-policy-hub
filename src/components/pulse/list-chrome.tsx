import type { InputHTMLAttributes, ReactNode } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

export const searchPillClass = "h-11 w-full rounded-full border border-line bg-field pr-3 pl-9 text-sm";
export const pillControlClass = "hover-chip inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold";
export const tablePanelClass = "overflow-hidden rounded-3xl border border-line bg-card";
export const tableScrollClass = "overflow-x-auto rounded-3xl border border-line bg-card";
export const tableHeadRowClass = "border-b border-line text-xs text-grey";
export const tableHeadCellClass = "px-4 py-3 font-medium";
export const tableCellClass = "px-4 py-4";
export const emptyPanelClass = "rounded-3xl border border-dashed border-line bg-card px-5 py-8 font-display text-xl";

export function ListToolbar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("flex flex-wrap items-center gap-3", className)}>{children}</div>;
}

export function SearchPill({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="relative min-w-56 flex-1">
      <span className="sr-only">{props["aria-label"] ?? "Search"}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey" aria-hidden="true" />
      <input {...props} className={cn(searchPillClass, className)} />
    </label>
  );
}

export function ListCount({
  count,
  noun,
  singular,
}: {
  count: number;
  noun: string;
  singular?: string;
}) {
  return (
    <p className="ml-auto text-sm text-grey">
      {count} {count === 1 ? (singular ?? noun) : noun}
    </p>
  );
}

export function PageSizeSelect({
  value,
  onChange,
  sizes = [20, 50, 100],
}: {
  value: number;
  onChange: (size: number) => void;
  sizes?: number[];
}) {
  return (
    <label className="text-sm">
      <span className="sr-only">Per page</span>
      <select
        className="hover-surface h-11 rounded-full border border-line bg-card px-3"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {sizes.map((size) => (
          <option key={size} value={size}>{size} / page</option>
        ))}
      </select>
    </label>
  );
}
