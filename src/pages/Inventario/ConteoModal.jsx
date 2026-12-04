import { useMemo, useRef, useState } from 'react'
import { ClipboardCheck, Download, Upload, CheckCircle2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import { inventarioDB, auditoriaDB }  from '@/db'
import { MODULO, ACCION }             from '@/constants'
import { hoyISO, formatearFecha }     from '@/utils/dates'
import { Modal, FormField, Select, Button, AlertBanner } from '@/components/ui'
import {
  COLUMNAS_CONTEO, filasPlantilla, interpretarConteo, resumenConteo,
} from '@/utils/conteoInventario'

function descargarPlantilla(epps, inventario, sede) {
  const ws = XLSX.utils.aoa_to_sheet([COLUMNAS_CONTEO, ...filasPlantilla(epps, inventario, sede)])
  ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 44 }, { wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 13 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Conteo')
  const nombre = sede.nombre.replace(/[^\p{L}\p{N}]+/gu, '_')
  XLSX.writeFile(wb, `Conteo_inventario_${nombre}_${hoyISO()}.xlsx`)
}

async function leerHoja(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' })
}

const signo = n => (n > 0 ? `+${n}` : String(n))

export default function ConteoModal({ epps, sedes, inventario, sedeInicial, usuarioId, onAplicado, onClose }) {
  const [sedeId,    setSedeId]    = useState(sedeInicial || '')
  const [conteo,    setConteo]    = useState(null)   // { filas, sinContar, archivo }
  const [error,     setError]     = useState('')
  const [aplicando, setAplicando] = useState(false)
  const [resultado, setResultado] = useState(null)   // { aplicados, fallidos: [{eppNombre, mensaje}] }
  const inputRef = useRef(null)

  const sede    = sedes.find(s => String(s.id) === String(sedeId)) || null
  const resumen = useMemo(() => (conteo ? resumenConteo(conteo) : null), [conteo])
  const visibles = useMemo(
    () => (conteo ? conteo.filas.filter(f => f.error || f.cambia) : []), [conteo])

  const cambiarSede = id => { setSedeId(id); setConteo(null); setError(''); setResultado(null) }

  const subir = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !sede) return
    setError(''); setConteo(null); setResultado(null)
    try {
      const leido = interpretarConteo(await leerHoja(file), { epps, inventario, sede })
      if (leido.filas.length === 0) {
        setError('El archivo no tiene ninguna fila con «Cantidad contada». Llena esa columna y súbelo de nuevo.')
        return
      }
      setConteo({ ...leido, archivo: file.name })
    } catch (err) {
      setError(err.message || 'No se pudo leer el archivo.')
    }
  }

  const aplicar = async () => {
    setAplicando(true)
    const fecha = formatearFecha(hoyISO())
    const fallidos = []
    let aplicados = 0
    for (const f of conteo.filas.filter(x => !x.error && x.cambia)) {
      try {
        await inventarioDB.fijarConteo(f.eppId, sede.id, f.contado, {
          stockMinimo: f.minimo,
          motivo: f.existe ? `Conteo físico del ${fecha}` : `Inventario inicial · conteo del ${fecha}`,
          usuarioId,
        })
        aplicados++
      } catch (err) {
        fallidos.push({ eppNombre: f.eppNombre, mensaje: err.message })
      }
    }
    await auditoriaDB.registrar(MODULO.INVENTARIO, ACCION.IMPORTAR,
      `Conteo físico en ${sede.nombre}: ${aplicados} EPP actualizados` +
      (fallidos.length ? `, ${fallidos.length} con error` : ''), null, usuarioId)
    setAplicando(false)
    setConteo(null)
    setResultado({ aplicados, fallidos })
    onAplicado()
  }

  const puedeAplicar = !!conteo && resumen.conError === 0 && resumen.conCambio > 0

  return (
    <Modal
      open
      onClose={aplicando ? () => {} : onClose}
      title="Cargar conteo de inventario"
      icon={ClipboardCheck} color="#045C94"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={aplicando}>
            {resultado ? 'Cerrar' : 'Cancelar'}
          </Button>
          {conteo && (
            <Button onClick={aplicar} loading={aplicando} disabled={!puedeAplicar}>
              {resumen.conCambio > 0 ? `Aplicar conteo (${resumen.conCambio})` : 'Aplicar conteo'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Descarga la plantilla de la sede, escribe lo que hay en la columna
          «Cantidad contada» y súbela. Lo que dejes vacío no cambia.
        </p>

        <FormField label="Sede o bodega" required>
          <Select value={sedeId} onChange={e => cambiarSede(e.target.value)} disabled={aplicando}>
            <option value="">Seleccionar sede</option>
            {sedes.map(s => <option key={s.id} value={String(s.id)}>{s.nombre}</option>)}
          </Select>
        </FormField>

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" iconLeft={Download} disabled={!sede || aplicando}
                  onClick={() => descargarPlantilla(epps, inventario, sede)}>
            Descargar plantilla
          </Button>
          <Button variant="outline" iconLeft={Upload} disabled={!sede || aplicando}
                  onClick={() => inputRef.current?.click()}>
            Subir conteo
          </Button>
          <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={subir} />
        </div>

        {error && <AlertBanner level="danger" message={error} />}

        {conteo && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              <span className="font-semibold">{conteo.archivo}</span>
              {' · '}{resumen.conCambio} con cambio
              {' · '}{resumen.iguales} igual{resumen.iguales === 1 ? '' : 'es'} al sistema
              {' · '}{resumen.sinContar} sin contar
              {resumen.conError > 0 && <> · <span className="font-semibold text-red-700">{resumen.conError} con error</span></>}
            </p>

            {resumen.conError > 0 && (
              <AlertBanner level="danger"
                message="Corrige en el archivo las filas marcadas y súbelo de nuevo. No se aplica nada mientras haya errores." />
            )}
            {resumen.conError === 0 && resumen.conCambio === 0 && (
              <AlertBanner level="info" message="Lo contado coincide con el sistema: no hay nada que cambiar." />
            )}

            {visibles.length > 0 && (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-auto max-h-72">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                      <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <th className="px-3 py-2">EPP</th>
                        <th className="px-3 py-2 text-right">Sistema</th>
                        <th className="px-3 py-2 text-right">Contado</th>
                        <th className="px-3 py-2 text-right">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibles.map(f => (
                        <tr key={f.linea} className="border-b border-slate-100 last:border-0">
                          <td className="px-3 py-2 text-slate-800">
                            {f.eppNombre || `Fila ${f.linea}`}
                            {f.error && (
                              <span className="block text-xs text-red-700">Fila {f.linea}: {f.error}</span>
                            )}
                            {!f.error && !f.existe && (
                              <span className="block text-xs text-slate-500">Nuevo en esta sede</span>
                            )}
                            {!f.error && f.minimo !== null && (
                              <span className="block text-xs text-slate-500">Mínimo pasa a {f.minimo}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-500">{f.error ? '—' : f.sistema}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">{f.error ? '—' : f.contado}</td>
                          <td className={[
                            'px-3 py-2 text-right tabular-nums font-semibold',
                            f.error || f.diferencia === 0 ? 'text-slate-400'
                              : f.diferencia > 0 ? 'text-green-700' : 'text-red-700',
                          ].join(' ')}>
                            {f.error ? '—' : signo(f.diferencia)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {resultado && (
          <div className="space-y-2">
            <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
              <span>
                Conteo aplicado en {sede?.nombre}: {resultado.aplicados} EPP actualizado{resultado.aplicados === 1 ? '' : 's'}.
              </span>
            </div>
            {resultado.fallidos.length > 0 && (
              <AlertBanner level="danger" message={
                `${resultado.fallidos.length} no se pudieron guardar: ` +
                resultado.fallidos.map(x => `${x.eppNombre} (${x.mensaje})`).join('; ')
              } />
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
