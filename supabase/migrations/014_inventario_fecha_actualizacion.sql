-- El inventario no guardaba cuándo se movió por última vez: la columna
-- «Actualizado» de la pantalla salía siempre vacía. Cada movimiento del
-- kardex deja ahora su fecha en la fila de inventario.
alter table public.inventario
  add column if not exists fecha_ultima_actualizacion timestamptz;

-- El kardex mostraba «Saldo anterior» y «Saldo nuevo» pero no se guardaban
alter table public.movimiento_inventario
  add column if not exists saldo_anterior  integer,
  add column if not exists saldo_posterior integer;

create or replace function public.inventario_marcar_actualizado()
returns trigger language plpgsql as $$
begin
  update public.inventario
     set fecha_ultima_actualizacion = coalesce(new.fecha, now())
   where id = new.inventario_id;
  return new;
end $$;

drop trigger if exists trg_inventario_actualizado on public.movimiento_inventario;
create trigger trg_inventario_actualizado
  after insert on public.movimiento_inventario
  for each row execute function public.inventario_marcar_actualizado();

-- Lo que ya existe toma la fecha de su último movimiento
update public.inventario i
   set fecha_ultima_actualizacion = m.ultima
  from (select inventario_id, max(fecha) ultima
          from public.movimiento_inventario group by inventario_id) m
 where m.inventario_id = i.id;

notify pgrst, 'reload schema';
