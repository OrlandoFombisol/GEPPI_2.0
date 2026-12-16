-- Los datos mensuales y los planes de acción de Indicadores nunca se guardaban:
-- la pantalla envía columnas que no existían (PGRST204 «Could not find the
-- 'ejecutadas' column») y el guardado necesita una regla única por indicador,
-- mes y año. No borra ni cambia datos. Si hubiera filas repetidas en
-- dato_indicador, la regla única falla y no se aplica nada: hay que revisarlas antes.
begin;

alter table public.dato_indicador
  add column if not exists ejecutadas  numeric,
  add column if not exists programadas numeric;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.dato_indicador'::regclass
                    and conname = 'dato_indicador_indicador_mes_año_key') then
    alter table public.dato_indicador
      add constraint "dato_indicador_indicador_mes_año_key" unique (indicador_id, mes, año);
  end if;
end $$;

alter table public.plan_accion_indicador
  add column if not exists plan_accion     text,
  add column if not exists fecha_ejecucion date,
  add column if not exists observaciones   text;

commit;

notify pgrst, 'reload schema';
