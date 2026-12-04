#!/bin/bash
# Deja SST sin inventario ni entregas para empezar con datos reales.
# Lo que había eran datos de prueba (confirmado por Tecnología el 2026-12-04).
#
#   bash limpiar-inventario-y-entregas.sh            → solo muestra lo que hay
#   bash limpiar-inventario-y-entregas.sh --limpiar  → respalda y borra
#
# No toca: trabajadores, cargos, catálogo de EPP, sedes, empresas, checklists,
# extintores, condiciones inseguras ni usuarios.
set -euo pipefail
cd "$(dirname "$0")"

PSQL="docker compose -p geepi exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -P pager=off"

mostrar() {
  $PSQL <<'SQL'
\echo == CUÁNTO HAY ==
select 'inventario' tabla, count(*) from inventario
union all select 'movimiento_inventario', count(*) from movimiento_inventario
union all select 'entrega', count(*) from entrega
union all select 'detalle_entrega', count(*) from detalle_entrega
union all select 'firma', count(*) from firma
union all select 'alerta (EPP, stock, firma)', count(*) from alerta
  where tipo in ('VENCIMIENTO_EPP','VENCIMIENTO_DOTACION','STOCK_BAJO','STOCK_AGOTADO','ENTREGA_PENDIENTE','FIRMA_PENDIENTE');

\echo == ENTREGAS POR ESTADO ==
select estado, count(*), min(fecha_entrega) desde, max(fecha_entrega) hasta from entrega group by estado order by 1;

\echo == EPP CON NOMBRE REPETIDO EN EL CATÁLOGO ==
select e.id, e.item, e.nombre, e.estado, e.version,
       (select count(*) from asignacion_cargo_epp a where a.epp_id = e.id) cargos
  from epp e
 where lower(trim(e.nombre)) in (select lower(trim(nombre)) from epp group by 1 having count(*) > 1)
 order by e.nombre, e.id;

\echo == SEDES CON NOMBRE REPETIDO ==
select id, nombre, estado, empresa_id from sede
 where lower(trim(nombre)) in (select lower(trim(nombre)) from sede group by 1 having count(*) > 1)
 order by nombre, id;

\echo == INVENTARIO ==
select e.id epp_id, e.item, e.nombre, s.id sede_id, s.nombre sede, i.cantidad, i.stock_minimo
  from inventario i join epp e on e.id = i.epp_id join sede s on s.id = i.sede_id
 order by e.item, e.id, s.id;
SQL
}

mostrar

if [ "${1:-}" != "--limpiar" ]; then
  echo "Solo consulta. Para borrar: bash $0 --limpiar"
  exit 0
fi

# 1. Respaldo completo antes de tocar nada
# La carpeta de respaldos es del administrador del servidor
sudo mkdir -p ../respaldos
SELLO=$(date +%Y%m%d-%H%M)
RESPALDO="../respaldos/geepi_db_pre-limpieza-inventario-$SELLO.sql.gz"
docker compose -p geepi exec -T db pg_dumpall -U postgres </dev/null | gzip | sudo tee "$RESPALDO.tmp" >/dev/null
sudo mv "$RESPALDO.tmp" "$RESPALDO"
TAMANO=$(sudo stat -c %s "$RESPALDO")
if [ "$TAMANO" -lt 100000 ]; then
  echo "El respaldo quedó muy pequeño ($TAMANO bytes): no se borra nada." >&2
  exit 1
fi
echo "Respaldo: $RESPALDO ($TAMANO bytes)"

# Copia legible del inventario de prueba, por si hay que consultarlo
$PSQL -A -F ';' <<'SQL' | sudo tee "../respaldos/inventario-de-prueba-$SELLO.csv" >/dev/null
select e.item, e.nombre epp, s.nombre sede, i.cantidad, i.stock_minimo
  from inventario i join epp e on e.id = i.epp_id join sede s on s.id = i.sede_id
 order by e.item, s.nombre;
SQL

# 2. Borrado, todo o nada. TRUNCATE sin CASCADE: si otra tabla dependiera de
#    estas, falla y no borra nada. Las actas vuelven a empezar en la n.º 1.
$PSQL <<'SQL'
begin;
delete from alerta
 where tipo in ('VENCIMIENTO_EPP','VENCIMIENTO_DOTACION','STOCK_BAJO','STOCK_AGOTADO','ENTREGA_PENDIENTE','FIRMA_PENDIENTE');
truncate table firma, detalle_entrega, entrega, movimiento_inventario, inventario restart identity;
commit;
SQL

echo "== DESPUÉS =="
mostrar
echo "$(date -Is) inventario y entregas de prueba borrados. Respaldo: $RESPALDO"
