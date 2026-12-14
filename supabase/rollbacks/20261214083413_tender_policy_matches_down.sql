-- Rolls back 20261214083413_tender_policy_matches.sql. Does not change policies or the bid library.

drop function if exists public.tender_policy_matches();
