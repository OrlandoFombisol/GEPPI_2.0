// Valores iniciales de un formulario: solo los campos que el formulario conoce.
// Las filas de las tablas traen además datos calculados (p. ej. sedesActivas o
// empresaNombre) que no son columnas: si se envían, la base rechaza el guardado.
export function valoresIniciales(campos, registro) {
  return Object.fromEntries(
    Object.entries(campos).map(([k, porDefecto]) => [k, registro?.[k] ?? porDefecto])
  )
}
