-- An update of a research column appends the column name onto text[].
-- A bare string was parsed as text concatenation, so the update failed.
-- Does not edit 20261207120000.
-- Rollback: supabase/rollbacks/20261207230000_radar_activity_array_down.sql

create or replace function public.radar_after_opportunity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fields text[] := '{}'::text[];
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id then
    perform public.radar_log_activity(new.id, 'owner', 'Owner set', array['owner_id']);
  end if;
  if new.outreach_status is distinct from old.outreach_status or new.next_follow_up is distinct from old.next_follow_up then
    perform public.radar_log_activity(new.id, 'outreach', 'Outreach updated', array['outreach_status', 'next_follow_up']);
  end if;
  if new.status is distinct from old.status then
    perform public.radar_log_activity(new.id, 'status', 'Status updated', array['status']);
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform public.radar_log_activity(
      new.id,
      'status',
      case when new.archived_at is null then 'Restored' else 'Archived' end,
      array['archived_at']
    );
  end if;
  if new.sales_notes is distinct from old.sales_notes then
    perform public.radar_log_activity(new.id, 'note', 'Note saved', array['sales_notes']);
  end if;
  if new.last_verified_at is distinct from old.last_verified_at or new.needs_reverification is distinct from old.needs_reverification then
    perform public.radar_log_activity(new.id, 'verify', 'Verification updated', array['last_verified_at']);
  end if;
  if new.hubspot_deal_id is distinct from old.hubspot_deal_id then
    perform public.radar_log_activity(new.id, 'status', 'HubSpot deal linked', array['hubspot_deal_id']);
  end if;
  if new.title is distinct from old.title then v_fields := v_fields || array['title']; end if;
  if new.buyer is distinct from old.buyer then v_fields := v_fields || array['buyer']; end if;
  if new.description is distinct from old.description then v_fields := v_fields || array['description']; end if;
  if new.score is distinct from old.score then v_fields := v_fields || array['score']; end if;
  if new.match_reasons is distinct from old.match_reasons then v_fields := v_fields || array['match_reasons']; end if;
  if new.score_factors is distinct from old.score_factors then v_fields := v_fields || array['score_factors']; end if;
  if new.headline is distinct from old.headline then v_fields := v_fields || array['headline']; end if;
  if new.place is distinct from old.place then v_fields := v_fields || array['place']; end if;
  if new.region is distinct from old.region then v_fields := v_fields || array['region']; end if;
  if new.kind is distinct from old.kind then v_fields := v_fields || array['kind']; end if;
  if new.project_status is distinct from old.project_status then v_fields := v_fields || array['project_status']; end if;
  if new.expected_date is distinct from old.expected_date then v_fields := v_fields || array['expected_date']; end if;
  if new.timing_text is distinct from old.timing_text then v_fields := v_fields || array['timing_text']; end if;
  if new.est_value_low is distinct from old.est_value_low then v_fields := v_fields || array['est_value_low']; end if;
  if new.est_value_high is distinct from old.est_value_high then v_fields := v_fields || array['est_value_high']; end if;
  if new.value_basis is distinct from old.value_basis then v_fields := v_fields || array['value_basis']; end if;
  if new.signal_date is distinct from old.signal_date then v_fields := v_fields || array['signal_date']; end if;
  if new.company_id is distinct from old.company_id then v_fields := v_fields || array['company_id']; end if;
  if new.url is distinct from old.url then v_fields := v_fields || array['url']; end if;
  if new.deadline is distinct from old.deadline then v_fields := v_fields || array['deadline']; end if;
  if new.decision_status is distinct from old.decision_status then v_fields := v_fields || array['decision_status']; end if;
  if new.postcode is distinct from old.postcode then v_fields := v_fields || array['postcode']; end if;
  if new.evidence_confidence is distinct from old.evidence_confidence then v_fields := v_fields || array['evidence_confidence']; end if;
  if cardinality(v_fields) > 0 then
    perform public.radar_log_activity(
      new.id,
      'research',
      'Research updated (' || cardinality(v_fields) || ' fields)',
      v_fields
    );
  end if;
  return new;
end;
$$;;
