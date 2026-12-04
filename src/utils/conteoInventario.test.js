import { describe, it, expect } from 'vitest'
import { COLUMNAS_CONTEO, filasPlantilla, interpretarConteo, resumenConteo } from './conteoInventario'

const sede = { id: 7, nombre: 'GRANABASTOS' }
const epps = [
  { id: 1, item: 1, nombre: 'Casco de seguridad tipo I', estado: 'ACTIVO' },
  { id: 2, item: 5, nombre: 'Botas de seguridad punta acero', estado: 'ACTIVO' },
  { id: 3, item: 8, nombre: 'Cofia desechable', estado: 'ACTIVO' },
  { id: 4, item: 9, nombre: 'Gafas viejas', estado: 'INACTIVO' },
  { id: 5, item: 1, nombre: 'Casco de seguridad tipo I', estado: 'ACTIVO' }, // repetido en catálogo
]
const inventario = [
  { id: 10, eppId: 1, sedeId: 7, stockActual: 55, stockMinimo: 5 },
  { id: 11, eppId: 2, sedeId: 7, stockActual: 18, stockMinimo: 5 },
  { id: 12, eppId: 2, sedeId: 99, stockActual: 400, stockMinimo: 5 }, // otra sede
]
const ctx = { epps, inventario, sede }
const hoja = filas => [COLUMNAS_CONTEO, ...filas]

describe('filasPlantilla', () => {
  it('trae los EPP activos en orden de ítem con el stock de esa sede', () => {
    const filas = filasPlantilla(epps, inventario, sede)
    expect(filas.map(f => f[0])).toEqual([1, 5, 2, 3])
    expect(filas[0]).toEqual([1, 1, 'Casco de seguridad tipo I', 'GRANABASTOS', 55, '', 5])
    expect(filas[2][4]).toBe(18) // no toma los 400 de la otra sede
    expect(filas[3][4]).toBe(0)
  })
})

describe('interpretarConteo', () => {
  it('calcula la diferencia contra el sistema y deja sin tocar lo no contado', () => {
    const r = interpretarConteo(hoja([
      [1, 1, 'Casco de seguridad tipo I', 'GRANABASTOS', 55, 40, 5],
      [2, 5, 'Botas de seguridad punta acero', 'GRANABASTOS', 18, 18, 5],
      [3, 8, 'Cofia desechable', 'GRANABASTOS', 0, '', 5],
    ]), ctx)
    expect(r.sinContar).toBe(1)
    expect(r.filas).toHaveLength(2)
    expect(r.filas[0]).toMatchObject({ eppId: 1, sistema: 55, contado: 40, diferencia: -15, cambia: true, existe: true })
    expect(r.filas[1]).toMatchObject({ eppId: 2, diferencia: 0, cambia: false })
    expect(resumenConteo(r)).toEqual({ conCambio: 1, iguales: 1, conError: 0, sinContar: 1 })
  })

  it('usa el stock real del sistema, no el que venga escrito en el archivo', () => {
    const r = interpretarConteo(hoja([[2, 5, 'Botas', 'GRANABASTOS', 999, 20, '']]), ctx)
    expect(r.filas[0]).toMatchObject({ sistema: 18, diferencia: 2 })
  })

  it('un EPP que no estaba en la sede entra como nuevo; contado en cero no crea fila', () => {
    const r = interpretarConteo(hoja([
      [3, 8, 'Cofia desechable', 'GRANABASTOS', 0, 30, 10],
      [5, 1, 'Casco de seguridad tipo I', 'GRANABASTOS', 0, 0, 10],
    ]), ctx)
    expect(r.filas[0]).toMatchObject({ existe: false, diferencia: 30, minimo: 10, cambia: true })
    expect(r.filas[1]).toMatchObject({ existe: false, diferencia: 0, cambia: false })
  })

  it('cambiar solo el mínimo de una fila que existe cuenta como cambio', () => {
    const r = interpretarConteo(hoja([[1, 1, 'Casco', 'GRANABASTOS', 55, 55, 12]]), ctx)
    expect(r.filas[0]).toMatchObject({ diferencia: 0, minimo: 12, cambia: true })
  })

  it('el código manda aunque el nombre esté repetido en el catálogo', () => {
    const r = interpretarConteo(hoja([[5, 1, 'Casco de seguridad tipo I', 'GRANABASTOS', 0, 3, '']]), ctx)
    expect(r.filas[0]).toMatchObject({ eppId: 5, error: null, diferencia: 3 })
  })

  it('sin código busca por nombre, sin importar tildes ni mayúsculas', () => {
    const r = interpretarConteo(hoja([['', '', '  COFIA   desechable ', '', '', 4, '']]), ctx)
    expect(r.filas[0]).toMatchObject({ eppId: 3, contado: 4, error: null })
  })

  it('marca los errores sin frenar las demás filas', () => {
    const r = interpretarConteo(hoja([
      [77, '', 'No existe', 'GRANABASTOS', 0, 1, ''],
      ['', '', 'Casco de seguridad tipo I', 'GRANABASTOS', 0, 1, ''],
      ['', '', 'Guante inventado', '', '', 1, ''],
      [2, 5, 'Botas', 'PLANTA SOLEDAD', 18, 5, ''],
      [1, 1, 'Casco', 'GRANABASTOS', 55, -3, ''],
      [3, 8, 'Cofia', 'GRANABASTOS', 0, 'doce', ''],
      [2, 5, 'Botas', 'GRANABASTOS', 18, 2.5, ''],
    ]), ctx)
    const errores = r.filas.map(f => f.error)
    expect(errores[0]).toMatch(/código 77 no existe/)
    expect(errores[1]).toMatch(/varios EPP con este nombre/)
    expect(errores[2]).toMatch(/no está en el catálogo/)
    expect(errores[3]).toMatch(/otra sede \(PLANTA SOLEDAD\)/)
    expect(errores[4]).toMatch(/no es una cantidad válida/)
    expect(errores[5]).toMatch(/no es una cantidad válida/)
    expect(errores[6]).toMatch(/no es una cantidad válida/)
    expect(resumenConteo(r).conError).toBe(7)
  })

  it('no acepta el mismo EPP dos veces', () => {
    const r = interpretarConteo(hoja([
      [1, 1, 'Casco', 'GRANABASTOS', 55, 10, ''],
      [1, 1, 'Casco', 'GRANABASTOS', 55, 12, ''],
    ]), ctx)
    expect(r.filas[0].error).toBeNull()
    expect(r.filas[1].error).toMatch(/repetido en el archivo/)
  })

  it('acepta filas de título encima del encabezado y números como texto', () => {
    const r = interpretarConteo([
      ['Conteo de inventario — GRANABASTOS'], [],
      COLUMNAS_CONTEO,
      [1, 1, 'Casco', 'GRANABASTOS', 55, ' 60 ', ''],
    ], ctx)
    expect(r.filas[0]).toMatchObject({ linea: 4, contado: 60, diferencia: 5 })
  })

  it('rechaza un archivo que no es la plantilla', () => {
    expect(() => interpretarConteo([['cargo', 'empresa'], ['ALMACENISTA', 'X']], ctx))
      .toThrow(/no es la plantilla de conteo/)
  })
})
