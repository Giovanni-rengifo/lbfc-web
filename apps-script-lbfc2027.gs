/**
 * LBFC — Apps Script único (solo lectura), Sheet unificada "LBFC Web App 2027"
 * Reemplaza a apps-script-estadisticas.gs + apps-script-finanzas-congelado.gs:
 * ahora Estadísticas y Finanzas viven en la MISMA Sheet, así que un solo
 * script las sirve a las dos con reglas distintas.
 *
 * Lista blanca de hojas (HOJAS_PUBLICAS): solo estas se publican completas.
 * Cualquier hoja nueva que agregues después (PAGOS, SANCIONES, PARAMETROS,
 * etc.) queda privada por defecto hasta que la agregues a mano aquí abajo
 * — a propósito, para no exponer algo nuevo sin darte cuenta.
 *
 * ASIGNACION_PAGOS es un caso especial: nunca se publica completa, solo
 * los 4 campos públicos (CAMPOS_ASIGNACION_PAGOS). Monto, VIP, Perdonado
 * y Registro_Cancelado NUNCA salen de aquí. Las filas con
 * Registro_Cancelado=TRUE tampoco salen (se tratan como si no existieran).
 *
 * JUGADORES también es un caso especial: solo los 4 campos públicos
 * (CAMPOS_JUGADORES). Jerarquia y VIP son internos de la directiva y
 * NUNCA salen de aquí, aunque la web tampoco los use.
 *
 * CONVOCATORIA (decisión de Giovanni, 29-dic-2026): de cada convocado de la
 * fecha vigente sí es público el puesto, cuántos partidos tiene a favor o
 * debe, si tiene multa y si está sancionado. Se calcula aquí leyendo PAGOS,
 * SANCIONES y PARAMETROS; ningún monto sale de este script.
 *
 * A_FAVOR (decisión de Giovanni, 29 y 30-dic-2026): de quienes tienen saldo a
 * favor sí es público el puesto en la fila (por fecha de pago y turno), el
 * número de partidos, el saldo en dinero, la fecha del último pago y, si es
 * distinta, la del pago que le da el puesto.
 *
 * TORNEO es otro caso especial: viene de una Sheet APARTE ("LBFC Torneo
 * 2026", TORNEO_SHEET_ID), independiente de la principal — el dinero del
 * torneo no se mezcla con PAGOS/ASIGNACION_PAGOS. Por decisión expresa de
 * Giovanni (14-dic-2026) el estado de pago del torneo SÍ es público, pero
 * solo ese: Monto y Forma_Pago NUNCA salen (lista CAMPOS_TORNEO). Solo
 * lectura, como todo este script. Si la Sheet del torneo falla o no se
 * puede abrir, el resto de la respuesta sale igual (TORNEO queda vacío).
 *
 * ─── MONTAJE (una sola vez) ───
 * 1. Abrir la Sheet "LBFC Web App 2027" → Extensiones → Apps Script.
 * 2. Pegar este código y guardar.
 * 3. Implementar → Nueva implementación → Aplicación web:
 *      Ejecutar como: Yo · Acceso: Cualquier usuario.
 * 4. Copiar la URL /exec → pegarla en index.html → FUENTES.
 * 5. Probar la URL en el navegador: debe verse el JSON con ALINEACIONES,
 *    EVENTOS, PARTIDOS y COMUNICADOS completas, y JUGADORES/ASIGNACION_PAGOS
 *    con solo sus 4 campos públicos por fila (sin Jerarquia/VIP/Monto/etc.).
 */

// Mantenimiento: con true, solo recibe datos quien traiga la clave del enlace
// privado. Aquí va únicamente el SHA-256 de la clave (el repo es público).
// Para reabrir la app al público: false + Implementar → Nueva versión.
var MANTENIMIENTO = true;
var HASH_CLAVE = "2554b6d45c33fdd1e010bd4bdf5ef1124f8e725fb786019177d4dd9df1c8dcdb";

var CUPO = 24;
var HOJAS_PUBLICAS =["ALINEACIONES", "EVENTOS", "PARTIDOS", "COMUNICADOS"];
var CAMPOS_JUGADORES = ["id_jugador", "nombre_jugador", "posicion_jugador", "ubicacion"];
var CAMPOS_ASIGNACION_PAGOS = ["id_jugador", "nombre_jugador", "fecha_partido", "tipo_asignacion"];

// Sheet aparte del torneo anual (Google Sheet "LBFC Torneo 2026", pestaña TORNEO_JUGADORES)
var TORNEO_SHEET_ID = "1mD0TyIpGx3pNdl6tfAhPYJCJ2d-cfkz4NR-U7droxBY";
var TORNEO_HOJA = "TORNEO_JUGADORES";
// Solo estos campos salen. Forma_Pago y Monto quedan fuera a propósito.
var CAMPOS_TORNEO = ["nombre_jugador", "pertenencia", "es_arquero", "equipo", "pagado", "invitado_por"];

function doGet(e) {
  if (MANTENIMIENTO && !claveValida(e)) return responder({ MANTENIMIENTO: true });

  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var resultado = {};

  HOJAS_PUBLICAS.forEach(function (nombre) {
    var hoja = libro.getSheetByName(nombre);
    if (hoja) resultado[nombre] = hojaAObjetos(hoja);
  });

  var hojaJug = libro.getSheetByName("JUGADORES");
  if (hojaJug) resultado.JUGADORES = jugadoresPublicos(hojaJug);

  var hojaAsig = libro.getSheetByName("ASIGNACION_PAGOS");
  if (hojaAsig) resultado.ASIGNACION_PAGOS = asignacionPagosPublica(hojaAsig);

  resultado.TORNEO = torneoPublico();
  var cuentas = cuentasDe(libro);
  resultado.CONVOCATORIA = convocatoriaPublica(libro, cuentas);
  resultado.A_FAVOR = aFavorPublico(libro, cuentas);

  return responder(resultado);
}

function responder(datos) {
  return ContentService
    .createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);
}

function claveValida(e) {
  var clave = (e && e.parameter && e.parameter.clave) || "";
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, clave, Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); })
    .join("");
  return hash === HASH_CLAVE;
}

// Lee la Sheet aparte del torneo. Falla en silencio (devuelve []) para no
// tumbar el resto de la respuesta si la Sheet no está o no hay permiso.
function torneoPublico() {
  try {
    var hoja = SpreadsheetApp.openById(TORNEO_SHEET_ID).getSheetByName(TORNEO_HOJA);
    if (!hoja) return [];
    var valores = hoja.getDataRange().getValues();
    if (valores.length < 2) return [];
    var cabecera = valores.shift().map(normalizar);
    var indices = CAMPOS_TORNEO.map(function (c) { return cabecera.indexOf(c); });
    if (indices[0] === -1) return [];

    return valores
      .filter(function (f) { return String(f[indices[0]] || "").trim() !== ""; })
      .map(function (f) {
        return {
          Nombre_Jugador: String(f[indices[0]]).trim(),
          Pertenencia: indices[1] === -1 ? "" : String(f[indices[1]] || ""),
          Es_Arquero: indices[2] === -1 ? false : esVerdadero(f[indices[2]]),
          Equipo: indices[3] === -1 ? "" : String(f[indices[3]] || "").trim(),
          Pagado: indices[4] === -1 ? false : esVerdadero(f[indices[4]]),
          Invitado_Por: indices[5] === -1 ? "" : String(f[indices[5]] || "").trim()
        };
      });
  } catch (err) {
    return [];
  }
}

// AppSheet puede escribir Yes/No como TRUE/FALSE, "Y"/"N" o "Sí"/"No"
function esVerdadero(v) {
  if (v === true) return true;
  return ["true", "y", "yes", "si", "sí", "verdadero", "1"].indexOf(String(v).trim().toLowerCase()) !== -1;
}

// Solo los 4 campos públicos; Jerarquia y VIP nunca salen de aquí
function jugadoresPublicos(hoja) {
  var valores = hoja.getDataRange().getValues();
  var cabecera = valores.shift().map(normalizar);
  var indices = CAMPOS_JUGADORES.map(function (c) { return cabecera.indexOf(c); });

  return valores
    .filter(function (f) { return f[indices[0]] !== "" && f[indices[0]] != null; })
    .map(function (f) {
      return {
        ID_Jugador: f[indices[0]],
        Nombre_Jugador: f[indices[1]],
        Posicion_Jugador: String(f[indices[2]] || ""),
        Ubicacion: String(f[indices[3]] || "")
      };
    });
}

// Convierte una hoja completa en lista de objetos {cabecera: valor}
function hojaAObjetos(hoja) {
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cabecera = valores.shift().map(String);
  return valores
    .filter(function (f) { return f[0] !== "" && f[0] != null; })
    .map(function (f) {
      var obj = {};
      cabecera.forEach(function (campo, i) { obj[campo] = comoValor(f[i]); });
      return obj;
    });
}

// Solo los 4 campos públicos; excluye filas con Registro_Cancelado=TRUE
function asignacionPagosPublica(hoja) {
  var valores = hoja.getDataRange().getValues();
  var cabecera = valores.shift().map(normalizar);
  var indices = CAMPOS_ASIGNACION_PAGOS.map(function (c) { return cabecera.indexOf(c); });
  var idxCancelado = cabecera.indexOf("registro_cancelado");

  return valores
    .filter(function (f) {
      if (f[indices[0]] === "" || f[indices[0]] == null) return false;
      if (idxCancelado !== -1 && f[idxCancelado] === true) return false;
      return true;
    })
    .map(function (f) {
      return {
        ID_Jugador: f[indices[0]],
        Nombre_Jugador: f[indices[1]],
        Fecha_Partido: comoFecha(f[indices[2]]),
        Tipo_Asignacion: String(f[indices[3]] || "")
      };
    });
}

// ─── Cuentas por jugador (uso interno: nada de esto se publica tal cual) ───
// Mismas reglas que Total_Pagado / Total_Cobrado de AppSheet: cobrado =
// partidos no perdonados ni cancelados + multas.
function cuentasDe(libro) {
  var c = { precio: 0, cobrado: {}, multas: {}, pagos: {} };
  c.asig = filasDe(libro, "ASIGNACION_PAGOS").filter(function (a) {
    return !esVerdadero(a.registro_cancelado);
  });
  c.sanciones = filasDe(libro, "SANCIONES");

  filasDe(libro, "PARAMETROS").forEach(function (p) {
    if (p.enlace === "Partido") c.precio = Number(p.valor) || 0;
  });
  c.asig.forEach(function (a) {
    if (esVerdadero(a.perdonado)) return;
    c.cobrado[a.id_jugador] = (c.cobrado[a.id_jugador] || 0) + (Number(a.monto) || 0);
  });
  c.sanciones.forEach(function (s) {
    if (s.tipo_sancion !== "Multa") return;
    var valor = Number(s.valor) || 0;
    c.multas[s.id_jugador] = (c.multas[s.id_jugador] || 0) + valor;
    c.cobrado[s.id_jugador] = (c.cobrado[s.id_jugador] || 0) + valor;
  });
  filasDe(libro, "PAGOS").forEach(function (p) {
    (c.pagos[p.id_jugador] = c.pagos[p.id_jugador] || []).push({
      fecha: comoFecha(p.fecha_pago), turno: Number(p.turno) || 0,
      monto: Number(p.monto) || 0, fila: p._fila
    });
  });
  return c;
}

// Pago más antiguo sin consumir (FIFO): es el que da el lugar en la fila.
// Mismo criterio que Primera_Fecha_Pago / Primer_Turno en AppSheet.
function pagoSinUsar(pagos, cobrado) {
  var propios = (pagos || []).slice().sort(function (x, y) {
    return x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : x.fila - y.fila;
  });
  var r = { total: 0, fecha: "", turno: 0, ultimo: "" };
  propios.forEach(function (p) {
    r.total += p.monto;
    if (p.monto > 0) r.ultimo = p.fecha;
    if (!r.fecha && p.monto > 0 && r.total > cobrado) r.fecha = p.fecha;
  });
  if (r.fecha) {
    r.turno = Math.min.apply(null, propios
      .filter(function (p) { return p.fecha === r.fecha && p.monto > 0; })
      .map(function (p) { return p.turno; }));
  }
  return r;
}

// ─── Jugadores con saldo a favor (pestaña Saldos) ───
// Solo quienes tienen saldo a favor (aunque no alcance para un partido),
// numerados por la fecha de su pago sin usar y, el mismo día, por turno. Sale
// el puesto, el número de partidos, el saldo y las fechas; nunca el turno ni
// los pagos uno por uno.
function aFavorPublico(libro, c) {
  if (!c.precio) return [];
  return filasDe(libro, "JUGADORES")
    .map(function (j) {
      var cobrado = c.cobrado[j.id_jugador] || 0;
      var p = pagoSinUsar(c.pagos[j.id_jugador], cobrado);
      return {
        dato: {
          ID_Jugador: j.id_jugador,
          Nombre_Jugador: j.nombre_jugador,
          A_Favor: Math.floor((p.total - cobrado) / c.precio),
          Saldo: p.total - cobrado,
          Ultimo_Pago: p.ultimo,
          En_Fila_Desde: p.fecha
        },
        turno: p.turno
      };
    })
    .filter(function (x) { return x.dato.Saldo > 0; })
    .sort(function (x, y) {
      var a = x.dato.En_Fila_Desde, b = y.dato.En_Fila_Desde;
      return a < b ? -1 : a > b ? 1 : x.turno - y.turno;
    })
    .map(function (x, i) {
      x.dato.Puesto = i + 1;
      return x.dato;
    });
}

// ─── Convocatoria ordenada (mismas reglas que las columnas de AppSheet) ───
// Lee PAGOS, SANCIONES y PARAMETROS solo para calcular. Hacia afuera salen
// únicamente conteos de partidos y marcas: NUNCA montos, fechas de pago,
// turno ni Jerarquia. Solo la convocatoria de la fecha más reciente.
function convocatoriaPublica(libro, cuentas) {
  var asig = cuentas.asig, precio = cuentas.precio, sanciones = cuentas.sanciones;
  var cobrado = cuentas.cobrado, multas = cuentas.multas, pagos = cuentas.pagos;
  var tipos = ["Convocado", "Lista de espera", "Partido"];
  var fechas = asig
    .filter(function (a) { return tipos.indexOf(String(a.tipo_asignacion)) !== -1; })
    .map(function (a) { return comoFecha(a.fecha_partido); })
    .sort();
  if (!fechas.length) return [];
  var fecha = fechas[fechas.length - 1];

  var jerarquia = {};
  filasDe(libro, "JUGADORES").forEach(function (j) { jerarquia[j.id_jugador] = j.jerarquia; });

  // Partido anterior: la última fecha con alineación antes de esta convocatoria
  var anterior = filasDe(libro, "ALINEACIONES")
    .map(function (a) { return comoFecha(a.fecha_partido); })
    .filter(function (f) { return f && f < fecha; })
    .sort()
    .pop();

  function sancionado(id) {
    if (!anterior) return false;
    var roja = false, hasta = 0, antes = 0;
    sanciones.forEach(function (s) {
      if (s.id_jugador !== id) return;
      var f = comoFecha(s.fecha_partido);
      if (s.tipo_sancion === "Tarjeta roja" && f === anterior) roja = true;
      if (s.tipo_sancion === "Tarjeta amarilla") {
        if (f <= anterior) hasta++;
        if (f < anterior) antes++;
      }
    });
    return roja || Math.floor(hasta / 3) > Math.floor(antes / 3);
  }

  var rango = { "Presidente": 1, "Directivo": 2, "Familia": 3, "Golden Pass": 4, "Portero": 5 };

  var lista = asig
    .filter(function (a) {
      return comoFecha(a.fecha_partido) === fecha && a.tipo_asignacion !== "Torneo";
    })
    .map(function (a) {
      var id = a.id_jugador;
      var sinUsar = pagoSinUsar(pagos[id], cobrado[id] || 0);
      var total = sinUsar.total, turno = sinUsar.turno;
      var saldo = total - (cobrado[id] || 0);
      var castigado = sancionado(id);
      return {
        id: id,
        nombre: a.nombre_jugador,
        tipo: String(a.tipo_asignacion),
        saldo: saldo,
        sancionado: castigado,
        clave: [castigado ? 2 : saldo < 0 ? 1 : 0, rango[jerarquia[id]] || 6,
                sinUsar.fecha || "9999-99-99", turno, a._fila]
      };
    });

  lista.sort(function (x, y) {
    for (var i = 0; i < x.clave.length; i++) {
      if (x.clave[i] !== y.clave[i]) return x.clave[i] < y.clave[i] ? -1 : 1;
    }
    return 0;
  });

  return lista.map(function (j, i) {
    var deficit = j.saldo < 0 ? -j.saldo : 0;
    var multa = multas[j.id] || 0;
    return {
      ID_Jugador: j.id,
      Nombre_Jugador: j.nombre,
      Fecha_Partido: fecha,
      Tipo_Asignacion: j.tipo,
      Puesto: i + 1,
      Estado: j.sancionado ? "sancionado" : i < CUPO ? "entra" : "espera",
      A_Favor: precio && j.saldo > 0 ? Math.floor(j.saldo / precio) : 0,
      Debe: precio && deficit > multa ? Math.ceil((deficit - multa) / precio) : 0,
      Multa: deficit > 0 && multa > 0
    };
  });
}

// Filas de una hoja como objetos con cabeceras normalizadas (uso interno,
// nunca se publican tal cual)
function filasDe(libro, nombre) {
  var hoja = libro.getSheetByName(nombre);
  if (!hoja) return [];
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cabecera = valores.shift().map(normalizar);
  return valores
    .map(function (f, i) {
      var obj = { _fila: i };
      cabecera.forEach(function (c, j) { obj[c] = f[j]; });
      return obj;
    })
    .filter(function (o) { return o[cabecera[0]] !== "" && o[cabecera[0]] != null; });
}

// Tolerante a tildes y mayúsculas ("Fecha_Partido" vs "fecha_partido")
function normalizar(s) {
  return String(s).toLowerCase()
    .replace(/[áàä]/g, "a").replace(/[éèë]/g, "e").replace(/[íìï]/g, "i")
    .replace(/[óòö]/g, "o").replace(/[úùü]/g, "u").replace(/\s+/g, "_");
}

function comoValor(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "America/Bogota", "yyyy-MM-dd");
  return v;
}

function comoFecha(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "America/Bogota", "yyyy-MM-dd");
  return String(v || "").slice(0, 10);
}
