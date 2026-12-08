-- CBB 5 · Painel com login, papéis e aba Admin
-- Papéis: admin > socio > colaborador. Status: pendente | ativo | bloqueado.

create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nome text not null default '',
  papel text not null default 'colaborador' check (papel in ('admin','socio','colaborador')),
  status text not null default 'pendente' check (status in ('pendente','ativo','bloqueado')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.convites (
  email text primary key check (email = lower(email)),
  papel text not null default 'colaborador' check (papel in ('admin','socio','colaborador')),
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now()
);

create table public.secoes (
  id text primary key,
  titulo text not null,
  papel_min text not null default 'socio' check (papel_min in ('admin','socio','colaborador')),
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

create table public.tarefas (
  id text primary key,
  titulo text not null,
  prazo date not null,
  area text not null,
  feita boolean not null default false,
  responsavel uuid references public.perfis(id) on delete set null,
  atualizado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now()
);

-- Funções de apoio -----------------------------------------------------------
create or replace function public.papel_rank(p text) returns int
language sql immutable set search_path = '' as $$
  select case p when 'admin' then 3 when 'socio' then 2 when 'colaborador' then 1 else 0 end
$$;

create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = '' as $$
  select papel from public.perfis where id = auth.uid() and status = 'ativo'
$$;

create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.meu_papel() = 'admin', false)
$$;

create or replace function public.posso_ver(secao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.papel_rank(public.meu_papel()) >= (select public.papel_rank(papel_min) from public.secoes where id = secao),
    false)
$$;

-- Pessoas ativas (para escolher responsável nas tarefas), sem expor e-mails
create or replace function public.equipe() returns table (id uuid, nome text, papel text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.papel from public.perfis p
  where p.status = 'ativo' and public.meu_papel() is not null
  order by p.nome
$$;

-- Novo cadastro: o primeiro vira admin; e-mail liberado entra ativo; o resto fica pendente
create or replace function public.ao_criar_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.convites%rowtype;
  tem_admin boolean;
begin
  select exists(select 1 from public.perfis where papel = 'admin' and status = 'ativo') into tem_admin;
  select * into c from public.convites where email = lower(new.email);
  if not tem_admin then
    insert into public.perfis (id, email, nome, papel, status)
    values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'nome', ''), 'admin', 'ativo');
  elsif c.email is not null then
    insert into public.perfis (id, email, nome, papel, status)
    values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'nome', ''), c.papel, 'ativo');
    delete from public.convites where email = c.email;
  else
    insert into public.perfis (id, email, nome, papel, status)
    values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'nome', ''), 'colaborador', 'pendente');
  end if;
  return new;
end $$;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.ao_criar_usuario();

-- Nunca deixar o painel sem nenhum admin ativo; e-mail e id não mudam pelo app
create or replace function public.proteger_perfis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id or new.email <> old.email then
    raise exception 'Não é possível alterar o e-mail ou o id por aqui.';
  end if;
  if old.papel = 'admin' and old.status = 'ativo' and (new.papel <> 'admin' or new.status <> 'ativo')
     and not exists (select 1 from public.perfis where papel = 'admin' and status = 'ativo' and id <> old.id) then
    raise exception 'O painel precisa de pelo menos um admin ativo.';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

create trigger proteger_perfis before update on public.perfis
  for each row execute function public.proteger_perfis();

-- Segurança por linha ---------------------------------------------------------
alter table public.perfis   enable row level security;
alter table public.convites enable row level security;
alter table public.secoes   enable row level security;
alter table public.tarefas  enable row level security;

create policy "perfil: ver o próprio ou admin vê todos" on public.perfis
  for select to authenticated using (id = (select auth.uid()) or (select public.sou_admin()));
create policy "perfil: admin altera" on public.perfis
  for update to authenticated using ((select public.sou_admin())) with check ((select public.sou_admin()));

create policy "convites: só admin" on public.convites
  for all to authenticated using ((select public.sou_admin())) with check ((select public.sou_admin()));

create policy "seções: ver conforme o papel" on public.secoes
  for select to authenticated using (public.papel_rank((select public.meu_papel())) >= public.papel_rank(papel_min));
create policy "seções: admin altera" on public.secoes
  for update to authenticated using ((select public.sou_admin())) with check ((select public.sou_admin()));

create policy "tarefas: ver quem vê o cronograma" on public.tarefas
  for select to authenticated using ((select public.posso_ver('crono')));
create policy "tarefas: marcar quem vê o cronograma" on public.tarefas
  for update to authenticated using ((select public.posso_ver('crono'))) with check ((select public.posso_ver('crono')));
create policy "tarefas: sócios criam" on public.tarefas
  for insert to authenticated with check (public.papel_rank((select public.meu_papel())) >= 2);
create policy "tarefas: sócios apagam" on public.tarefas
  for delete to authenticated using (public.papel_rank((select public.meu_papel())) >= 2);

-- Colaborador só marca feita; quem atribui responsável é sócio ou admin
create or replace function public.proteger_tarefas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.papel_rank(public.meu_papel()) < 2 and
     (new.responsavel is distinct from old.responsavel or new.titulo <> old.titulo or new.prazo <> old.prazo or new.area <> old.area) then
    raise exception 'Só sócios e admins mudam o responsável ou os dados da tarefa.';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

create trigger proteger_tarefas before update on public.tarefas
  for each row execute function public.proteger_tarefas();

-- Permissões: nada para visitantes sem login
revoke all on public.perfis, public.convites, public.secoes, public.tarefas from anon;
grant select, update on public.perfis to authenticated;
grant select, insert, update, delete on public.convites to authenticated;
grant select, update on public.secoes to authenticated;
grant select, insert, update, delete on public.tarefas to authenticated;
revoke execute on function public.equipe(), public.meu_papel(), public.sou_admin(), public.posso_ver(text) from anon, public;
grant execute on function public.equipe(), public.meu_papel(), public.sou_admin(), public.posso_ver(text) to authenticated;
revoke execute on function public.ao_criar_usuario(), public.proteger_perfis(), public.proteger_tarefas() from anon, authenticated, public;

-- Tarefas ao vivo para a equipe
alter publication supabase_realtime add table public.tarefas;
