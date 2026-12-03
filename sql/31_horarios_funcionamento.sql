-- 31_horarios_funcionamento.sql
-- Horário de funcionamento da loja.
-- Coluna nova e vazia: NULL significa "sem horário configurado = sempre aberta".
-- Formato gravado pelo admin (aba Conta): JSON com um item por dia da semana
-- (0 = domingo ... 6 = sábado), com aberto/fechado, hora de abrir e hora de fechar.
-- A validação fica no código. Não mexe em RLS, políticas nem dados existentes.
-- Para reverter: ALTER TABLE public.restaurantes DROP COLUMN horarios;

ALTER TABLE public.restaurantes
  ADD COLUMN IF NOT EXISTS horarios jsonb;
