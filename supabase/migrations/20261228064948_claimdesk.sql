-- Run only after checking the target schema. Fail atomically on any conflicting object.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id),
  display_name text not null check (length(trim(display_name)) between 1 and 100),
  email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.cd_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite uuid unique not null default gen_random_uuid(),
  revision integer not null default 0,
  categories text[] not null default array['Food','Travel','Stationery','Printing','Equipment','Accommodation','Other']
);
create table public.cd_members (
  user_id uuid primary key references public.profiles,
  org_id uuid not null references public.cd_organizations,
  role text not null check (role in ('claimant','reviewer','admin')),
  unique(org_id,user_id)
);
create sequence public.cd_numbers start with 1001;
create table public.cd_claims (
  id text primary key default ('CLM-' || nextval('public.cd_numbers')),
  org_id uuid not null references public.cd_organizations,
  owner_id uuid not null,
  version integer not null default 1,
  details jsonb not null,
  status text not null default 'Needs Review' check (status in ('Needs Review','Information Requested','Approved','Rejected','Confirmed Duplicate')),
  submitted_at timestamptz not null default now(),
  foreign key(org_id,owner_id) references public.cd_members(org_id,user_id),
  unique(org_id,id)
);
create table public.cd_documents (
  id uuid primary key,
  org_id uuid not null,
  owner_id uuid not null,
  path text unique not null,
  filename text not null,
  mime text not null,
  sha256 text not null check(length(sha256)=64),
  original jsonb,
  model text,
  claim_id text,
  created_at timestamptz not null default now(),
  foreign key(org_id,owner_id) references public.cd_members(org_id,user_id),
  foreign key(org_id,claim_id) references public.cd_claims(org_id,id)
);
create index cd_documents_owner on public.cd_documents(org_id,owner_id);
create table public.cd_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  actor uuid not null,
  claim_id text,
  action text not null,
  note text not null default '',
  match_id text,
  version integer,
  match_version integer,
  snapshot jsonb,
  created_at timestamptz not null default now(),
  foreign key(org_id,actor) references public.cd_members(org_id,user_id),
  foreign key(org_id,claim_id) references public.cd_claims(org_id,id),
  foreign key(org_id,match_id) references public.cd_claims(org_id,id)
);
create index cd_events_history on public.cd_events(org_id,claim_id,id desc);

-- The authenticated Next.js server is the only database client. Browser roles have no grants.
do $$
declare t text;
begin
  foreach t in array array['profiles','cd_organizations','cd_members','cd_claims','cd_documents','cd_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update on public.%I to service_role',t);
  end loop;
end $$;
revoke update on public.cd_events from service_role;
grant usage,select on sequence public.cd_numbers to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('claimdesk-receipts','claimdesk-receipts',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);

create function public.cd_enroll(uid uuid, email_address text, person text, org_name text, code uuid)
returns void language plpgsql set search_path='' as $$
declare org uuid;
begin
  insert into public.profiles(id,email,display_name) values(uid,email_address,person);
  if code is null then
    if nullif(trim(org_name),'') is null then raise exception 'Name required'; end if;
    insert into public.cd_organizations(name) values(org_name) returning id into org;
  else
    select id into strict org from public.cd_organizations where invite=code for update;
    update public.cd_organizations set revision=revision+1 where id=org;
  end if;
  insert into public.cd_members values(uid,org,case when code is null then 'admin' else 'claimant' end);
  insert into public.cd_events(org_id,actor,action) values(org,uid,case when code is null then 'Organization created' else 'Member joined' end);
end $$;

-- Serialize writes per organization. A stale validation or a simultaneous decision must be retried.
create function public.cd_change(uid uuid, expected integer, op text, payload jsonb)
returns void language plpgsql set search_path='' as $$
declare
  org uuid;
  member_role text;
  claim public.cd_claims;
  cid text := payload->>'id';
  matched text := payload->>'match';
  match_ver integer;
  memo text := coalesce(payload->>'note','');
  event_name text := op;
  doc jsonb;
  target_role text := payload->>'role';
  category text := payload->>'category';
begin
  select org_id into strict org from public.cd_members where user_id=uid;
  update public.cd_organizations set revision=revision+1 where id=org and revision=expected;
  if not found then raise exception 'stale workspace'; end if;
  select role into strict member_role from public.cd_members where user_id=uid;
  if op in ('Assign role','Add category','Remove category','Rotate invitation') then
    if member_role <> 'admin' then raise exception 'Admin required'; end if;
    if op='Assign role' then
      update public.cd_members set role=target_role
        where org_id=org and user_id=(payload->>'member')::uuid and user_id<>uid;
      if not found then raise exception 'Invalid member'; end if;
      memo := (select display_name from public.profiles where id=(payload->>'member')::uuid) || ' · ' || target_role;
    elsif op='Rotate invitation' then
      update public.cd_organizations set invite=gen_random_uuid() where id=org;
    else
      if op='Add category' then
        update public.cd_organizations set categories=array_append(categories,category) where id=org and not category=any(categories);
      else
        update public.cd_organizations set categories=array_remove(categories,category) where id=org and category=any(categories) and cardinality(categories)>1;
      end if;
      if not found then raise exception 'Invalid category'; end if;
      memo := category;
    end if;
  elsif op='Submit' then
    if not exists(select from public.cd_organizations where id=org and (payload->'details'->>'category')=any(categories))
      then raise exception 'Invalid category'; end if;
    if cid is null then
      insert into public.cd_claims(org_id,owner_id,details) values(org,uid,payload->'details') returning * into claim;
      event_name := 'Submitted';
    else
      update public.cd_claims set details=payload->'details',version=version+1,status='Needs Review',submitted_at=now()
        where id=cid and org_id=org and owner_id=uid and status='Information Requested' returning * into claim;
      if not found or trim(memo)='' then raise exception 'Cannot resubmit'; end if;
      event_name := 'Resubmitted';
    end if;
    for doc in select * from jsonb_array_elements(claim.details->'documents') loop
      update public.cd_documents set claim_id=claim.id
        where id=(doc->>'id')::uuid and org_id=org and owner_id=uid and (claim_id is null or claim_id=claim.id);
      if not found then raise exception 'Invalid receipt'; end if;
    end loop;
  else
    if member_role not in ('reviewer','admin') then raise exception 'Reviewer required'; end if;
    select * into strict claim from public.cd_claims where org_id=org and id=cid and owner_id<>uid;
    if op <> 'Reviewer note' and claim.status <> 'Needs Review' then raise exception 'Claim already reviewed'; end if;
    if op in ('Request Information','Reject Claim','Reviewer note') and trim(memo)='' then raise exception 'Message required'; end if;
    if op in ('Confirm Duplicate','Not a Duplicate') then
      select version into strict match_ver from public.cd_claims where id=matched and org_id=org and id<>cid;
    end if;
    update public.cd_claims set status=case op
      when 'Approve Claim' then 'Approved' when 'Reject Claim' then 'Rejected'
      when 'Request Information' then 'Information Requested' when 'Confirm Duplicate' then 'Confirmed Duplicate'
      when 'Not a Duplicate' then status when 'Reviewer note' then status end
      where id=cid;
  end if;
  insert into public.cd_events(org_id,actor,claim_id,action,note,match_id,version,match_version,snapshot)
    values(org,uid,claim.id,event_name,memo,matched,claim.version,match_ver,case when op='Submit' then claim.details end);
end $$;

revoke all on function public.cd_enroll(uuid,text,text,text,uuid), public.cd_change(uuid,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.cd_enroll(uuid,text,text,text,uuid), public.cd_change(uuid,integer,text,jsonb) to service_role;
commit;
