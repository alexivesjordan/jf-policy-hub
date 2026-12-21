import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MemberActivity } from "@/components/member-activity";
import { PageHeader } from "@/components/pulse/page-header";
import { ResendInviteButton } from "@/components/resend-invite-button";
import { ResetTwoStepForm } from "@/components/reset-two-step-form";
import { WorkspaceUserCard, type WorkspaceDirectoryUser } from "@/components/workspace-user-card";
import { loadEarlierMemberActivity } from "@/features/workspace/actions";
import { denyWorkspace, requireWorkspaceAdmin } from "@/lib/auth";
import { formatMemberTimestamp } from "@/lib/format";
import { MEMBER_ACTIVITY_PAGE, pageOfActivity, parseMemberActivity } from "@/lib/member-activity";
import { memberName, type MemberAccess, type MemberRow } from "@/lib/members";
import { deleteUnavailableReason } from "@/lib/workspace-roles";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Person" };

const TABS = ["Overview", "Access", "Teams", "Security", "Activity"] as const;

export default function MemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <MemberBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MemberBody({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireWorkspaceAdmin();
  const { id } = await params;
  const query = await searchParams;
  const tab = String(query.tab ?? "Overview");
  const supabase = await createClient();
  const [memberResult, peopleResult, activityResult] = await Promise.all([
    supabase.rpc("workspace_member", { p_id: id }),
    supabase.rpc("workspace_people"),
    tab === "Activity"
      ? supabase.rpc("workspace_member_activity", { p_id: id, p_limit: MEMBER_ACTIVITY_PAGE + 1 })
      : Promise.resolve(null),
  ]);
  if (memberResult.error) {
    denyWorkspace(memberResult.error);
    throw new Error(memberResult.error.message);
  }
  if (peopleResult.error) {
    denyWorkspace(peopleResult.error);
    throw new Error(peopleResult.error.message);
  }
  if (activityResult?.error) {
    denyWorkspace(activityResult.error);
    throw new Error(activityResult.error.message);
  }
  const activity = pageOfActivity(parseMemberActivity(activityResult?.data));
  const data = memberResult.data;
  if (!data || typeof data !== "object") notFound();
  const person = data as MemberRow & { team_member_type?: string; manager_id?: string | null };
  const people = (Array.isArray(peopleResult.data) ? peopleResult.data : []) as { id: string; name: string; workspace_role: string; is_active: boolean }[];
  const viewerIsOwner = profile.workspace_role === "owner";
  const lastOwner = person.workspace_role === "owner" && person.is_active && people.filter((row) => row.workspace_role === "owner" && row.is_active).length <= 1;
  const deleteReason = deleteUnavailableReason({ viewerIsOwner, isSelf: person.id === profile.id, lastOwner });
  const names = person.teams.map((team) => (typeof team === "string" ? team : team.name));
  const cardPerson: WorkspaceDirectoryUser = {
    id: person.id,
    email: person.email,
    first_name: person.first_name ?? undefined,
    last_name: person.last_name ?? undefined,
    full_name: person.full_name ?? null,
    workspace_role: person.workspace_role,
    manager_id: person.manager_id,
    is_active: person.is_active,
    team_member_type: person.team_member_type,
    effective: Object.fromEntries((person.access ?? []).map((row) => [row.pulse, row.level])),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pulse Settings"
        title={memberName(person)}
        actions={person.last_sign_in_at ? undefined : <ResendInviteButton email={person.email} name={memberName(person)} />}
      />
      <nav className="flex flex-wrap gap-2" aria-label="Person">
        {TABS.map((item) => (
          <Link
            key={item}
            href={`/settings/workspace/members/${person.id}?tab=${item}`}
            aria-current={tab === item ? "page" : undefined}
            className={cn(
              "hover-chip inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tab === item ? "bg-red text-white" : "border border-line text-ink",
            )}
          >
            {item}
          </Link>
        ))}
      </nav>
      {tab === "Access" ? <AccessTable access={person.access ?? []} /> : null}
      {tab === "Teams" ? (
        <ul className="space-y-2">
          {names.length === 0 ? <li className="text-sm text-grey">No team</li> : names.map((name) => <li key={name} className="text-sm font-semibold">{name}</li>)}
        </ul>
      ) : null}
      {tab === "Security" ? (
        <div className="max-w-md space-y-8">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-grey">Two-step</dt>
              <dd className="font-semibold">{person.two_step ? "On" : "Off"}</dd>
            </div>
            <div>
              <dt className="text-grey">Last sign-in</dt>
              <dd className="font-semibold">{person.last_sign_in_at ? formatMemberTimestamp(person.last_sign_in_at) : "—"}</dd>
            </div>
          </dl>
          {profile.workspace_role === "owner" && person.id === profile.id ? (
            <p className="text-sm font-semibold text-ink">Reset two-step is not available for your own account.</p>
          ) : null}
          {profile.workspace_role === "owner" && person.id !== profile.id ? (
            <ResetTwoStepForm userId={person.id} name={memberName(person)} />
          ) : null}
        </div>
      ) : null}
      {tab === "Activity" ? (
        <MemberActivity
          events={activity.events}
          hasMore={activity.hasMore}
          loadEarlier={loadEarlierMemberActivity.bind(null, person.id)}
        />
      ) : null}
      {tab === "Overview" || !TABS.includes(tab as (typeof TABS)[number]) ? (
        <WorkspaceUserCard
          person={cardPerson}
          people={people.map((row) => ({ id: row.id, name: row.name }))}
          canEditRole={viewerIsOwner}
          canDelete={viewerIsOwner && !deleteReason}
          deleteReason={deleteReason}
        />
      ) : null}
    </div>
  );
}

function AccessTable({ access }: { access: MemberAccess[] }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-line text-left text-grey">
          <th className="py-2 pr-3 font-semibold">Pulse</th>
          <th className="py-2 pr-3 font-semibold">Level</th>
          <th className="py-2 font-semibold">Source</th>
        </tr>
      </thead>
      <tbody>
        {access.map((row) => (
          <tr key={row.pulse} className="border-b border-line">
            <td className="py-3 pr-3 capitalize">{row.pulse}</td>
            <td className="py-3 pr-3 capitalize">{row.level}</td>
            <td className="py-3">{row.source}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
