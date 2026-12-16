import { describe, it, expect } from 'vitest'
import { valoresIniciales } from './formularios'

const CAMPOS = { nombre: '', estado: 'ACTIVO' }

describe('valoresIniciales', () => {
  it('sin registro usa los valores por defecto', () => {
    expect(valoresIniciales(CAMPOS, null)).toEqual(CAMPOS)
  })

  it('descarta lo que no es campo del formulario', () => {
    const fila = { id: 1, nombre: 'A', estado: 'INACTIVO', sedesActivas: 2, empresaNombre: 'X' }
    expect(valoresIniciales(CAMPOS, fila)).toEqual({ nombre: 'A', estado: 'INACTIVO' })
  })

  it('un campo vacío en la base toma el valor por defecto', () => {
    expect(valoresIniciales(CAMPOS, { nombre: null, estado: 'ACTIVO' }).nombre).toBe('')
  })
})
