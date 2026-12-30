/**
 * LBFC — Convocatoria vía Google Form
 * Reemplaza el tecleo manual 1x1 tras la encuesta de WhatsApp: cada jugador
 * responde el Form y este script escribe/actualiza su fila en
 * ASIGNACION_PAGOS, decidiendo solo Convocado vs Lista de espera con las
 * mismas reglas de AppSheet (2027).
 *
 * Proyecto de Apps Script APARTE, colgado del FORM — NO de la Sheet, NO del
 * publicado apps-script-lbfc2027.gs. Así nunca hay riesgo de tocar el
 * pipeline de solo lectura de la web (ese sigue siendo 100% de lectura,
 * sin excepciones, como dice PRODUCT.md — este es un script distinto, para
 * un propósito distinto, igual que ya existe AppSheet para capturar datos).
 *
 * Solo ESCRIBE en ASIGNACION_PAGOS (ID_Asignacion, ID_Jugador,
 * Nombre_Jugador, Fecha_Partido, Tipo_Asignacion). Para ordenar LEE PAGOS,
 * SANCIONES, ALINEACIONES y los cobros (decisión de Giovanni, 29-dic-2026);
 * ningún monto se escribe, se envía ni se muestra.
 *
 * ─── MONTAJE (una sola vez) ───
 * 1. Form "Convocatorias LBFC" con estas preguntas (título EXACTO):
 *      - "Nombre Jugador"     → Lista desplegable.
 *      - "Fecha Convocatoria" → Lista desplegable.
 *      - (Opcional) "¿Vas a jugar este domingo?" → Sí / No. Sin ella, cada
 *        respuesta cuenta como inscripción.
 * 2. En el Form: ⋮ (arriba a la derecha) → Editor de secuencias de comandos.
 * 3. Pegar este archivo completo y guardar (Ctrl+S).
 * 4. En el desplegable de funciones (arriba, junto a ▶) elegir
 *    "actualizarListaJugadores" y ejecutar. Autorizar los permisos que pida
 *    (es tu propia cuenta). Esto llena "Nombre Jugador" con los jugadores de
 *    JUGADORES y "Fecha Convocatoria" con el próximo domingo. Correrla cada
 *    semana antes de compartir el Form.
 * 5. ⏰ Activadores (barra izquierda) → Añadir activador:
 *      Función: alRecibirRespuesta · Origen del evento: Del formulario ·
 *      Tipo de evento: Al enviar el formulario.
 * 6. (Opcional) Otro activador para el resumen automático por correo:
 *      Función: enviarResumenConvocatoria · Origen del evento: Basado en
 *      tiempo · Tipo: Temporizador diario, la hora que prefieras.
 *      Si no lo agregas, puedes correr esa función a mano cuando quieras
 *      el texto para pegar en el grupo de WhatsApp.
 * 7. Publicar el Form (botón "Publicar"). Probar respondiendo el Form una vez y revisar que la fila aparezca en
 *    ASIGNACION_PAGOS con el Tipo_Asignacion correcto.
 *
 * ─── ORDEN ───
 *   1. Sancionado (roja en el partido anterior, o amarilla que completa 3):
 *      no entra.
 *   2. Con deuda (multas incluidas): detrás de todos, entra si sobran cupos.
 *   3. Jerarquia → pago sin usar más antiguo → turno → orden de respuesta.
 *   Quien ya está como "Partido" ocupa cupo y no se vuelve a tocar.
 */

var SHEET_ID = "1QVvVeKqW-rUhagvWi0gLftwpf-JkJ97JWPU29tb0Hag";
var CUPO_CONVOCADOS = 24;
var CORREO_ADMIN = "giovanni.rengifo@gmail.com";

var PREGUNTA_JUGADOR = "Nombre Jugador";
var PREGUNTA_FECHA = "Fecha Convocatoria";
var PREGUNTA_RESPUESTA = "¿Vas a jugar este domingo?";

// Menor número = mayor prioridad
var ORDEN_JERARQUIA = {
  "Presidente": 1,
  "Directivo": 2,
  "Familia": 3,
  "Golden Pass": 4,
  "Portero": 5,
  "Jugador": 6
};

function alRecibirRespuesta(e) {
  var nombreConId = (e.namedValues[PREGUNTA_JUGADOR] || [])[0];
  var respuesta = (e.namedValues[PREGUNTA_RESPUESTA] || ["Sí"])[0];
  if (!nombreConId) return;

  // Dos respuestas al tiempo no deben pisarse
  var candado = LockService.getScriptLock();
  candado.waitLock(30000);
  try {
    var libro = SpreadsheetApp.openById(SHEET_ID);
    var hojaAsig = libro.getSheetByName("ASIGNACION_PAGOS");
    var fecha = proximoDomingo();
    var idJugador = extraerId(nombreConId) || idPorNombre(libro, nombreConId);
    if (!idJugador) return;

    quitarFila(hojaAsig, idJugador, fecha);

    var yaJuega = filasDe(libro, "ASIGNACION_PAGOS").some(function (a) {
      return String(a.id_jugador) === idJugador && comoFecha(a.fecha_partido) === fecha
        && a.tipo_asignacion === "Partido" && !esVerdadero(a.registro_cancelado);
    });
    if (esSi(respuesta) && !yaJuega) {
      var jugador = buscarJugador(libro.getSheetByName("JUGADORES"), idJugador);
      if (jugador) agregarFila(hojaAsig, idJugador, jugador.nombre, fecha);
    }

    reclasificarConvocatoria(libro, fecha);
  } finally {
    candado.releaseLock();
  }
}

function esSi(respuesta) {
  return String(respuesta || "").trim().toLowerCase().indexOf("s") === 0;
}

function extraerId(texto) {
  var m = String(texto || "").match(/\(([^)]+)\)\s*$/);
  return m ? m[1].trim() : null;
}

function idPorNombre(libro, nombre) {
  var buscado = String(nombre).trim();
  var fila = filasDe(libro, "JUGADORES").filter(function (j) {
    return String(j.nombre_jugador).trim() === buscado;
  })[0];
  return fila ? String(fila.id_jugador) : null;
}

// Recalcula Convocado/Lista de espera de TODOS los pendientes de esa fecha
// (no solo el que acaba de responder): así un "No" libera cupo y promueve
// a quien seguía en la fila.
function reclasificarConvocatoria(libro, fecha) {
  var hojaAsig = libro.getSheetByName("ASIGNACION_PAGOS");
  var iTipo = hojaAsig.getDataRange().getValues()[0].map(normalizar).indexOf("tipo_asignacion");
  var r = ordenarPendientes(libro, fecha);
  var libres = CUPO_CONVOCADOS - r.yaJugando;

  r.pendientes.forEach(function (p, i) {
    var tipo = !p.sancionado && i < libres ? "Convocado" : "Lista de espera";
    hojaAsig.getRange(p.fila, iTipo + 1).setValue(tipo);
  });
}

// Pendientes de la fecha ya ordenados, y cuántos cupos están ocupados
function ordenarPendientes(libro, fecha) {
  var jerarquia = {};
  filasDe(libro, "JUGADORES").forEach(function (j) { jerarquia[j.id_jugador] = String(j.jerarquia); });

  var asig = filasDe(libro, "ASIGNACION_PAGOS").filter(function (a) {
    return !esVerdadero(a.registro_cancelado);
  });
  var sanciones = filasDe(libro, "SANCIONES");

  var cobrado = {};
  asig.forEach(function (a) {
    if (esVerdadero(a.perdonado)) return;
    cobrado[a.id_jugador] = (cobrado[a.id_jugador] || 0) + (Number(a.monto) || 0);
  });
  sanciones.forEach(function (s) {
    if (s.tipo_sancion !== "Multa") return;
    cobrado[s.id_jugador] = (cobrado[s.id_jugador] || 0) + (Number(s.valor) || 0);
  });

  var pagos = {};
  filasDe(libro, "PAGOS").forEach(function (p) {
    (pagos[p.id_jugador] = pagos[p.id_jugador] || []).push({
      fecha: comoFecha(p.fecha_pago), turno: Number(p.turno) || 0,
      monto: Number(p.monto) || 0, fila: p.fila
    });
  });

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

  var delDia = asig.filter(function (a) { return comoFecha(a.fecha_partido) === fecha; });

  var pendientes = delDia
    .filter(function (a) {
      return a.tipo_asignacion === "Convocado" || a.tipo_asignacion === "Lista de espera";
    })
    .map(function (a) {
      var id = a.id_jugador;
      var propios = (pagos[id] || []).slice().sort(function (x, y) {
        return x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : x.fila - y.fila;
      });
      var total = 0, sinUsar = null;
      propios.forEach(function (p) {
        total += p.monto;
        if (!sinUsar && p.monto > 0 && total > (cobrado[id] || 0)) sinUsar = p.fecha;
      });
      var turno = !sinUsar ? 0 : Math.min.apply(null, propios
        .filter(function (p) { return p.fecha === sinUsar && p.monto > 0; })
        .map(function (p) { return p.turno; }));
      var castigado = sancionado(id);
      return {
        fila: a.fila,
        nombre: a.nombre_jugador,
        sancionado: castigado,
        clave: [castigado ? 2 : total < (cobrado[id] || 0) ? 1 : 0,
                ORDEN_JERARQUIA[jerarquia[id]] || 6,
                sinUsar || "9999-99-99", turno, a.fila]
      };
    });

  pendientes.sort(function (x, y) {
    for (var i = 0; i < x.clave.length; i++) {
      if (x.clave[i] !== y.clave[i]) return x.clave[i] < y.clave[i] ? -1 : 1;
    }
    return 0;
  });

  return {
    pendientes: pendientes,
    yaJugando: delDia.filter(function (a) { return a.tipo_asignacion === "Partido"; }).length
  };
}

// Filas de una hoja como objetos con cabeceras normalizadas; "fila" es el
// número de fila real en la Sheet
function filasDe(libro, nombre) {
  var hoja = libro.getSheetByName(nombre);
  if (!hoja) return [];
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cabecera = valores.shift().map(normalizar);
  return valores
    .map(function (f, i) {
      var obj = { fila: i + 2 };
      cabecera.forEach(function (c, j) { obj[c] = f[j]; });
      return obj;
    })
    .filter(function (o) { return o[cabecera[0]] !== "" && o[cabecera[0]] != null; });
}

function esVerdadero(v) {
  if (v === true) return true;
  return ["true", "y", "yes", "si", "sí", "verdadero", "1"].indexOf(String(v).trim().toLowerCase()) !== -1;
}

// Solo quita la respuesta pendiente: lo ya cobrado o cancelado no se borra
function quitarFila(hojaAsig, idJugador, fecha) {
  var datos = hojaAsig.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iId = cabecera.indexOf("id_jugador");
  var iFecha = cabecera.indexOf("fecha_partido");
  var iTipo = cabecera.indexOf("tipo_asignacion");
  var iCancelado = cabecera.indexOf("registro_cancelado");

  for (var f = datos.length - 1; f >= 1; f--) {
    var tipo = datos[f][iTipo];
    if (tipo !== "Convocado" && tipo !== "Lista de espera") continue;
    if (iCancelado !== -1 && esVerdadero(datos[f][iCancelado])) continue;
    if (String(datos[f][iId]) === idJugador && comoFecha(datos[f][iFecha]) === fecha) {
      hojaAsig.deleteRow(f + 1);
    }
  }
}

function agregarFila(hojaAsig, idJugador, nombre, fecha) {
  var cabecera = hojaAsig.getDataRange().getValues()[0].map(normalizar);
  var fila = new Array(cabecera.length).fill("");
  asignar(fila, cabecera, "id_asignacion", Utilities.getUuid());
  asignar(fila, cabecera, "id_jugador", idJugador);
  asignar(fila, cabecera, "nombre_jugador", nombre);
  asignar(fila, cabecera, "fecha_partido", fecha);
  asignar(fila, cabecera, "tipo_asignacion", "Lista de espera"); // reclasificarConvocatoria() lo corrige enseguida
  hojaAsig.appendRow(fila);
}

function asignar(fila, cabecera, campo, valor) {
  var i = cabecera.indexOf(campo);
  if (i !== -1) fila[i] = valor;
}

function buscarJugador(hojaJug, idJugador) {
  var datos = hojaJug.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iId = cabecera.indexOf("id_jugador");
  var iNombre = cabecera.indexOf("nombre_jugador");
  var iJerarquia = cabecera.indexOf("jerarquia");

  for (var f = 1; f < datos.length; f++) {
    if (String(datos[f][iId]) === idJugador) {
      return { nombre: datos[f][iNombre], jerarquia: String(datos[f][iJerarquia] || "Jugador") };
    }
  }
  return null;
}

function proximoDomingo() {
  var hoyStr = Utilities.formatDate(new Date(), "America/Bogota", "yyyy-MM-dd");
  var hoyUTC = new Date(hoyStr + "T12:00:00Z"); // mediodía UTC: lejos de cualquier borde de huso horario
  var dias = (7 - hoyUTC.getUTCDay()) % 7; // getUTCDay(): 0 = domingo
  var resultado = new Date(hoyUTC.getTime() + dias * 86400000);
  return Utilities.formatDate(resultado, "America/Bogota", "yyyy-MM-dd");
}

// Tolerante a tildes y mayúsculas, igual que en apps-script-lbfc2027.gs
function normalizar(s) {
  return String(s).toLowerCase()
    .replace(/[áàä]/g, "a").replace(/[éèë]/g, "e").replace(/[íìï]/g, "i")
    .replace(/[óòö]/g, "o").replace(/[úùü]/g, "u").replace(/\s+/g, "_");
}

function comoFecha(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "America/Bogota", "yyyy-MM-dd");
  return String(v || "").slice(0, 10);
}

// ─── Preparar el Form: correr a mano antes de compartirlo cada semana ───
function actualizarListaJugadores() {
  var libro = SpreadsheetApp.openById(SHEET_ID);
  var nombres = filasDe(libro, "JUGADORES")
    .map(function (j) { return String(j.nombre_jugador).trim(); })
    .filter(function (n, i, todos) { return n && todos.indexOf(n) === i; })
    .sort(function (a, b) { return a.localeCompare(b, "es"); });

  ponerOpciones(PREGUNTA_JUGADOR, nombres);
  ponerOpciones(PREGUNTA_FECHA, [textoFecha(proximoDomingo())]);
}

function ponerOpciones(titulo, opciones) {
  var item = FormApp.getActiveForm().getItems()
    .filter(function (it) { return it.getTitle() === titulo; })[0];
  if (!item) throw new Error('No encontré una pregunta llamada "' + titulo + '" en el Form.');
  if (item.getType() === FormApp.ItemType.MULTIPLE_CHOICE) {
    item.asMultipleChoiceItem().setChoiceValues(opciones);
  } else {
    item.asListItem().setChoiceValues(opciones);
  }
}

function textoFecha(iso) {
  var meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
               "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var p = iso.split("-").map(Number);
  return "Domingo " + p[2] + " de " + meses[p[1] - 1] + " " + p[0];
}

// ─── Resumen para pegar en WhatsApp — activador diario o a mano ───
function enviarResumenConvocatoria() {
  var fecha = proximoDomingo();
  var libro = SpreadsheetApp.openById(SHEET_ID);
  var r = ordenarPendientes(libro, fecha);
  var libres = CUPO_CONVOCADOS - r.yaJugando;

  var convocados = [];
  var espera = [];
  r.pendientes.forEach(function (p, i) {
    var linea = (r.yaJugando + i + 1) + ". " + p.nombre + (p.sancionado ? " (sancionado)" : "");
    (!p.sancionado && i < libres ? convocados : espera).push(linea);
  });

  var texto = "Convocatoria " + fecha + "\n\n"
    + "Convocados (" + convocados.length + "):\n" + convocados.join("\n")
    + "\n\nLista de espera (" + espera.length + "):\n" + (espera.join("\n") || "—");

  MailApp.sendEmail(CORREO_ADMIN, "Convocatoria " + fecha, texto);
}
