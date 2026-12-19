-- A trava de tarefas vale só para quem usa o painel (com login); o SQL Editor fica liberado.
create or replace function public.proteger_tarefas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null
     and public.papel_rank(public.meu_papel()) < 2
     and (new.responsavel is distinct from old.responsavel
          or new.responsavel_convite is distinct from old.responsavel_convite
          or new.titulo <> old.titulo or new.prazo <> old.prazo or new.area <> old.area) then
    raise exception 'Só sócios e admins mudam o responsável ou os dados da tarefa.';
  end if;
  new.atualizado_em := now();
  return new;
end $$;
