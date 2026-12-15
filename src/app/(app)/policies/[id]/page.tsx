import Link from "next/link";
import { ReadAttachedTextForm, UploadForm } from "@/components/upload-form";
import { DiffView } from "@/components/diff-view";
import { PolicyContent } from "@/components/policy-content";
import { Banner, Badge, Card, TextLink } from "@/components/pulse/ui";
import { PageHeader } from "@/components/pulse/page-header";
import { getPolicy, listPolicyAmendments, listPolicyAudit, listVersions } from "@/features/policies/queries";
import { requireUser } from "@/lib/auth";
import { actorName, displayName, formatDate, formatTimestamp, needsDocument, statusLabel } from "@/lib/format";
import { oneParam } from "@/lib/utils";

export const instant = false;

const auditLabels: Record<string, string> = {
  "policy.created": "Policy created",
  "policy.updated": "Policy updated",
  "amendment.submitted": "Suggestion submitted",
  "amendment.approved": "Suggestion approved",
  "amendment.rejected": "Suggestion rejected",
  "amendment.auto_applied": "Suggestion applied automatically",
  "policy.text_extracted": "Text read from the attached file",
};

export default async function PolicyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const uploaded = oneParam(query.uploaded);
  const [policy, versions, audit, suggestions] = await Promise.all([
    getPolicy(id),
    listVersions(id),
    listPolicyAudit(id),
    listPolicyAmendments(id),
  ]);
  const empty = needsDocument(policy);
  const previous = versions[1];
  const latest = versions[0];

  return (
    <div className="page-read space-y-6">
      <PageHeader
        eyebrow={policy.category?.name ?? "Pulse People"}
        title={policy.title}
        description={
          <span className="flex flex-wrap gap-2">
            <Badge tone={policy.status}>{statusLabel(policy.status)}</Badge>
            {empty ? <Badge tone="pending">Needs a document</Badge> : null}
          </span>
        }
        actions={
          <>
            <TextLink href={`/policies/${policy.id}/edit`}>Edit text</TextLink>
            <TextLink href={`/policies/${policy.id}/suggest`} variant="secondary">Suggest a change</TextLink>
            <TextLink href={`/policies/${policy.id}/history`} variant="ghost">History</TextLink>
          </>
        }
      />

      {uploaded === "docx" ? (
        <Banner tone="success">
          Word document uploaded. The text below is what we read from the file. Use Edit text if you want to tidy it.
        </Banner>
      ) : null}
      {uploaded === "pdf" ? (
        <Banner tone="success">
          PDF uploaded. The text below is what we read from the file, and the original PDF stays attached. Use Edit text if you want to tidy it.
        </Banner>
      ) : null}
      {uploaded === "auto" ? (
        <Banner tone="success">A low-severity suggestion was applied automatically and saved as a new version.</Banner>
      ) : null}

      <Card>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink/60">Owner</dt>
            <dd className="font-semibold">{displayName(policy.owner)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink/60">Review date</dt>
            <dd className="font-semibold">{formatDate(policy.review_date)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink/60">Last updated</dt>
            <dd className="font-semibold">{formatTimestamp(policy.updated_at)}</dd>
          </div>
        </dl>
        {policy.source_file_name ? (
          <p className="mt-4 text-sm">
            Attached file:{" "}
            <Link href={`/policies/${policy.id}/file`} className="hover-link font-semibold text-ink underline decoration-red">
              {policy.source_file_name}
            </Link>
          </p>
        ) : null}
      </Card>

      {!policy.source_file_path ? (
        <Card>
          <h2 className="font-display text-2xl">This policy is waiting for a document</h2>
          <p className="mt-2 text-sm leading-6 text-grey">
            Upload a Word or PDF file. The text is read into the policy so it can be edited, and the original file stays attached.
          </p>
          <div className="mt-5">
            <UploadForm
              policies={[]}
              categories={[]}
              locked={{ id: policy.id, title: policy.title, hasContent: false }}
            />
          </div>
        </Card>
      ) : (
        <>
          <Card>
            <h2 className="font-display text-2xl">Policy text</h2>
            {policy.current_content.trim() ? (
              <div className="mt-4">
                <PolicyContent markdown={policy.current_content} />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <p className="text-sm leading-6 text-grey">
                  This version has a file but no editable text yet. Read the text from the attached file, or upload a new version below.
                </p>
                <ReadAttachedTextForm policyId={policy.id} />
              </div>
            )}
          </Card>
          {policy.status !== "archived" ? (
            <Card>
              <h2 className="font-display text-2xl">Upload a new version</h2>
              <p className="mt-2 text-sm leading-6 text-grey">
                Add another Word or PDF file. The text is read in, the new file is attached, and the previous version stays in the history.
              </p>
              <div className="mt-5">
                <UploadForm
                  policies={[]}
                  categories={[]}
                  locked={{
                    id: policy.id,
                    title: policy.title,
                    hasContent: policy.current_content.trim().length > 0,
                  }}
                />
              </div>
            </Card>
          ) : null}
        </>
      )}

      {latest && previous ? (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">Latest change</h2>
          <p className="text-sm text-ink/70">
            Version {previous.version_number} to version {latest.version_number}: {latest.change_summary}
          </p>
          <DiffView
            before={previous.content}
            after={latest.content}
            leftLabel={`Version ${previous.version_number}`}
            rightLabel={`Version ${latest.version_number}`}
          />
        </section>
      ) : null}

      {suggestions.length > 0 ? (
        <Card>
          <h2 className="font-display text-2xl">Suggestions</h2>
          <ul className="mt-4 space-y-3">
            {suggestions.map((item) => (
              <li key={item.id}>
                <Link href={`/amendments/${item.id}`} className="hover-link font-semibold text-ink underline decoration-red underline-offset-2">
                  {item.summary}
                </Link>
                <p className="text-sm text-ink/70">
                  {statusLabel(item.status)} · {formatTimestamp(item.created_at)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h2 className="font-display text-2xl">Activity</h2>
        <ul className="mt-4 space-y-3">
          {audit.length === 0 ? <li className="text-sm text-ink/70">No activity yet.</li> : null}
          {audit.map((entry) => (
            <li key={entry.id} className="text-sm">
              <span className="font-semibold">{auditLabels[entry.action] ?? entry.action}</span>
              <span className="text-ink/60"> · {actorName(entry.actor)} · {formatTimestamp(entry.created_at)}</span>
              {typeof entry.details.summary === "string" ? <p className="text-ink/80">{entry.details.summary}</p> : null}
              {typeof entry.details.comment === "string" ? <p className="text-ink/80">{entry.details.comment}</p> : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
