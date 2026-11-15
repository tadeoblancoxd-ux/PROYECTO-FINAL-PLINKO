-- Schema para Plinko (dinero ficticio) - Proyecto escolar
-- Pegar completo en el SQL Editor de Supabase.

-- Tabla de multiplicadores (configurable desde la base)
create table if not exists public.multiplicadores (
  casillero smallint primary key check (casillero between 0 and 12),
  multiplicador numeric(10,3) not null check (multiplicador > 0)
);

insert into public.multiplicadores (casillero, multiplicador) values
  (0, 33), (1, 11), (2, 4), (3, 2), (4, 1.1), (5, 0.6), (6, 0.3),
  (7, 0.6), (8, 1.1), (9, 2), (10, 4), (11, 11), (12, 33)
on conflict (casillero) do update set multiplicador = excluded.multiplicador;

-- Perfiles de usuario (saldo y datos públicos mínimos)
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  saldo numeric(14,2) not null default 1000,
  ultimo_reclamo timestamptz,
  creado_en timestamptz not null default now(),
  constraint username_formato check (username ~ '^[a-zA-Z0-9_]{3,16}$')
);

-- Asegurar que el saldo nunca sea negativo (idempotente para bases ya creadas)
alter table public.perfiles drop constraint if exists perfiles_saldo_no_negativo;
alter table public.perfiles add constraint perfiles_saldo_no_negativo check (saldo >= 0);

-- Historial de jugadas
create table if not exists public.jugadas (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.perfiles(id) on delete cascade,
  apuesta numeric(14,2) not null check (apuesta >= 1),
  casillero smallint not null check (casillero between 0 and 12),
  multiplicador numeric(10,3) not null,
  ganancia numeric(14,2) not null,
  camino text[] not null, -- 12 valores: 'izq' o 'der'
  creada_en timestamptz not null default now(),
  constraint camino_largo check (array_length(camino, 1) = 12)
);

create index if not exists jugadas_user_id_creada_en_idx on public.jugadas (user_id, creada_en desc);
create index if not exists perfiles_saldo_idx on public.perfiles (saldo desc);

-- Trigger: crear perfil al registrarse en Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
begin
  v_username := coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1));
  insert into public.perfiles (id, username, saldo)
  values (new.id, v_username, 1000);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Función: jugar una ronda de Plinko (sorteo en servidor, atómica)
create or replace function public.jugar_plinko(p_apuesta numeric)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_saldo numeric(14,2);
  v_camino text[] := '{}';
  v_k int := 0; -- cantidad de pasos a la derecha
  v_paso int;
  v_casillero smallint;
  v_mult numeric(10,3);
  v_ganancia numeric(14,2);
  v_saldo_nuevo numeric(14,2);
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;
  if p_apuesta is null or p_apuesta < 1 then
    raise exception 'La apuesta mínima es 1';
  end if;
  -- Redondeo a 2 decimales para evitar problemas de precisión
  p_apuesta := round(p_apuesta, 2);

  -- Bloquea la fila del perfil para evitar condiciones de carrera (spameo/concurrencia)
  select saldo into v_saldo
  from public.perfiles
  where id = v_uid
  for update;

  if v_saldo is null then
    raise exception 'Perfil no encontrado';
  end if;
  if p_apuesta > v_saldo then
    raise exception 'Saldo insuficiente';
  end if;

  -- 12 decisiones: 50% izquierda, 50% derecha
  for v_paso in 1..12 loop
    if random() < 0.5 then
      v_camino := array_append(v_camino, 'izq');
    else
      v_camino := array_append(v_camino, 'der');
      v_k := v_k + 1;
    end if;
  end loop;

  v_casillero := v_k;
  select multiplicador into v_mult
  from public.multiplicadores
  where casillero = v_casillero;

  if v_mult is null then
    raise exception 'Multiplicador no configurado';
  end if;

  v_ganancia := round(p_apuesta * v_mult, 2);
  -- Descuento de apuesta + acreditación en la misma transacción (saldo nunca negativo)
  v_saldo_nuevo := round(v_saldo - p_apuesta + v_ganancia, 2);
  if v_saldo_nuevo < 0 then
    raise exception 'Saldo insuficiente';
  end if;

  update public.perfiles
  set saldo = v_saldo_nuevo
  where id = v_uid;

  insert into public.jugadas (user_id, apuesta, casillero, multiplicador, ganancia, camino)
  values (v_uid, p_apuesta, v_casillero, v_mult, v_ganancia, v_camino);

  return json_build_object(
    'camino', v_camino,
    'casillero', v_casillero,
    'multiplicador', v_mult,
    'ganancia', v_ganancia,
    'saldo_nuevo', v_saldo_nuevo
  );
end;
$$;

-- Función: reclamar bono de 100 monedas cada 180 segundos (tiempo de servidor)
create or replace function public.reclamar_bono()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ultimo timestamptz;
  v_saldo numeric(14,2);
  v_ahora timestamptz := now();
  v_restante int;
  v_nuevo_saldo numeric(14,2);
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select ultimo_reclamo, saldo into v_ultimo, v_saldo
  from public.perfiles
  where id = v_uid
  for update;

  if v_saldo is null then
    raise exception 'Perfil no encontrado';
  end if;

  if v_ultimo is not null then
    v_restante := 180 - extract(epoch from (v_ahora - v_ultimo))::int;
    if v_restante > 0 then
      return json_build_object(
        'ok', false,
        'segundos_restantes', v_restante,
        'mensaje', 'Todavía no podés reclamar el bono'
      );
    end if;
  end if;

  v_nuevo_saldo := v_saldo + 100;
  update public.perfiles
  set saldo = v_nuevo_saldo,
      ultimo_reclamo = v_ahora
  where id = v_uid;

  return json_build_object(
    'ok', true,
    'saldo_nuevo', v_nuevo_saldo,
    'segundos_restantes', 180
  );
end;
$$;

-- Función: segundos que faltan para poder reclamar (para sincronizar al cargar)
create or replace function public.segundos_para_reclamar()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ultimo timestamptz;
  v_restante int;
begin
  if v_uid is null then
    return 180;
  end if;
  select ultimo_reclamo into v_ultimo from public.perfiles where id = v_uid;
  if v_ultimo is null then
    return 0;
  end if;
  v_restante := 180 - extract(epoch from (now() - v_ultimo))::int;
  if v_restante < 0 then
    return 0;
  end if;
  return v_restante;
end;
$$;

-- Función: leaderboard top 10 por saldo (solo expone username y saldo)
create or replace function public.obtener_leaderboard()
returns table(posicion int, username text, saldo numeric)
language sql
security definer
set search_path = public
stable
as $$
  select
    row_number() over (order by p.saldo desc, p.creado_en asc)::int as posicion,
    p.username,
    p.saldo
  from public.perfiles p
  order by p.saldo desc, p.creado_en asc
  limit 10;
$$;

-- Permisos de ejecución de funciones
grant execute on function public.jugar_plinko(numeric) to authenticated;
grant execute on function public.reclamar_bono() to authenticated;
grant execute on function public.segundos_para_reclamar() to authenticated;
grant execute on function public.obtener_leaderboard() to anon, authenticated;

-- Row Level Security
alter table public.perfiles enable row level security;
alter table public.multiplicadores enable row level security;
alter table public.jugadas enable row level security;

-- Perfiles: cada usuario puede ver su propio perfil (saldo, etc.)
drop policy if exists "perfiles_select_own" on public.perfiles;
create policy "perfiles_select_own" on public.perfiles
  for select to authenticated
  using (auth.uid() = id);

-- Multiplicadores: lectura pública (para mostrar el tablero)
drop policy if exists "multiplicadores_select_all" on public.multiplicadores;
create policy "multiplicadores_select_all" on public.multiplicadores
  for select to anon, authenticated
  using (true);

-- Jugadas: cada usuario solo ve su propio historial
drop policy if exists "jugadas_select_own" on public.jugadas;
create policy "jugadas_select_own" on public.jugadas
  for select to authenticated
  using (auth.uid() = user_id);

-- Sin políticas de INSERT/UPDATE/DELETE para perfiles.saldo ni jugadas:
-- los cambios se hacen únicamente a través de las funciones SECURITY DEFINER.
