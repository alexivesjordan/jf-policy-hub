import {
  BadgeCheck,
  Boxes,
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  CalendarRange,
  Circle,
  CircleUser,
  ClipboardList,
  Columns3,
  Container,
  FilePlus,
  FileSearch,
  FileSpreadsheet,
  Files,
  Gavel,
  Handshake,
  Hammer,
  HardHat,
  IdCard,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Library,
  ListChecks,
  ListTodo,
  Lock,
  Network,
  Package,
  PackageSearch,
  Paintbrush,
  Palette,
  Radar,
  Receipt,
  Route,
  Scale,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Table,
  TreePalm,
  Truck,
  User,
  Users,
  UsersRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";

const NAV_ICON_CLASS = "size-4 shrink-0";
const NAV_ICON_STROKE = 1.75;

/** One icon per href and label, so a group and its child can share a path. */
const ICONS: Record<string, LucideIcon> = {
  "/sales|Overview": LayoutDashboard,
  "/sales/installs|Installs": HardHat,
  "/sales/orders|Order tracking": PackageSearch,
  "/sales/radar|Radar": Radar,
  "/sales/tenders|Tenders": Gavel,
  "/sales/quotes|Quotes": Receipt,
  "/operations|Overview": LayoutDashboard,
  "/operations/schedule|Schedule": CalendarRange,
  "/operations/installs|Installs": HardHat,
  "/operations/fleet|Fleet": Truck,
  "/operations/tasks|Tasks": ListTodo,
  "/operations/subcontractors|Setup": Wrench,
  "/operations/subcontractors|Subcontractors": Handshake,
  "/operations/settings|Effort tables": Table,
  "/operations/overrides|Gate overrides": ShieldAlert,
  "/operations/documents|Visit documents": Files,
  "/people|Overview": LayoutDashboard,
  "/people/team|Team": Users,
  "/people/time-off|Time off": TreePalm,
  "/people/cases|Cases": Scale,
  "/people/calendar|Calendar": CalendarDays,
  "/policies|Policies": Library,
  "/people/settings|HR settings": SlidersHorizontal,
  "/service|Board": Columns3,
  "/service/day|My day": Sun,
  "/service/routes|Routes": Route,
  "/service/plans|Plans": ClipboardList,
  "/logistics/commercial-invoices|Commercial Invoices": FileSpreadsheet,
  "/logistics/commercial-invoices|Generate a Commercial Invoice": FilePlus,
  "/logistics/commercial-invoices/search|Search Commercial Invoices": FileSearch,
  "/logistics/customer-details|Customer details": IdCard,
  "/logistics/pack-estimate|Pack estimate": Boxes,
  "/logistics/load-plan|Load plan": Container,
  "/logistics/packaging|Packaging": Package,
  "/logistics/customs-statements|Customs statements": Landmark,
  "/logistics/landed-cost|Landed cost": Calculator,
  "/settings/account|Account": User,
  "/settings/account/profile|Profile": CircleUser,
  "/settings/account/security|Security": KeyRound,
  "/settings/account/appearance|Appearance": Palette,
  "/settings/workspace|Workspace": Building2,
  "/settings/workspace/members|Members": Users,
  "/settings/workspace/teams|Teams": UsersRound,
  "/settings/workspace/roles|Roles": BadgeCheck,
  "/settings/workspace/org-chart|Org chart": Network,
  "/settings/workspace/security|Security": Lock,
  "/settings|Settings": Settings,
  "/fabrications|Overview": LayoutDashboard,
  "/fabrications/quotes|Quotes": Receipt,
  "/fabrications/jobs|Jobs": ClipboardList,
  "/fabrications/fabrication|Fabrication": Hammer,
  "/fabrications/coating|Powder coating": Paintbrush,
  "/fabrications/settings|Rates": Table,
  "/field|My jobs": Briefcase,
  "/field/tasks|My tasks": ListChecks,
  "/field/calendar|Calendar": CalendarDays,
};

export function navIconKey(item: { href: string; label: string }) {
  return `${item.href}|${item.label}`;
}

export const NAV_ICON_SIZE = NAV_ICON_CLASS;
export const NAV_ICON_WEIGHT = NAV_ICON_STROKE;

export function navIcon(item: { href: string; label: string }): LucideIcon {
  return ICONS[navIconKey(item)] ?? Circle;
}

type NavNode = { href: string; label: string; children?: NavNode[] };

export function missingNavIcons(items: NavNode[]) {
  const missing: string[] = [];
  const walk = (list: NavNode[]) => {
    for (const item of list) {
      if (!ICONS[navIconKey(item)]) missing.push(navIconKey(item));
      if (item.children) walk(item.children);
    }
  };
  walk(items);
  return missing;
}

/** Icons that repeat inside one sidebar. */
export function duplicateNavIcons(items: NavNode[]) {
  const seen = new Map<LucideIcon, string>();
  const dupes: string[] = [];
  const walk = (list: NavNode[]) => {
    for (const item of list) {
      const icon = ICONS[navIconKey(item)];
      if (icon) {
        const previous = seen.get(icon);
        if (previous) dupes.push(`${previous} / ${item.label}`);
        else seen.set(icon, item.label);
      }
      if (item.children) walk(item.children);
    }
  };
  walk(items);
  return dupes;
}
