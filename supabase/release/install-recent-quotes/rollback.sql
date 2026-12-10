-- Remove the private recent-quotes read. Does not delete quote rows.

drop function if exists public.install_recent_quotes();
