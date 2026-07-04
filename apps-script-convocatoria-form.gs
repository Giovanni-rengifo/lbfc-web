/**
 * LBFC — Convocatoria vía Google Form
 * Reemplaza el tecleo manual 1x1 tras la encuesta de WhatsApp: cada jugador
 * responde el Form y este script escribe/actualiza su fila en
 * ASIGNACION_PAGOS, decidiendo solo Convocado vs Lista de espera según
 * cupo y jerarquía.
 *
 * Proyecto de Apps Script APARTE, colgado del FORM — NO de la Sheet, NO del
 * publicado apps-script-lbfc2027.gs. Así nunca hay riesgo de tocar el
 * pipeline de solo lectura de la web (ese sigue siendo 100% de lectura,
 * sin excepciones, como dice PRODUCT.md — este es un script distinto, para
 * un propósito distinto, igual que ya existe AppSheet para capturar datos).
 *
 * Solo lee/escribe los 4 campos públicos de ASIGNACION_PAGOS (ID_Jugador,
 * Nombre_Jugador, Fecha_Partido, Tipo_Asignacion) y Nombre_Jugador/Jerarquia
 * de JUGADORES. NUNCA toca PAGOS ni Monto/VIP/Perdonado/Registro_Cancelado.
 *
 * ─── MONTAJE (una sola vez) ───
 * 1. Crear el Form a mano con 2 preguntas (el texto debe ser EXACTO, el
 *    script busca las preguntas por ese título):
 *      - "¿Quién eres?"                → Lista desplegable, sin opciones.
 *      - "¿Vas a jugar este domingo?"  → Opción múltiple: Sí / No.
 * 2. En el Form: ⋮ (arriba a la derecha) → Editor de secuencias de comandos.
 * 3. Pegar este archivo completo y guardar (Ctrl+S).
 * 4. En el desplegable de funciones (arriba, junto a ▶) elegir
 *    "actualizarListaJugadores" y ejecutar. Autorizar los permisos que pida
 *    (es tu propia cuenta). Esto llena "¿Quién eres?" con los jugadores de
 *    JUGADORES. Volver a correrla a mano cada vez que entre un jugador nuevo.
 * 5. ⏰ Activadores (barra izquierda) → Añadir activador:
 *      Función: alRecibirRespuesta · Origen del evento: Del formulario ·
 *      Tipo de evento: Al enviar el formulario.
 * 6. (Opcional) Otro activador para el resumen automático por correo:
 *      Función: enviarResumenConvocatoria · Origen del evento: Basado en
 *      tiempo · Tipo: Temporizador diario, la hora que prefieras.
 *      Si no lo agregas, puedes correr esa función a mano cuando quieras
 *      el texto para pegar en el grupo de WhatsApp.
 * 7. Probar respondiendo el Form una vez y revisar que la fila aparezca en
 *    ASIGNACION_PAGOS con el Tipo_Asignacion correcto.
 *
 * Nota sobre prioridad: el desempate por Saldo_Neto que usa Orden_Jerarquia
 * en AppSheet NO se replica aquí — depende de PAGOS, fuera de alcance para
 * cualquier script de este proyecto. Aquí el desempate dentro de una misma
 * Jerarquia es el orden de llegada de la respuesta.
 */

var SHEET_ID = "1QVvVeKqW-rUhagvWi0gLftwpf-JkJ97JWPU29tb0Hag";
var CUPO_CONVOCADOS = 24;
var CORREO_ADMIN = "giovanni.rengifo@gmail.com";

var PREGUNTA_JUGADOR = "¿Quién eres?";
var PREGUNTA_RESPUESTA = "¿Vas a jugar este domingo?";

// Menor número = mayor prioridad. Sin desempate por dinero (ver nota arriba);
// dentro del mismo nivel desempata el orden de llegada de la respuesta.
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
  var respuesta = (e.namedValues[PREGUNTA_RESPUESTA] || [])[0];
  var idJugador = extraerId(nombreConId);
  if (!idJugador) return;

  var libro = SpreadsheetApp.openById(SHEET_ID);
  var hojaAsig = libro.getSheetByName("ASIGNACION_PAGOS");
  var hojaJug = libro.getSheetByName("JUGADORES");
  var fecha = proximoDomingo();

  quitarFila(hojaAsig, idJugador, fecha);

  if (esSi(respuesta)) {
    var jugador = buscarJugador(hojaJug, idJugador);
    if (jugador) agregarFila(hojaAsig, idJugador, jugador.nombre, fecha);
  }

  reclasificarConvocatoria(hojaAsig, hojaJug, fecha);
}

function esSi(respuesta) {
  return String(respuesta || "").trim().toLowerCase().indexOf("s") === 0;
}

function extraerId(texto) {
  var m = String(texto || "").match(/\(([^)]+)\)\s*$/);
  return m ? m[1].trim() : null;
}

// Recalcula Convocado/Lista de espera de TODOS los pendientes de esa fecha
// (no solo el que acaba de responder): así un "No" libera cupo y promueve
// a quien seguía en la fila, y alguien de jerarquía alta que responde tarde
// también se reordena bien.
function reclasificarConvocatoria(hojaAsig, hojaJug, fecha) {
  var datos = hojaAsig.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iId = cabecera.indexOf("id_jugador");
  var iFecha = cabecera.indexOf("fecha_partido");
  var iTipo = cabecera.indexOf("tipo_asignacion");

  var pendientes = [];
  for (var f = 1; f < datos.length; f++) {
    var fila = datos[f];
    if (comoFecha(fila[iFecha]) !== fecha) continue;
    var tipo = String(fila[iTipo] || "");
    if (tipo !== "Convocado" && tipo !== "Lista de espera") continue;
    var jugador = buscarJugador(hojaJug, String(fila[iId]));
    pendientes.push({
      fila: f + 1, // fila real en la Sheet (datos incluye cabecera en índice 0)
      prioridad: (jugador && ORDEN_JERARQUIA[jugador.jerarquia]) || 99,
      orden: f // orden de llegada = posición actual en la Sheet, estable
    });
  }

  pendientes.sort(function (a, b) {
    return (a.prioridad - b.prioridad) || (a.orden - b.orden);
  });

  pendientes.forEach(function (p, i) {
    var nuevoTipo = i < CUPO_CONVOCADOS ? "Convocado" : "Lista de espera";
    hojaAsig.getRange(p.fila, iTipo + 1).setValue(nuevoTipo);
  });
}

function quitarFila(hojaAsig, idJugador, fecha) {
  var datos = hojaAsig.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iId = cabecera.indexOf("id_jugador");
  var iFecha = cabecera.indexOf("fecha_partido");

  for (var f = datos.length - 1; f >= 1; f--) {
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

// ─── Lista del Form — correr a mano cuando entre un jugador nuevo ───
function actualizarListaJugadores() {
  var libro = SpreadsheetApp.openById(SHEET_ID);
  var hojaJug = libro.getSheetByName("JUGADORES");
  var datos = hojaJug.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iId = cabecera.indexOf("id_jugador");
  var iNombre = cabecera.indexOf("nombre_jugador");

  var opciones = datos.slice(1)
    .filter(function (f) { return f[iId]; })
    .map(function (f) { return f[iNombre] + " (" + f[iId] + ")"; });

  var form = FormApp.getActiveForm();
  var item = form.getItems().filter(function (it) { return it.getTitle() === PREGUNTA_JUGADOR; })[0];
  if (!item) throw new Error('No encontré una pregunta llamada "' + PREGUNTA_JUGADOR + '" en el Form.');
  item.asListItem().setChoiceValues(opciones);
}

// ─── Resumen para pegar en WhatsApp — activador diario o a mano ───
function enviarResumenConvocatoria() {
  var fecha = proximoDomingo();
  var libro = SpreadsheetApp.openById(SHEET_ID);
  var hojaAsig = libro.getSheetByName("ASIGNACION_PAGOS");
  var datos = hojaAsig.getDataRange().getValues();
  var cabecera = datos[0].map(normalizar);
  var iNombre = cabecera.indexOf("nombre_jugador");
  var iFecha = cabecera.indexOf("fecha_partido");
  var iTipo = cabecera.indexOf("tipo_asignacion");

  var convocados = [];
  var espera = [];
  for (var f = 1; f < datos.length; f++) {
    if (comoFecha(datos[f][iFecha]) !== fecha) continue;
    if (datos[f][iTipo] === "Convocado") convocados.push(datos[f][iNombre]);
    if (datos[f][iTipo] === "Lista de espera") espera.push(datos[f][iNombre]);
  }

  var texto = "Convocatoria " + fecha + "\n\n"
    + "Convocados (" + convocados.length + "):\n" + convocados.join("\n")
    + "\n\nLista de espera (" + espera.length + "):\n" + (espera.join("\n") || "—");

  MailApp.sendEmail(CORREO_ADMIN, "Convocatoria " + fecha, texto);
}
