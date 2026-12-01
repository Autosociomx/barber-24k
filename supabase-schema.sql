-- 24K Goldn Barber Shop — Schema Supabase (Postgres)
-- Ejecutar en el SQL Editor de Supabase, en el proyecto del negocio.
-- No contiene claves ni contraseñas. No desplegar nada sin las claves
-- puestas en supabase-config.js (ver supabase-config.example.js).
--
-- Flujo: cliente elige BARBERO primero, luego servicio, día y hora.
-- El bloqueo de hora es POR BARBERO (ver db.js).

-- 1) Barberos: 5 en total, TODOS confirmados con foto por Miguel en la
-- barbería, 30 nov 19:05-19:50: Néstor, Erick, Abrahm Martínez, Dafnne y
-- Jonathan Shavez (así escrito por Miguel). Dorado NO es barbero: es el
-- nombre del perfil @24k_goldn_barber_shop y del dueño / la marca.
-- photo_url queda para la foto pública del barbero si se sube a Supabase
-- Storage; en el paquete Netlify la foto vive en assets/barbero-*.jpg.
create table if not exists public.barbers (
  id text primary key,
  name text not null,
  photo_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.barbers (id, name, photo_url, active) values
  ('barbero-1', 'Néstor', null, true),
  ('barbero-2', 'Erick', null, true),
  ('barbero-3', 'Abrahm Martínez', null, true),
  ('barbero-4', 'Dafnne', null, true),
  ('barbero-5', 'Jonathan Shavez', null, true)
on conflict (id) do nothing;

-- 2) Reservas. barber_id es obligatorio en el código nuevo; las reservas
-- viejas sin barbero se tratan en db.js como bloqueo general (conservador).
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  barber_id text references public.barbers(id),
  barber_name text,
  service text not null,
  price integer,
  duration_minutes integer not null,
  day date not null,
  time text not null,
  name text not null,
  phone text,
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  source text not null default 'pagina-24k'
);

-- Evita dos citas activas del mismo barbero, mismo día y misma hora.
create unique index if not exists reservations_barber_day_time_active
  on public.reservations (barber_id, day, time)
  where status = 'active';

create index if not exists reservations_day_idx on public.reservations (day, time);
create index if not exists reservations_barber_idx on public.reservations (barber_id, day);

-- 3) Actividad EN VIVO "Agendando..." (como el "Escribiendo..." de WhatsApp).
-- Una fila por cliente que está en la página eligiendo barbero, servicio,
-- día, hora o escribiendo su nombre. NO es una reserva: solo existe
-- mientras el cliente está agendando. Al confirmar la cita, el cliente
-- borra su actividad y la reserva aparece en `reservations`.
-- Si el cliente deja de moverle, su actividad caduca sola: el panel solo
-- muestra las actualizadas en los últimos 30 segundos (ver db.js).
create table if not exists public.booking_activity (
  id text primary key,
  barber_id text references public.barbers(id),
  barber_name text,
  service text,
  day date,
  time text,
  client_name text,
  status text not null default 'agendando' check (status in ('agendando')),
  updated_at timestamptz not null default now()
);

create index if not exists booking_activity_updated_idx
  on public.booking_activity (updated_at desc);

-- 4) Ajustes editables por el dueño (bot editor por WhatsApp / Telegram).
-- settings: promo, WhatsApp de citas y horarios. service_prices: precios
-- editables por servicio (null = precio base verificado de HeyGoldie;
-- en greca null = rango $20–$50). El dueño los cambia desde el panel
-- (simulador de WhatsApp) o, cuando esté conectado, desde el bot real.
create table if not exists public.settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values
  ('promo_text', ''),
  ('promo_active', 'false'),
  ('whatsapp_citas', '311-136-4934'),
  ('hours_weekday', '[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"20:00"}]'),
  ('hours_sat', '[{"open":"10:00","close":"17:00"}]'),
  ('hours_sun', 'closed')
on conflict (key) do nothing;

create table if not exists public.service_prices (
  service_id text primary key,
  price integer,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.service_prices (service_id, price, active) values
  ('corte', 180, true),
  ('corte-deluxe', 255, true),
  ('corte-barba', 230, true),
  ('corte-barba-deluxe', 320, true),
  ('corte-nino', 180, true),
  ('diseno-greca', null, true),
  ('toalla-caliente', 25, true),
  ('cejas', 40, true),
  ('pigmento', 25, true)
on conflict (service_id) do nothing;

-- 5) Realtime: que el panel del dueño se entere al instante.
alter publication supabase_realtime add table public.reservations;
alter publication supabase_realtime add table public.barbers;
alter publication supabase_realtime add table public.booking_activity;
alter publication supabase_realtime add table public.settings;
alter publication supabase_realtime add table public.service_prices;

-- 6) Seguridad (RLS). OJO: estas políticas son PERMISIVAS para la demo
-- (cualquiera con la anon key puede leer/insertar/cancelar), igual que
-- Goldie deja reservar sin cuenta. La sección 8 (abajo) las endurece:
-- quita el acceso directo de anon a `reservations` y las escrituras
-- directas en `settings`/`service_prices`, y lo sustituye por funciones
-- RPC con validación en el servidor. Si se vuelve a ejecutar este archivo
-- completo, la sección 6 recrea las políticas permisivas y la sección 8
-- las vuelve a quitar: el orden del archivo es el endurecimiento final.
-- Queda pendiente (Sesión 27, para después): autenticación del dueño
-- (Supabase Auth) en el panel, CAPTCHA en el formulario y secreto del
-- webhook de Telegram.
alter table public.barbers enable row level security;
alter table public.reservations enable row level security;
alter table public.booking_activity enable row level security;
alter table public.settings enable row level security;
alter table public.service_prices enable row level security;

create policy "barbers legibles por anon" on public.barbers
  for select using (true);

create policy "reservas legibles por anon" on public.reservations
  for select using (true);

create policy "reservas insertables por anon" on public.reservations
  for insert with check (true);

create policy "reservas cancelables por anon" on public.reservations
  for update using (true) with check (true);

-- La actividad "Agendando..." es efímera y pública solo en lectura para el
-- panel del dueño; cada cliente escribe/borra solo su propia fila (su id de
-- sesión). No lleva teléfono: solo barbero, servicio, día, hora y nombre.
create policy "actividad legible por anon" on public.booking_activity
  for select using (true);

create policy "actividad insertable por anon" on public.booking_activity
  for insert with check (true);

create policy "actividad actualizable por anon" on public.booking_activity
  for update using (true) with check (true);

create policy "actividad borrable por anon" on public.booking_activity
  for delete using (true);

-- Ajustes y precios editables: legibles por todos (la página del cliente
-- los lee para mostrar precios y promo), editables solo en la demo con la
-- anon key. Antes de presentar: endurecer para que solo el panel/bot del
-- dueño pueda escribirlos (ver el aviso de RLS arriba).
create policy "settings legibles por anon" on public.settings
  for select using (true);

create policy "settings editables por anon" on public.settings
  for insert with check (true);

create policy "settings actualizables por anon" on public.settings
  for update using (true) with check (true);

create policy "precios legibles por anon" on public.service_prices
  for select using (true);

create policy "precios editables por anon" on public.service_prices
  for insert with check (true);

create policy "precios actualizables por anon" on public.service_prices
  for update using (true) with check (true);

-- 7) Permisos de tabla para el rol anon (SIN ESTO la anon key recibe
-- "permission denied" aunque existan las políticas RLS: RLS filtra filas,
-- pero el rol necesita el GRANT de tabla para llegar a ellas).
-- Verificado 30 nov 2026 20:00: sin estos GRANT, GET /rest/v1/barbers
-- con la anon key daba 401 "permission denied for table barbers".
grant usage on schema public to anon;
grant select on public.barbers to anon;
grant select, insert, update on public.reservations to anon;
grant select, insert, update, delete on public.booking_activity to anon;
grant select, insert, update, delete on public.settings to anon;
grant select, insert, update on public.service_prices to anon;

-- 8) ENDURECIMIENTO (Parlamento Sesión 27, 1 dic 2026 — entrega piloto).
-- El rol anon YA NO lee ni escribe directo en `reservations`, ni escribe
-- directo en `settings`/`service_prices`. Todo pasa por funciones RPC
-- SECURITY DEFINER con validación en el servidor, y el código (db.js y
-- el bot de Telegram) ya las usa. Idempotente: se puede ejecutar entero
-- cuantas veces sea necesario (create or replace + drop if exists).
-- APLICAR: pegar SOLO esta sección 8 en el SQL Editor y ejecutar. Si se
-- ejecuta el archivo completo, la sección 5 (`alter publication ... add
-- table`) da error si las tablas ya están en la publicación: ese error
-- no impide que esta sección se ejecute después, pero conviene correr
-- la sección 8 sola para ver el "Success" limpio.
--
-- Qué cierra: leer nombres/teléfonos de todos los clientes con un
-- SELECT, cancelar o reescribir cualquier cita, cambiar precios/promo/
-- WhatsApp con un upsert, reservar con precio/duración/día inventados,
-- reservar en domingo o en el pasado, y el solape parcial (la RPC
-- comprueba rangos, no solo la hora exacta, con candado por barbero/día).
-- Qué SIGUE ABIERTO (honesto, piloto con el panel en revisión):
-- - las RPC las puede llamar cualquiera con la anon key: cancelar una
--   cita conociendo su id, listar las reservas del panel, o cambiar un
--   precio dentro del rango $10–$2,000. Lo que ya NO se puede es leer
--   la tabla entera, reescribir columnas a voluntad, borrar filas, ni
--   reservar fuera de las reglas. La autenticación real del dueño
--   (Supabase Auth) es el siguiente paso, no este.
-- - `booking_activity` ("Agendando...") sigue escribible por anon
--   (así funciona el aviso en vivo); no lleva teléfono.
-- - Sin CAPTCHA: un script podría llenar huecos con reservas válidas.
--   La RPC limita a días válidos y al candado por barbero/día, pero no
--   limita por IP. Vigilar la tabla y borrar reservas falsas a mano.

-- 8a) Huecos ocupados: lo único que necesita la página del cliente
-- para marcar "Ocupada". Sin nombres, sin teléfonos, sin ids.
create or replace function public.huecos_ocupados()
returns table (barber_id text, day date, "time" text, duration_minutes integer)
language sql
security definer
stable
set search_path = public
as $$
  select r.barber_id, r.day, r.time, r.duration_minutes
  from public.reservations r
  where r.status = 'active';
$$;

-- 8b) Reservar: valida todo en el servidor. Precio, duración y nombre
-- del servicio los pone el servidor desde service_prices (nunca el
-- navegador). El candado por barbero/día hace atómica la comprobación
-- de solape + inserción (GPT hueco 7).
create or replace function public.reservar_cita(
  p_barber_id text,
  p_service_id text,
  p_day date,
  p_time text,
  p_name text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service_name text;
  v_price integer;
  v_duration integer;
  v_barber_name text;
  v_hours_key text;
  v_hours_value text;
  v_blocks jsonb;
  v_start integer;
  v_end integer;
  v_dow integer;
  v_id uuid;
begin
  if p_name is null or length(btrim(p_name)) < 2 or length(p_name) > 80 then
    raise exception 'Escribe tu nombre.';
  end if;
  if p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) < 10 then
    raise exception 'Escribe tu teléfono (10 dígitos) para confirmarte la cita.';
  end if;
  if p_day is null or p_day < current_date then
    raise exception 'Ese día ya pasó.';
  end if;
  if p_day > current_date + 30 then
    raise exception 'Solo se puede reservar hasta 30 días.';
  end if;
  if p_time is null or p_time !~ '^\d{2}:\d{2}$' then
    raise exception 'Hora no válida.';
  end if;
  v_start := split_part(p_time, ':', 1)::integer * 60 + split_part(p_time, ':', 2)::integer;
  if v_start % 15 <> 0 then
    raise exception 'Hora no válida.';
  end if;

  select name into v_barber_name from public.barbers where id = p_barber_id and active;
  if v_barber_name is null then
    raise exception 'Barbero no válido.';
  end if;

  select price into v_price from public.service_prices where service_id = p_service_id and active;
  if not found then
    raise exception 'Servicio no válido.';
  end if;
  v_service_name := case p_service_id
    when 'corte' then 'Corte de pelo'
    when 'corte-deluxe' then 'Corte de pelo DELUXE'
    when 'corte-barba' then 'Corte y barba'
    when 'corte-barba-deluxe' then 'Corte y barba DELUXE'
    when 'corte-nino' then 'Corte niño'
    when 'diseno-greca' then 'Diseño o greca'
    when 'toalla-caliente' then 'Toalla caliente y masaje'
    when 'cejas' then 'Alineado de cejas'
    when 'pigmento' then 'Aplicación de pigmento'
    else null end;
  v_duration := case p_service_id
    when 'corte' then 60
    when 'corte-deluxe' then 75
    when 'corte-barba' then 60
    when 'corte-barba-deluxe' then 90
    when 'corte-nino' then 60
    when 'diseno-greca' then 10
    when 'toalla-caliente' then 5
    when 'cejas' then 5
    when 'pigmento' then 5
    else null end;
  if v_service_name is null or v_duration is null then
    raise exception 'Servicio no válido.';
  end if;
  v_end := v_start + v_duration;

  v_dow := extract(dow from p_day);
  v_hours_key := case v_dow when 0 then 'hours_sun' when 6 then 'hours_sat' else 'hours_weekday' end;
  select value into v_hours_value from public.settings where key = v_hours_key;
  if v_hours_value is null or v_hours_value = 'closed' then
    raise exception 'Cerrado ese día.';
  end if;
  begin
    v_blocks := v_hours_value::jsonb;
  exception when others then
    raise exception 'Horario no válido.';
  end;
  if not exists (
    select 1 from jsonb_array_elements(v_blocks) b
    where (split_part(b->>'open', ':', 1)::integer * 60 + split_part(b->>'open', ':', 2)::integer) <= v_start
      and v_end <= (split_part(b->>'close', ':', 1)::integer * 60 + split_part(b->>'close', ':', 2)::integer)
  ) then
    raise exception 'Esa hora no está dentro del horario.';
  end if;

  perform pg_advisory_xact_lock(hashtext(coalesce(p_barber_id, '') || '|' || p_day::text));

  if exists (
    select 1 from public.reservations r
    where r.status = 'active' and r.barber_id = p_barber_id and r.day = p_day
      and (split_part(r.time, ':', 1)::integer * 60 + split_part(r.time, ':', 2)::integer) < v_end
      and v_start < (split_part(r.time, ':', 1)::integer * 60 + split_part(r.time, ':', 2)::integer) + coalesce(r.duration_minutes, 60)
  ) then
    raise exception 'Esa hora se acaba de ocupar, elige otra.';
  end if;

  insert into public.reservations
    (barber_id, barber_name, service, price, duration_minutes, day, time, name, phone, status, source)
  values
    (p_barber_id, v_barber_name, v_service_name, v_price, v_duration, p_day, p_time, btrim(p_name), p_phone, 'active', 'pagina-24k')
  returning id into v_id;
  return v_id;
end;
$$;

-- 8c) Cancelar: solo cambia status a 'cancelled'. Ya no se puede
-- reescribir barbero, día, hora, nombre ni reactivar citas.
-- LÍMITE: cualquiera con el id puede cancelar; la autenticación del
-- dueño queda para después. El enlace del panel es privado.
create or replace function public.cancelar_cita(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.reservations set status = 'cancelled'
  where id = p_id and status = 'active';
$$;

-- 8d) Lista completa de reservas (con nombre y teléfono): SOLO para el
-- panel del dueño. LÍMITE: la puede llamar cualquiera con la anon key;
-- por eso el enlace del panel es privado y la autenticación del dueño
-- es el siguiente paso. La página del cliente NUNCA la usa.
create or replace function public.listar_reservas_panel()
returns setof public.reservations
language sql
security definer
stable
set search_path = public
as $$
  select * from public.reservations order by day asc, time asc;
$$;

-- 8e) Cambiar un precio: servicio real, $10–$2,000 (mismo rango que el
-- panel), null solo para el rango $20–$50 de la greca.
create or replace function public.actualizar_precio(p_service_id text, p_price integer, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.service_prices where service_id = p_service_id) then
    raise exception 'Servicio no válido.';
  end if;
  if p_price is not null and (p_price < 10 or p_price > 2000) then
    raise exception 'El precio debe ser de $10 a $2,000.';
  end if;
  if p_price is null and p_service_id <> 'diseno-greca' then
    raise exception 'Ese servicio necesita precio.';
  end if;
  insert into public.service_prices (service_id, price, active, updated_at)
  values (p_service_id, p_price, coalesce(p_active, true), now())
  on conflict (service_id) do update
    set price = excluded.price, active = excluded.active, updated_at = now();
end;
$$;

-- 8f) Guardar un ajuste: solo claves permitidas, cada una con su
-- validación. La promo, el WhatsApp y los horarios pasan por aquí
-- (panel y bot de Telegram). Nada de claves libres ni borrados.
create or replace function public.guardar_ajuste(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_blocks jsonb;
  v_b jsonb;
begin
  if p_key = 'promo_text' then
    if length(p_value) > 120 then raise exception 'La promo es muy larga (máx. 120).'; end if;
  elsif p_key = 'promo_active' then
    if p_value not in ('true', 'false') then raise exception 'promo_active debe ser true o false.'; end if;
  elsif p_key = 'whatsapp_citas' then
    if length(regexp_replace(p_value, '\D', '', 'g')) <> 10 then raise exception 'El teléfono debe tener 10 dígitos.'; end if;
  elsif p_key in ('hours_weekday', 'hours_sat', 'hours_sun') then
    if p_value <> 'closed' then
      begin
        v_blocks := p_value::jsonb;
      exception when others then
        raise exception 'Horario no válido.';
      end;
      if jsonb_typeof(v_blocks) <> 'array' or jsonb_array_length(v_blocks) = 0 then
        raise exception 'Horario no válido.';
      end if;
      for v_b in select * from jsonb_array_elements(v_blocks) loop
        if v_b->>'open' !~ '^\d{2}:\d{2}$' or v_b->>'close' !~ '^\d{2}:\d{2}$' then
          raise exception 'Horario no válido.';
        end if;
        if v_b->>'close' <= v_b->>'open' then
          raise exception 'En cada bloque el cierre debe ser después de la apertura.';
        end if;
      end loop;
    end if;
  elsif p_key = 'horario_nota' then
    if length(p_value) > 200 then raise exception 'La nota es muy larga (máx. 200).'; end if;
  elsif p_key like 'pending\_telegram\_%' then
    if length(p_value) > 2000 then raise exception 'Pendiente muy largo.'; end if;
  else
    raise exception 'Ajuste no permitido.';
  end if;
  insert into public.settings (key, value, updated_at)
  values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;

-- 8g) Borrar un ajuste: SOLO pendientes del bot (pending_telegram_*).
create or replace function public.borrar_ajuste(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.settings where key = p_key and key like 'pending\_telegram\_%';
$$;

-- 8h) Quitar las políticas permisivas de la sección 6 y las de
-- telegram-rls.sql (mismos permisos con otros nombres): anon ya no
-- toca directo `reservations` (ni leer), ni escribe en `settings` /
-- `service_prices`. Quedan: SELECT en barbers, settings y
-- service_prices (la página los lee), y booking_activity como estaba.
drop policy if exists "reservas legibles por anon" on public.reservations;
drop policy if exists "reservas insertables por anon" on public.reservations;
drop policy if exists "reservas cancelables por anon" on public.reservations;
drop policy if exists "settings editables por anon" on public.settings;
drop policy if exists "settings actualizables por anon" on public.settings;
drop policy if exists "ajustes insertables por anon" on public.settings;
drop policy if exists "ajustes actualizables por anon" on public.settings;
drop policy if exists "ajustes borrables por anon" on public.settings;
drop policy if exists "precios editables por anon" on public.service_prices;
drop policy if exists "precios actualizables por anon" on public.service_prices;
drop policy if exists "precios insertables por anon" on public.service_prices;

revoke insert, update, delete, select on public.reservations from anon;
revoke insert, update, delete on public.settings from anon;
revoke insert, update on public.service_prices from anon;

grant execute on function public.huecos_ocupados() to anon;
grant execute on function public.reservar_cita(text, text, date, text, text, text) to anon;
grant execute on function public.cancelar_cita(uuid) to anon;
grant execute on function public.listar_reservas_panel() to anon;
grant execute on function public.actualizar_precio(text, integer, boolean) to anon;
grant execute on function public.guardar_ajuste(text, text) to anon;
grant execute on function public.borrar_ajuste(text) to anon;

-- 9) APROBAR CITAS + CRM (1 dic 2026, voto Miguel "1y3": CRM rutas 1 y 3).
-- - confirmar_cita: una cita pendiente ('active') pasa a 'confirmed'.
--   Solo desde 'active'; cancelar ya no la reactiva.
-- - huecos_ocupados / reservar_cita / cancelar_cita actualizadas: una cita
--   confirmada sigue bloqueando su hora igual que una pendiente.
-- - clientes_crm: una fila por teléfono con sus citas (sin cancelar):
--   nombre, nº de citas, primera y última cita, último servicio, total.
-- APLICAR: pegar SOLO esta sección 9 en el SQL Editor y ejecutar.
-- Idempotente (create or replace + grants).

-- 9a) Huecos ocupados: pendientes Y confirmadas bloquean la hora.
create or replace function public.huecos_ocupados()
returns table (barber_id text, day date, "time" text, duration_minutes integer)
language sql
security definer
stable
set search_path = public
as $$
  select r.barber_id, r.day, r.time, r.duration_minutes
  from public.reservations r
  where r.status in ('active', 'confirmed');
$$;

-- 9b) Reservar: el solape ahora cuenta pendientes y confirmadas.
create or replace function public.reservar_cita(
  p_barber_id text,
  p_service_id text,
  p_day date,
  p_time text,
  p_name text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service_name text;
  v_price integer;
  v_duration integer;
  v_barber_name text;
  v_hours_key text;
  v_hours_value text;
  v_blocks jsonb;
  v_start integer;
  v_end integer;
  v_dow integer;
  v_id uuid;
begin
  if p_name is null or length(btrim(p_name)) < 2 or length(p_name) > 80 then
    raise exception 'Escribe tu nombre.';
  end if;
  if p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) < 10 then
    raise exception 'Escribe tu teléfono (10 dígitos) para confirmarte la cita.';
  end if;
  if p_day is null or p_day < current_date then
    raise exception 'Ese día ya pasó.';
  end if;
  if p_day > current_date + 30 then
    raise exception 'Solo se puede reservar hasta 30 días.';
  end if;
  if p_time is null or p_time !~ '^\d{2}:\d{2}$' then
    raise exception 'Hora no válida.';
  end if;
  v_start := split_part(p_time, ':', 1)::integer * 60 + split_part(p_time, ':', 2)::integer;
  if v_start % 15 <> 0 then
    raise exception 'Hora no válida.';
  end if;

  select name into v_barber_name from public.barbers where id = p_barber_id and active;
  if v_barber_name is null then
    raise exception 'Barbero no válido.';
  end if;

  select price into v_price from public.service_prices where service_id = p_service_id and active;
  if not found then
    raise exception 'Servicio no válido.';
  end if;
  v_service_name := case p_service_id
    when 'corte' then 'Corte de pelo'
    when 'corte-deluxe' then 'Corte de pelo DELUXE'
    when 'corte-barba' then 'Corte y barba'
    when 'corte-barba-deluxe' then 'Corte y barba DELUXE'
    when 'corte-nino' then 'Corte niño'
    when 'diseno-greca' then 'Diseño o greca'
    when 'toalla-caliente' then 'Toalla caliente y masaje'
    when 'cejas' then 'Alineado de cejas'
    when 'pigmento' then 'Aplicación de pigmento'
    else null end;
  v_duration := case p_service_id
    when 'corte' then 60
    when 'corte-deluxe' then 75
    when 'corte-barba' then 60
    when 'corte-barba-deluxe' then 90
    when 'corte-nino' then 60
    when 'diseno-greca' then 10
    when 'toalla-caliente' then 5
    when 'cejas' then 5
    when 'pigmento' then 5
    else null end;
  if v_service_name is null or v_duration is null then
    raise exception 'Servicio no válido.';
  end if;
  v_end := v_start + v_duration;

  v_dow := extract(dow from p_day);
  v_hours_key := case v_dow when 0 then 'hours_sun' when 6 then 'hours_sat' else 'hours_weekday' end;
  select value into v_hours_value from public.settings where key = v_hours_key;
  if v_hours_value is null or v_hours_value = 'closed' then
    raise exception 'Cerrado ese día.';
  end if;
  begin
    v_blocks := v_hours_value::jsonb;
  exception when others then
    raise exception 'Horario no válido.';
  end;
  if not exists (
    select 1 from jsonb_array_elements(v_blocks) b
    where (split_part(b->>'open', ':', 1)::integer * 60 + split_part(b->>'open', ':', 2)::integer) <= v_start
      and v_end <= (split_part(b->>'close', ':', 1)::integer * 60 + split_part(b->>'close', ':', 2)::integer)
  ) then
    raise exception 'Esa hora no está dentro del horario.';
  end if;

  perform pg_advisory_xact_lock(hashtext(coalesce(p_barber_id, '') || '|' || p_day::text));

  if exists (
    select 1 from public.reservations r
    where r.status in ('active', 'confirmed') and r.barber_id = p_barber_id and r.day = p_day
      and (split_part(r.time, ':', 1)::integer * 60 + split_part(r.time, ':', 2)::integer) < v_end
      and v_start < (split_part(r.time, ':', 1)::integer * 60 + split_part(r.time, ':', 2)::integer) + coalesce(r.duration_minutes, 60)
  ) then
    raise exception 'Esa hora se acaba de ocupar, elige otra.';
  end if;

  insert into public.reservations
    (barber_id, barber_name, service, price, duration_minutes, day, time, name, phone, status, source)
  values
    (p_barber_id, v_barber_name, v_service_name, v_price, v_duration, p_day, p_time, btrim(p_name), p_phone, 'active', 'pagina-24k')
  returning id into v_id;
  return v_id;
end;
$$;

-- 9c) Cancelar: se puede cancelar una cita pendiente o confirmada.
create or replace function public.cancelar_cita(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.reservations set status = 'cancelled'
  where id = p_id and status in ('active', 'confirmed');
$$;

-- 9d) Aprobar: una cita pendiente pasa a confirmada. Solo desde 'active'.
create or replace function public.confirmar_cita(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.reservations set status = 'confirmed'
  where id = p_id and status = 'active';
$$;

-- 9e) Clientes del CRM: una fila por teléfono (solo dígitos), con sus
-- citas sin cancelar. El nombre y el último servicio son los del
-- registro más reciente de ese cliente.
create or replace function public.clientes_crm()
returns table (phone text, name text, visits bigint, first_day date, last_day date, last_service text, total_spent integer)
language sql
security definer
stable
set search_path = public
as $$
  select
    regexp_replace(r.phone, '\D', '', 'g') as phone,
    (array_agg(r.name order by r.created_at desc, r.day desc))[1] as name,
    count(*) as visits,
    min(r.day) as first_day,
    max(r.day) as last_day,
    (array_agg(r.service order by r.day desc, r.created_at desc))[1] as last_service,
    coalesce(sum(r.price), 0)::integer as total_spent
  from public.reservations r
  where r.status <> 'cancelled' and r.phone is not null
    and length(regexp_replace(r.phone, '\D', '', 'g')) >= 10
  group by regexp_replace(r.phone, '\D', '', 'g')
  order by max(r.day) desc;
$$;

grant execute on function public.huecos_ocupados() to anon;
grant execute on function public.reservar_cita(text, text, date, text, text, text) to anon;
grant execute on function public.cancelar_cita(uuid) to anon;
grant execute on function public.confirmar_cita(uuid) to anon;
grant execute on function public.clientes_crm() to anon;

-- 9f) La tabla `reservations` solo permitía status 'active'/'cancelled'
-- (check de la sección 1, línea 45). Sin este cambio, confirmar_cita
-- falla con error 23514 (verificado 1 dic 2026 13:10). Se amplía el
-- check para incluir 'confirmed'. El nombre del constraint suele ser
-- `reservations_status_check` (nombre automático de Postgres para un
-- check en línea); si el proyecto lo creó con otro nombre, buscarlo
-- antes con: select conname from pg_constraint where
-- conrelid = 'public.reservations'::regclass and
-- pg_get_constraintdef(oid) like '%status%';
alter table public.reservations drop constraint if exists reservations_status_check;
alter table public.reservations add constraint reservations_status_check check (status in ('active', 'confirmed', 'cancelled'));

-- 10) PIN del panel del dueño (1 dic 2026, Miguel: PIN por defecto
-- 123456; al entrar, el panel pide crear el PIN propio en automático).
-- El PIN se guarda como hash SHA-256 con sal 'panel-24k:' en
-- settings.panel_pin_hash. cambiar_pin solo permite cambiarlo si se
-- conoce el hash actual, para que nadie lo sobreescriba a ciegas.
-- Semilla: hash de 'panel-24k:123456' =
-- 5a022c0c8a0e51413b6999a7828899c0f27af29609e950d82ed9cd9f80e62197
-- (verificado en Node: sha256('panel-24k:123456')).
create or replace function public.cambiar_pin(p_actual_hash text, p_nuevo_hash text)
returns void language plpgsql security definer as $$
declare v_actual text;
begin
  if p_nuevo_hash is null or length(p_nuevo_hash) <> 64 then
    raise exception 'PIN nuevo no válido';
  end if;
  select value into v_actual from public.settings where key = 'panel_pin_hash';
  if v_actual is null then
    raise exception 'PIN no inicializado';
  end if;
  if v_actual <> p_actual_hash then
    raise exception 'PIN actual incorrecto';
  end if;
  update public.settings set value = p_nuevo_hash, updated_at = now() where key = 'panel_pin_hash';
end;
$$;
grant execute on function public.cambiar_pin(text, text) to anon;

insert into public.settings (key, value)
values ('panel_pin_hash', '5a022c0c8a0e51413b6999a7828899c0f27af29609e950d82ed9cd9f80e62197')
on conflict (key) do nothing;
