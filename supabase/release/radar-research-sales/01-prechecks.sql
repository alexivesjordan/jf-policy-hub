-- Read-only. Expect the admin-only research policies from 20261207120000.
select polname, polcmd
from pg_policy
where polrelid = 'public.radar_research'::regclass
order by polname;
