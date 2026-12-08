-- CBB 5 · Responsáveis: além de quem já tem conta, quem foi liberado por e-mail
-- (e ainda não criou a conta) também pode receber tarefas. Quando a pessoa criar
-- a conta, as tarefas passam automaticamente para ela.

alter table public.convites add column if not exists nome text not null default '';

alter table public.tarefas add column if not exists responsavel_convite text
  references public.convites(email) on delete set null on update cascade;

drop function if exists public.equipe();
create function public.equipe() returns table (chave text, nome text, papel text, situacao text)
language sql stable security definer set search_path = '' as $$
  select p.id::text, p.nome, p.papel, p.status
    from public.perfis p
   where p.status <> 'bloqueado' and public.meu_papel() is not null
  union all
  select 'convite:' || c.email, coalesce(nullif(c.nome, ''), c.email), c.papel, 'convidado'
    from public.convites c
   where public.papel_rank(public.meu_papel()) >= 2
  order by 2
$$;
revoke execute on function public.equipe() from anon, public;
grant execute on function public.equipe() to authenticated;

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
    values (new.id, lower(new.email), coalesce(nullif(new.raw_user_meta_data->>'nome', ''), c.nome, ''), c.papel, 'ativo');
    update public.tarefas set responsavel = new.id, responsavel_convite = null where responsavel_convite = c.email;
    delete from public.convites where email = c.email;
  else
    insert into public.perfis (id, email, nome, papel, status)
    values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'nome', ''), 'colaborador', 'pendente');
  end if;
  return new;
end $$;
revoke execute on function public.ao_criar_usuario() from anon, authenticated, public;

create or replace function public.proteger_tarefas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.papel_rank(public.meu_papel()) < 2 and
     (new.responsavel is distinct from old.responsavel or new.responsavel_convite is distinct from old.responsavel_convite
      or new.titulo <> old.titulo or new.prazo <> old.prazo or new.area <> old.area) then
    raise exception 'Só sócios e admins mudam o responsável ou os dados da tarefa.';
  end if;
  new.atualizado_em := now();
  return new;
end $$;
