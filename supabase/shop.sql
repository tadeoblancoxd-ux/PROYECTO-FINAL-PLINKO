-- Tienda Plinko: ítems cosméticos (fondos y bolas)
-- Pegar en el SQL Editor de Supabase. No borra datos.

-- Tabla de ítems de la tienda
create table if not exists public.items (
  id bigint generated always as identity primary key,
  nombre text not null,
  tipo text not null check (tipo in ('fondo', 'bola')),
  precio numeric(14,2) not null check (precio >= 0),
  estilo jsonb not null default '{}'::jsonb,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Ítems comprados por usuario
create table if not exists public.user_items (
  user_id uuid not null references public.perfiles(id) on delete cascade,
  item_id bigint not null references public.items(id) on delete cascade,
  comprado_en timestamptz not null default now(),
  primary key (user_id, item_id)
);

create index if not exists user_items_user_id_idx on public.user_items (user_id);

-- Columnas de equipamiento en el perfil
alter table public.perfiles add column if not exists fondo_equipado bigint references public.items(id);
alter table public.perfiles add column if not exists bola_equipada bigint references public.items(id);

-- Semilla: 6 fondos y 6 bolas (se insertan solo si no existen por nombre+tipo)
insert into public.items (nombre, tipo, precio, estilo)
select * from (values
  ('Clásico',      'fondo', 0::numeric,    '{"bg":"#0f212e","bg2":"#132735","pegs":"#4a6275","border":"#213743"}'::jsonb),
  ('Esmeralda',    'fondo', 250::numeric,  '{"bg":"#0b1f17","bg2":"#122b20","pegs":"#4f8a6b","border":"#1f4735"}'::jsonb),
  ('Océano',       'fondo', 500::numeric,  '{"bg":"#0a1b2e","bg2":"#10263d","pegs":"#5b8db8","border":"#1e3f5c"}'::jsonb),
  ('Carbón',       'fondo', 900::numeric,  '{"bg":"#141414","bg2":"#1d1d1d","pegs":"#7a7a7a","border":"#333333"}'::jsonb),
  ('Atardecer',    'fondo', 1500::numeric, '{"bg":"#24160f","bg2":"#332014","pegs":"#c27a4a","border":"#5a3520"}'::jsonb),
  ('Neón',         'fondo', 3000::numeric, '{"bg":"#120b24","bg2":"#1b1233","pegs":"#8b5cf6","border":"#3b2566"}'::jsonb),

  ('Dorada',       'bola',  0::numeric,    '{"color":"#f0c040","stroke":"#ffe08a"}'::jsonb),
  ('Lima',         'bola',  200::numeric,  '{"color":"#00e701","stroke":"#b7ffb7"}'::jsonb),
  ('Cian',         'bola',  450::numeric,  '{"color":"#2dd4bf","stroke":"#a7f3ea"}'::jsonb),
  ('Roja',         'bola',  800::numeric,  '{"color":"#ff4d4d","stroke":"#ffb3b3"}'::jsonb),
  ('Violeta',      'bola',  1400::numeric, '{"color":"#a855f7","stroke":"#ddb3ff"}'::jsonb),
  ('Blanca',       'bola',  2500::numeric, '{"color":"#f5f7fa","stroke":"#ffffff"}'::jsonb)
) as v(nombre, tipo, precio, estilo)
where not exists (
  select 1 from public.items i where i.nombre = v.nombre and i.tipo = v.tipo
);

-- Asegurar que todo usuario tenga los ítems gratuitos (por si ya existían perfiles)
insert into public.user_items (user_id, item_id)
select p.id, i.id
from public.perfiles p
cross join public.items i
where i.precio = 0 and i.activo = true
on conflict (user_id, item_id) do nothing;

-- Equipar defaults para perfiles sin equipamiento
update public.perfiles p
set fondo_equipado = coalesce(p.fondo_equipado, (select id from public.items where tipo='fondo' and precio=0 order by id limit 1)),
    bola_equipada  = coalesce(p.bola_equipada,  (select id from public.items where tipo='bola'  and precio=0 order by id limit 1))
where p.fondo_equipado is null or p.bola_equipada is null;

-- Actualizar trigger de alta: crear perfil con ítems gratis equipados
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_fondo_id bigint;
  v_bola_id bigint;
begin
  v_username := coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1));
  select id into v_fondo_id from public.items where tipo = 'fondo' and precio = 0 and activo = true order by id limit 1;
  select id into v_bola_id  from public.items where tipo = 'bola'  and precio = 0 and activo = true order by id limit 1;

  insert into public.perfiles (id, username, saldo, fondo_equipado, bola_equipada)
  values (new.id, v_username, 1000, v_fondo_id, v_bola_id);

  -- Otorgar ítems gratuitos
  insert into public.user_items (user_id, item_id)
  select new.id, i.id from public.items i where i.precio = 0 and i.activo = true
  on conflict do nothing;

  return new;
end;
$$;

-- RPC: comprar ítem (verifica saldo, descuenta y registra en una sola transacción)
create or replace function public.comprar_item(p_item_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_saldo numeric(14,2);
  v_precio numeric(14,2);
  v_nombre text;
  v_tipo text;
  v_ya_tiene boolean;
  v_nuevo_saldo numeric(14,2);
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select precio, nombre, tipo into v_precio, v_nombre, v_tipo
  from public.items
  where id = p_item_id and activo = true;

  if v_precio is null then
    raise exception 'El ítem no existe';
  end if;

  -- Bloquear perfil para serializar compras del mismo usuario
  select saldo into v_saldo
  from public.perfiles
  where id = v_uid
  for update;

  if v_saldo is null then
    raise exception 'Perfil no encontrado';
  end if;

  select exists(
    select 1 from public.user_items where user_id = v_uid and item_id = p_item_id
  ) into v_ya_tiene;

  if v_ya_tiene then
    raise exception 'Ya tenés este ítem';
  end if;

  if v_saldo < v_precio then
    raise exception 'No te alcanza el saldo';
  end if;

  v_nuevo_saldo := round(v_saldo - v_precio, 2);
  if v_nuevo_saldo < 0 then
    raise exception 'No te alcanza el saldo';
  end if;

  update public.perfiles set saldo = v_nuevo_saldo where id = v_uid;
  insert into public.user_items (user_id, item_id) values (v_uid, p_item_id);

  return json_build_object(
    'ok', true,
    'item_id', p_item_id,
    'nombre', v_nombre,
    'tipo', v_tipo,
    'saldo_nuevo', v_nuevo_saldo
  );
end;
$$;

-- RPC: equipar ítem (solo si el usuario lo compró)
create or replace function public.equipar_item(p_item_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tipo text;
  v_estilo jsonb;
  v_posee boolean;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select tipo, estilo into v_tipo, v_estilo
  from public.items
  where id = p_item_id and activo = true;

  if v_tipo is null then
    raise exception 'El ítem no existe';
  end if;

  select exists(
    select 1 from public.user_items where user_id = v_uid and item_id = p_item_id
  ) into v_posee;

  if not v_posee then
    raise exception 'No tenés este ítem';
  end if;

  if v_tipo = 'fondo' then
    update public.perfiles set fondo_equipado = p_item_id where id = v_uid;
  elsif v_tipo = 'bola' then
    update public.perfiles set bola_equipada = p_item_id where id = v_uid;
  else
    raise exception 'Tipo de ítem inválido';
  end if;

  return json_build_object(
    'ok', true,
    'item_id', p_item_id,
    'tipo', v_tipo,
    'estilo', v_estilo
  );
end;
$$;

-- Permisos
grant execute on function public.comprar_item(bigint) to authenticated;
grant execute on function public.equipar_item(bigint) to authenticated;

-- RLS
alter table public.items enable row level security;
alter table public.user_items enable row level security;

drop policy if exists "items_select_all" on public.items;
create policy "items_select_all" on public.items
  for select to anon, authenticated
  using (activo = true);

drop policy if exists "user_items_select_own" on public.user_items;
create policy "user_items_select_own" on public.user_items
  for select to authenticated
  using (auth.uid() = user_id);

-- Sin políticas INSERT/UPDATE/DELETE para user_items ni saldo: solo por RPC SECURITY DEFINER.
