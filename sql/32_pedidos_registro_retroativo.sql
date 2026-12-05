-- Registra separadamente quando a venda aconteceu e quando foi cadastrada.
-- Não altera created_at nem o status dos pedidos existentes.

begin;

alter table public.pedidos
  add column if not exists data_venda timestamptz;

alter table public.pedidos
  add column if not exists registro_retroativo boolean not null default false;

-- Pedidos antigos preservam sua data original de criação como data da venda.
update public.pedidos
set data_venda = created_at
where data_venda is null;

alter table public.pedidos
  alter column data_venda set default now();

alter table public.pedidos
  alter column data_venda set not null;

commit;
