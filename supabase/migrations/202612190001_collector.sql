-- Apply once as the project owner. Set a password separately, never in this file.
begin;
create role finote_collector login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema finote_archive;
revoke all on schema finote_archive from public;
grant usage on schema finote_archive to finote_collector;

create table finote_archive.filings (
    receipt text primary key check (receipt ~ '^[0-9]{14}$'),
    ticker text not null check (ticker ~ '^[0-9]{6}$'),
    issuer text not null,
    zip_sha text not null check (zip_sha ~ '^[a-f0-9]{64}$'),
    zip_bytes integer not null check (zip_bytes between 1 and 67108864),
    stored_at timestamptz not null default now()
);
create index filings_by_ticker on finote_archive.filings(ticker, receipt);

-- Only successfully parsed reports have a row here. Empty arrays mean zero findings.
create table finote_archive.extractions (
    receipt text not null references finote_archive.filings,
    version text not null check (version ~ '^[a-f0-9]{64}$'),
    json_sha text not null check (json_sha ~ '^[a-f0-9]{64}$'),
    candidates jsonb not null check (jsonb_typeof(candidates) = 'array'),
    signals jsonb not null check (jsonb_typeof(signals) = 'array'),
    stored_at timestamptz not null default now(),
    primary key (receipt, version)
);

create table finote_archive.attempts (
    run_id uuid not null,
    receipt text not null check (receipt ~ '^[0-9]{14}$'),
    version text not null check (version ~ '^[a-f0-9]{64}$'),
    state text not null check (state ~ '^[a-z0-9_]{1,64}$'),
    requests integer not null check (requests >= 0),
    needs_review boolean not null,
    recorded_at timestamptz not null default now(),
    primary key (run_id, receipt)
);
create index attempts_by_receipt on finote_archive.attempts(receipt, recorded_at desc);

-- Private schema, dedicated login, no application or anonymous policies.
do $$
declare t text;
begin
    foreach t in array array['filings','extractions','attempts'] loop
        execute format('alter table finote_archive.%I enable row level security', t);
        execute format('revoke all on finote_archive.%I from public', t);
        execute format('grant select, insert on finote_archive.%I to finote_collector', t);
        execute format('create policy collector_read on finote_archive.%I for select to finote_collector using (true)', t);
        execute format('create policy collector_insert on finote_archive.%I for insert to finote_collector with check (true)', t);
    end loop;
end $$;
commit;
