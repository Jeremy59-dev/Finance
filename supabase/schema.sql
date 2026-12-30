
create table if not exists public.finance_state (
    user_id uuid primary key references auth.users (id) on delete cascade,
    transactions jsonb not null default '[]'::jsonb,
    budgets jsonb not null default '[]'::jsonb,
    reminders jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default clock_timestamp()
);

alter table public.finance_state enable row level security;

drop policy if exists "Users can read their own finance state" on public.finance_state;
create policy "Users can read their own finance state"
    on public.finance_state for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own finance state" on public.finance_state;
create policy "Users can insert their own finance state"
    on public.finance_state for insert to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own finance state" on public.finance_state;
create policy "Users can update their own finance state"
    on public.finance_state for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

revoke all on public.finance_state from public, anon;
grant select, insert, update on public.finance_state to authenticated;

create or replace function public.save_finance_state(
    p_transactions jsonb,
    p_budgets jsonb,
    p_reminders jsonb,
    p_expected_updated_at timestamptz
)
returns setof public.finance_state
language plpgsql
security invoker
set search_path = ''
as $$
declare
    current_user_id uuid := auth.uid();
    saved_state public.finance_state%rowtype;
begin
    if current_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    if jsonb_typeof(p_transactions) is distinct from 'array'
        or jsonb_typeof(p_budgets) is distinct from 'array'
        or jsonb_typeof(p_reminders) is distinct from 'array' then
        raise exception 'Finance data must be arrays' using errcode = '22023';
    end if;

    if p_expected_updated_at is null then
        insert into public.finance_state (user_id, transactions, budgets, reminders)
        values (current_user_id, p_transactions, p_budgets, p_reminders)
        on conflict (user_id) do nothing
        returning * into saved_state;
    else
        update public.finance_state
        set transactions = p_transactions,
            budgets = p_budgets,
            reminders = p_reminders,
            updated_at = clock_timestamp()
        where user_id = current_user_id
            and updated_at = p_expected_updated_at
        returning * into saved_state;
    end if;

    if saved_state.user_id is null then
        raise exception 'STATE_CONFLICT' using errcode = '40001';
    end if;

    return next saved_state;
end;
$$;

revoke all on function public.save_finance_state(jsonb, jsonb, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.save_finance_state(jsonb, jsonb, jsonb, timestamptz) to authenticated;
