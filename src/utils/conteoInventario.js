// Conteo físico de inventario por Excel: una plantilla por sede con todos los
// EPP activos; quien cuenta llena «Cantidad contada» y la sube.

export const COLUMNAS_CONTEO = [
  'Código', 'Ítem', 'EPP', 'Sede', 'Stock en sistema', 'Cantidad contada', 'Stock mínimo',
]

const norm = v => String(v ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .trim().toLowerCase().replace(/\s+/g, ' ')

const vacio = v => v === null || v === undefined || String(v).trim() === ''

/** Entero ≥ 0 o null si no lo es («12», 12, «12,0» valen; «12,5», «-1», «doce» no) */
function enteroNoNegativo(v) {
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'))
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** Filas de la plantilla: todos los EPP activos, con lo que el sistema tiene en esa sede */
export function filasPlantilla(epps, inventario, sede) {
  const porEpp = new Map(
    inventario.filter(i => i.sedeId === sede.id).map(i => [i.eppId, i]))
  return epps
    .filter(e => e.estado === 'ACTIVO')
    .sort((a, b) => (a.item || 0) - (b.item || 0) || a.nombre.localeCompare(b.nombre, 'es'))
    .map(e => {
      const inv = porEpp.get(e.id)
      return [e.id, e.item ?? '', e.nombre, sede.nombre, inv?.stockActual ?? 0, '', inv?.stockMinimo ?? 5]
    })
}

/**
 * Convierte la hoja subida (matriz de celdas) en filas listas para revisar.
 * No guarda nada. Cada fila contada sale con su diferencia o con su error.
 *
 * @returns {{ filas: Array, sinContar: number }}
 *   fila: { linea, eppId, eppNombre, eppItem, sistema, contado, diferencia,
 *           minimo, existe, cambia, error }
 */
export function interpretarConteo(matriz, { epps, inventario, sede }) {
  const idxEncabezado = matriz.findIndex(f => f.some(c => norm(c) === 'cantidad contada'))
  if (idxEncabezado === -1) {
    throw new Error('El archivo no es la plantilla de conteo: no tiene la columna «Cantidad contada».')
  }
  const encabezado = matriz[idxEncabezado].map(norm)
  const col = nombre => encabezado.indexOf(norm(nombre))
  const cCodigo = col('Código'), cEpp = col('EPP'), cSede = col('Sede')
  const cContado = col('Cantidad contada'), cMinimo = col('Stock mínimo')
  if (cCodigo === -1 && cEpp === -1) {
    throw new Error('El archivo no tiene la columna «Código» ni «EPP»: no se puede saber qué se contó.')
  }

  const eppPorId = new Map(epps.map(e => [e.id, e]))
  const eppPorNombre = new Map()
  for (const e of epps) {
    const k = norm(e.nombre)
    eppPorNombre.set(k, [...(eppPorNombre.get(k) || []), e])
  }
  const invPorEpp = new Map(
    inventario.filter(i => i.sedeId === sede.id).map(i => [i.eppId, i]))

  const filas = []
  const vistos = new Set()
  let sinContar = 0

  matriz.slice(idxEncabezado + 1).forEach((celdas, i) => {
    if (!celdas || celdas.every(vacio)) return
    const linea = idxEncabezado + 2 + i
    const nombreEscrito = cEpp === -1 ? '' : String(celdas[cEpp] ?? '').trim()
    if (vacio(celdas[cContado])) { sinContar++; return }

    const fila = {
      linea, eppId: null, eppNombre: nombreEscrito, eppItem: null,
      sistema: 0, contado: null, diferencia: 0, minimo: null,
      existe: false, cambia: false, error: null,
    }
    filas.push(fila)

    // Qué EPP es: manda el código; sin código, el nombre si no está repetido
    let epp
    if (cCodigo !== -1 && !vacio(celdas[cCodigo])) {
      epp = eppPorId.get(Number(celdas[cCodigo])) || null
      if (!epp) { fila.error = `El código ${celdas[cCodigo]} no existe en el catálogo de EPP.`; return }
    } else {
      const candidatos = eppPorNombre.get(norm(nombreEscrito)) || []
      if (candidatos.length === 0) { fila.error = 'Este EPP no está en el catálogo.'; return }
      if (candidatos.length > 1)   { fila.error = 'Hay varios EPP con este nombre: usa la plantilla, que trae el código.'; return }
      epp = candidatos[0]
    }
    fila.eppId = epp.id
    fila.eppNombre = epp.nombre
    fila.eppItem = epp.item ?? null

    if (cSede !== -1 && !vacio(celdas[cSede]) && norm(celdas[cSede]) !== norm(sede.nombre)) {
      fila.error = `La fila es de otra sede (${String(celdas[cSede]).trim()}).`
      return
    }
    if (vistos.has(epp.id)) { fila.error = 'Este EPP está repetido en el archivo.'; return }
    vistos.add(epp.id)

    const contado = enteroNoNegativo(celdas[cContado])
    if (contado === null) { fila.error = `«${celdas[cContado]}» no es una cantidad válida (número entero, sin negativos).`; return }

    const inv = invPorEpp.get(epp.id)
    fila.existe  = !!inv
    fila.sistema = inv?.stockActual ?? 0
    fila.contado = contado
    fila.diferencia = contado - fila.sistema

    if (cMinimo !== -1 && !vacio(celdas[cMinimo])) {
      const minimo = enteroNoNegativo(celdas[cMinimo])
      if (minimo === null) { fila.error = `«${celdas[cMinimo]}» no es un stock mínimo válido.`; return }
      // Solo cuenta como cambio si la fila ya existe o se va a crear
      if (minimo !== (inv?.stockMinimo ?? 5)) fila.minimo = minimo
    }

    // Un EPP que no está en la sede y se contó en cero no crea fila
    fila.cambia = fila.diferencia !== 0 || (fila.minimo !== null && (fila.existe || contado > 0))
  })

  return { filas, sinContar }
}

/** Resumen para mostrar antes de aplicar */
export function resumenConteo({ filas, sinContar }) {
  return {
    conCambio: filas.filter(f => !f.error && f.cambia).length,
    iguales:   filas.filter(f => !f.error && !f.cambia).length,
    conError:  filas.filter(f => f.error).length,
    sinContar,
  }
}
