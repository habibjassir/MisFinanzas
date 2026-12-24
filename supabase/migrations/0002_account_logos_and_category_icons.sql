-- MisFinanzas: columnas opcionales para logos de cuentas e iconos/emojis de categorias
-- Migracion aditiva: ambas columnas heredan las politicas RLS existentes por owner_id.

alter table public.accounts
  add column if not exists logo_url text
  check (logo_url is null or char_length(logo_url) <= 32768);

alter table public.categories
  add column if not exists icon_key text
  check (icon_key is null or char_length(icon_key) <= 40);
