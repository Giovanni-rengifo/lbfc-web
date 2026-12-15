# MEMORY.md — Decisiones técnicas y estructura

## Stack

- HTML + CSS + JS vanilla, **un solo archivo** `index.html` (Fase 1). Sin frameworks, sin build.
- Mobile-first; breakpoints: 600px (tablet, alineación a 2 columnas), 900px (desktop).
- GitHub Pages — todo estático.
- Google Fonts: **Cinzel** (títulos) + **Lora** (cuerpo).

## Paleta (CSS custom properties en `:root`)

```css
--color-primary:    #1B3A4B  /* Azul petróleo */
--color-secondary:  #8B1A1A  /* Rojo vino */
--color-gold:       #C9A84C  /* Dorado */
--color-black:      #0A0A0A  /* (de marca; ya no es el fondo) */
--color-parchment:  #E8D5A3  /* Pergamino */
--color-text-light: #F0E6CC  /* Texto sobre oscuro */
/* Derivados de superficie (rediseño anti-casino) */
--bg: #0E222E;  --surface: #16303F;  --surface-2: #1C3A4B;
--azul-team: #24506A;  --azul-chip: #4E8CAC;  --rojo-chip: #C45050;
--line: rgba(232,213,163,.14);  --text-dim: rgba(240,230,204,.62);
```

### Dirección visual (decidida tras feedback: "parecía casino/poker")

- **El azul petróleo es la superficie dominante**, no el negro. El fondo es petróleo oscuro tintado, como web de club de fútbol con color de camiseta.
- **El dorado es acento escaso**: nombre del club, borde inferior del header, pestaña activa, badge MVP, #1 del ranking, borde superior del modal. Nunca en glows, sombras ni bordes generalizados.
- **Cero glows/neón/text-shadow** — la heráldica es mate.
- **Sin emojis ni ornamentos** (❖⚜) en títulos; lo medieval vive en el escudo SVG y la tipografía Cinzel.
- **Escudo heráldico SVG inline**: partido per pale (rojo vino | azul #24506A para contrastar con el header), bigote de pergamino, "2009" en dorado.
- **Marcadores estilo deportivo**: "ROJO 2 — 3 AZUL" con nombres de equipo coloreados (--rojo-chip / --azul-chip), no puntos de colores.
- Cinzel solo en: h1, pestañas, títulos de vista, cabeceras de equipo, marcador. Datos y cuerpo en Lora con `tabular-nums`.

## Fuentes de datos (decisión final: una sola Sheet nativa, en vivo)

Desde 2026-07-01 ya **no** hay dos Sheets ni archivo manual. Todo vive en una única Google Sheet nativa **"LBFC Web App 2027"** (ID `1QVvVeKqW-rUhagvWi0gLftwpf-JkJ97JWPU29tb0Hag`), leída en vivo por **un solo Apps Script** (`apps-script-lbfc2027.gs`, en este repo) publicado como Web App:

- **Lista blanca `HOJAS_PUBLICAS`** (se publican completas): `ALINEACIONES`, `EVENTOS`, `PARTIDOS`, `COMUNICADOS`. Cualquier hoja nueva que Giovanni agregue queda privada por defecto hasta agregarla a mano ahí.
- **`JUGADORES`** — caso especial, función propia (`jugadoresPublicos`): solo publica `ID_Jugador`, `Nombre_Jugador`, `Posicion_Jugador`, `Ubicacion`. `Jerarquia` y `VIP` (info interna de la directiva) nunca salen, aunque la web tampoco los use.
- **`ASIGNACION_PAGOS`** — caso especial, función propia (`asignacionPagosPublica`): solo publica `ID_Jugador`, `Nombre_Jugador`, `Fecha_Partido`, `Tipo_Asignacion`. Excluye filas con `Registro_Cancelado=TRUE` (se tratan como si no existieran). `Monto`, `VIP`, `Perdonado` nunca salen de aquí.
- **`PAGOS`** — completamente fuera de alcance, ni se lee. Existe una herramienta privada aparte (fuera de este repo) para eso — ver memoria del proyecto.

La URL `/exec` del script se pega en `index.html` → `const FUENTES` (antes era un objeto con 2 URLs, ahora es un solo string). Sin `FUENTES` configurada → datos mock, sin avisos (desarrollo). Si el fetch falla → mock + aviso "Sin conexión con la Sheet".

⚠ **Gotcha de despliegue recurrente**: guardar el código del Apps Script (Ctrl+S) NO actualiza la URL ya publicada. Hace falta **Implementar → Administrar implementaciones → lápiz → Nueva versión → Implementar**. Usar "Nueva implementación" en vez de eso crea una URL distinta por error.

## Torneo anual (2026-12-14)

Evento anual aparte, con **Sheet propia** "LBFC Torneo 2026" (id `1mD0TyIpGx3pNdl6tfAhPYJCJ2d-cfkz4NR-U7droxBY`, hoja `TORNEO_JUGADORES`: ID_Jugador, Nombre_Jugador, Pertenencia Club/Invitado, Es_Arquero, Equipo, Pagado, Forma_Pago, Monto). Giovanni ingresa los datos desde una app de AppSheet aparte sobre esa Sheet; la web solo muestra.

- **Excepción a la regla de privacidad**: el torneo muestra públicamente el estado Pagó/Debe (decisión expresa de Giovanni, el dinero del torneo no se mezcla con el del club). `Monto` y `Forma_Pago` siguen sin salir. Ver `CLAUDE.md`.
- `apps-script-lbfc2027.gs`: `torneoPublico()` abre la Sheet del torneo con `openById` (solo lectura) y devuelve `TORNEO` con solo 5 campos (`CAMPOS_TORNEO`); si falla devuelve `[]` y el resto sale igual. Puede pedir **re-autorización** de permisos al guardar (primer uso de `openById`).
- `index.html`: pestaña "Torneo" oculta por defecto (como Comunicado); aparece cuando `MOCK_DATA.torneo` tiene filas. `sanearTorneo()` + `renderTorneo()`. Equipos en orden natural ("Equipo 2" antes de "Equipo 10"), arqueros primero. El swipe entre pestañas ahora ignora las ocultas.
- Cada torneo nuevo: duplicar la Sheet o vaciarla; si se duplica cambia el id → actualizar `TORNEO_SHEET_ID` y redesplegar.

## Convocatoria vía Google Form (2026-07-04)

Reemplaza el tecleo manual 1x1 que hacía Giovanni tras la encuesta de WhatsApp. Jugador responde el Form → `apps-script-convocatoria-form.gs` (en este repo) escribe/actualiza su fila en `ASIGNACION_PAGOS`.

**Aclaración importante**: este script es un proyecto de Apps Script **aparte, colgado del Form** — NO es el publicado `apps-script-lbfc2027.gs` ni vive en su mismo proyecto. La regla "solo lectura, sin excepciones" de `PRODUCT.md`/`CLAUDE.md` se refiere a **ese** script publicado y al dashboard; este es un flujo de captura distinto (mismo rol que ya cumple AppSheet), no una excepción a la regla.

- **Cupo**: 24 convocados. Se recalcula el ranking completo de "Sí" de esa fecha en cada respuesta (no solo se agrega al final) — así un "No" libera cupo y promueve a quien seguía en espera.
- **Prioridad/desempate**: Jerarquia (Presidente > Directivo > Familia > Golden Pass > Portero > Jugador), luego orden de llegada de la respuesta. **No replica el desempate por Saldo_Neto** de `Orden_Jerarquia` (AppSheet) porque depende de `PAGOS` — esa hoja sigue completamente fuera de alcance, incluso para scripts internos que nunca exponen nada al público.
- **Identificación del jugador**: el Form tiene un desplegable "¿Quién eres?" con formato `Nombre (ID_Jugador)`, generado por `actualizarListaJugadores()` (correr a mano cuando entre un jugador nuevo — JUGADORES no tiene Email/Telefono, así que no hay forma de poblarlo de otra manera).
- **Aviso**: sin presupuesto para bot de WhatsApp ni datos de contacto por jugador. `enviarResumenConvocatoria()` le manda a Giovanni (no a los jugadores) un correo con el texto listo para pegar en el grupo — pensado como activador diario, no por cada respuesta (evita spam). "Avisar alineación lista" queda fuera de este alcance (paso distinto y posterior).
- **Pendiente**: Giovanni tiene que crear el Form a mano y desplegar el script (instrucciones de montaje en la cabecera del .gs) — no confirmado en vivo todavía.

## Estructura de MOCK_DATA (espeja las Sheets reales 2027)

```js
jugadores:       [{ ID_Jugador, Nombre, Posicion }]                          // sin Estado/Fotos (ya no existen)
partidos:        [{ ID_Partido (fecha ISO), Fecha, Goles_Rojo, Goles_Azul, MVP: [ids] }]
alineaciones:    [{ ID_Partido, Rojo: [ids], Azul: [ids], Diferenciadores: [ids],
                    Posiciones: {id: {linea, especifica, ubicacion}}, Capitanes: {id:true},
                    Ausentes: [ids], SinRegistro: [ids], Parcial: [ids], Lesionados: [ids] }]
eventos:         [{ ID_Partido, Goleador (id), Asistente (id|null), Equipo, Tipo_Gol, Tipo_Pase, Minuto }]
asignacionPagos: [{ ID_Jugador, Nombre_Jugador, Fecha_Partido, Tipo_Asignacion }]  // Fecha_Partido, no Fecha_Asignacion
comunicados:     [{ Mensaje, Fecha_Publicacion, Duracion_Dias }]             // ya filtrado a Activo=TRUE
```

## Lógica de negocio — flujo del partido

```
ASIGNACION_PAGOS                        ALINEACIONES
Tipo = "Partido"         → Convocado → Jugó el partido → genera estadísticas
Tipo = "Lista de espera" → Reserva
```

- **Convocatoria** = registros con la `Fecha_Partido` más reciente (antes se llamaba `Fecha_Asignacion` — se renombró en la migración 2027, sin dejar alias). `Tipo_Asignacion` real: **"Convocado"** → convocados, **"Lista de espera"** → reserva, **"Partido"** → ya asignado a alineación (sale de la vista), "Torneo" → se ignora. Si no queda nadie en Convocado/Espera → estado "Convocatoria cerrada" con botón "Ver la alineación →" (`irAVista('alineacion')`).
  - UI: cabecera sin título redundante — chip dorado "Convocatoria" + **fecha grande** + "Se juega de 6:00 a 8:00 am" (horario fijo del club). **Buscador de jugador digitable** (autocompletado propio, convocados + espera) que resalta coincidencias y hace scroll, igual que en Alineación.
  - Convocados en **cuadrícula compacta** (`.roster-grid`: 2 columnas en celular, 3 en ≥600px); lista de espera **visualmente distinta** (`.espera-card`: borde punteado, avatares apagados, número de turno). Orden = orden de llegada en `ASIGNACION_PAGOS`.
- **Tamaños reales**: convocados = 24 (12 por equipo), lista de espera ≤ 10. Se juega fútbol 11 pero entran 24.
- **Partido "con datos" vs sin ellos**: desde 2026-07-02, un partido solo cuenta como "jugado" si tiene fila(s) reales en `ALINEACIONES` para esa fecha — **ya no basta con que la fecha sea ≤ hoy** (antes eso hacía que domingos sin datos aparecieran como 0-0 falsos en la pestaña Partidos). `esJugado(p)` sigue siendo el discriminador, pero ahora depende de `porFecha[f]` existir, no de comparar fechas. Goleadores, asistencia, perfil e historial cuentan **solo partidos con datos reales**.
- **`Se_Presento="No asistió"`** → sin estadísticas ni XP de ese partido. Si además `Motivo_Inasistencia="No registra"` → penalización de XP (`XP.sinRegistro = -5`). Cualquier otro motivo registrado → sin penalización, simplemente no genera datos.
- **`Tiempo_Cancha="Parcial"`** → mitad del XP de "presencia" (jugar/victoria/valla/mvp/diferenciador/capitán/llegada), redondeado; gol y asistencia no se ven afectados.
- **`Razon_Salida="Lesión"`** → ícono de cruz roja sobre el jugador en la cancha (mismo tratamiento visual que el rayo de Diferenciador).
- **`Ubicacion`** (Centro/Izquierda/Derecha) ordena a los jugadores dentro de su línea en la cancha — reemplazó al viejo sistema de siglas de `Tipo_Posicion` (ya no existe como columna). El texto que se ve en la tarjeta es `Posicion_Jugador` directo, sin sigla.
- **Comunicado**: pestaña opcional controlada 100% desde la hoja `COMUNICADOS` (`Mensaje`, `Fecha_Publicacion`, `Duracion_Dias`, `Activo`) — sin tocar código. Ver `MEMORY.md` de Claude / pedir a Giovanni si hace falta reconstruir.
- **Alineación** = por defecto la más reciente (la futura si está publicada; si no, la del último jugado con aviso "aún no se publica"). Cabecera sin título redundante: chip de estado ("Próximo partido" dorado / "Partido jugado") + **fecha grande** para gente distraída. Controles: **selector de fecha** (todas las alineaciones, con marcador) y **buscador de jugador digitable** (autocompletado propio `initAutocomplete()` — el datalist nativo no se estiliza; sugerencias desde `FUENTES_AC[id]`, lista `.ac-list` tematizada bajo el input, flechas/Enter/Escape/click; insensible a acentos/mayúsculas vía `normalizar()`) que resalta las coincidencias en la cancha, atenúa al resto y hace scroll a la primera (`resaltarPorNombre()`, compartido con Convocatoria). Dibujada sobre **cancha de fútbol**:
  - Media cancha vertical por equipo (ataque hacia arriba, arquero abajo). Cancha del Rojo en rojo vino, la del Azul en azul; franjas de césped con `repeating-linear-gradient`, líneas de cal en pergamino translúcido.
  - **Formación 1-4-4-3** (12 jugadores): arquero, 4 defensas, 4 mediocampistas, 3 delanteros.
  - **Regla de relleno** (`lineasEquipo()`): cada jugador va a su línea según `Posicion`; si una línea no se llena, los sobrantes rellenan **de abajo hacia arriba** (arquero → defensa → mediocampista → delantero). Con más de 12, las líneas se amplían también de abajo hacia arriba.
  - MVP = anillo dorado + tag dorado; Diferenciador = tag pergamino ("DIF"). Click en jugador → perfil.
- Marcador convención: **Rojo — Azul** (Goles_Rojo primero).
- **Terminología**: "Asistencia" = presencia en el partido (solo en perfil; la vista Asistencia se eliminó). Los pases gol se llaman **"Asistidores" / "Asist. de gol"** en toda la UI para evitar confusión entre los 2 sistemas.
- **Vista Partidos** (estilo Premier League): tarjeta por partido, todo centrado de arriba a abajo — fecha completa, marcador grande, resultado, **goleadores con minuto** en dos columnas (Rojo derecha-alineado | Azul izquierda, divididas por línea; autogol = "(AG)"), **MVP(s)** al pie con badge dorado. `Partidos.MVP` acepta **id único o lista** (`mvpsDe()` normaliza — partido 4 del mock tiene dos). `Evento.Minuto` = minuto del gol (partido de 2 horas: 1-120). Goleadores y MVPs clickeables → perfil.
- **Vista Estadísticas** (reemplazó a Goleadores): **hub de 4 cards** (Goleadores dorado, Asistidores pergamino, Mejores Defensas azul, Promedio Arqueros rojo; cada card muestra líder + valor). Al tocar una card se abre el **detalle**: flecha "← Estadísticas" para volver, **podio del top 3** (2-1-3) con **medallas Oro/Plata/Bronce**: etiqueta de medalla sobre cada uno, anillo del avatar y pedestal en su color (#C9A84C / #AEB6BD / #A8703D), alturas bien contrastadas (76/40/22px) y "1°/2°/3°" en el pedestal y filas con **barras proporcionales** para los puestos 4-10. En métricas inversas (menor = mejor) la barra del mejor llena más (`barraPct`: min/valor). Métrica defensiva (`statsDefensivas()`): **goles en contra del equipo en que jugó, promediados por partido** (menor = mejor) + vallas invictas como desempate; defensas necesitan mínimo 3 partidos para rankear, arqueros con 1 basta. Estado en `categoriaActiva` (null = hub).
- Equipos Rojo/Azul rotan cada partido; "equipo frecuente" del perfil se calcula contando apariciones.

## Sistema de estadísticas — Salón de Leyendas (vigente)

**El viejo sistema de "4 Pilares" (OF/VJ/PD/FP con puntaje 0-10 normalizado) está OBSOLETO** — se descartó en junio 2026 por decisión del club (generaba rankings injustos, favorecía muestras pequeñas). Reemplazado por un sistema 100% automático de **XP acumulado sin techo, sin normalizar, que nunca resta por perder** — documentado completo en `STATS.md` (fórmulas, pesos, constantes exactas — no duplicar aquí, mantenerlo actualizado ahí). Resumen: Nivel de Leyenda (XP por partido), 11 Distinciones (medallas doradas, 1 titular por métrica), 6 Emblemas (logros permanentes, no excluyentes), Puntos Temporada (3/1/0), Fair Play (Llegada).

**Único pilar que sí sigue vigente**: el concepto de "Gesto Técnico" (Técnica Goleadora / Técnica de Pase Gol, pesos por tipo de gol/pase) — ver `STATS.md` sección 3.

## Mapeo de datos reales (`transformarDatosReales()`)

- Se activa si `json.ALINEACIONES` trae filas con `Fecha_Partido` (`esFormatoReal`). Las claves del JSON son los nombres EXACTOS de las hojas en mayúsculas (`JUGADORES`, `ALINEACIONES`, `EVENTOS`, `PARTIDOS`) — cuidado, son case-sensitive y no coinciden con los nombres viejos de 2026 (`Jugadores`, `Alineaciones`, `Evento`, `Partidos`).
- **IDs internos = strings siempre** (`"JUG001"`); el mock se normaliza al arrancar (`normalizarIdsMock()`); `byId` se reconstruye con `indexarJugadores()` al cargar datos.
- **`ID_Partido` interno = fecha ISO** (`PARTIDOS` real solo tiene la fecha, sin ID ni marcador): el marcador se **deriva contando `EVENTOS`** por `Gol_Equipo`. Un partido solo se considera "jugado" si tiene fila(s) reales en `ALINEACIONES` para esa fecha (ver "Lógica de negocio" arriba) — no por comparar con la fecha de hoy.
- `MVP`, `Capitan` y `Diferenciador` son **booleanos nativos** en la Sheet real (no texto "SI"/"NO" como en 2026) — el código los compara con `=== true`, no con `.toUpperCase() === "SI"`.
- `Se_Presento` (Asistió/No asistió) + `Pendiente` (booleano) reemplazan al viejo campo combinado `Asistencia`. Un jugador "ausente" para efectos de XP/stats es: `Se_Presento="No asistió"` **o** `Pendiente=true` (si su asistencia aún no se ha registrado, no se le da crédito por presencia).
- Posición real "Portero" → canon interno "Arquero" (`POS_CANON`). Tipos de gol/pase reales se comparan normalizados (`esAutogol()`, `PESOS_TIPO_GOL`, `PESOS_TIPO_PASE` — ver `STATS.md`).
- Filas con `ID_Jugador` que no exista en `JUGADORES` se descartan (protección contra filas corruptas).
- Fechas: `aFechaISO()` cubre Date, serial Excel y texto "M/D/YYYY" — defensivo aunque la Sheet en vivo ya entrega "yyyy-MM-dd" formateado por el Apps Script.

## AppSheet "LBFC 2027" — estructura y fórmulas que funcionan

App de captura de datos (Giovanni la opera; la Web solo lee lo que ella escribe en la Sheet). **Guardar aquí cualquier fórmula nueva que se confirme funcionando** — no depender solo de la memoria de Claude entre sesiones.

### Columnas virtuales en JUGADORES (App Formula, saldo corriente — nunca se congelan)

```
Total_Pagado    = SUM(SELECT(PAGOS[Monto], [ID_Jugador] = [_THISROW].[ID_Jugador]))
Total_Cobrado   = SUM(SELECT(ASIGNACION_PAGOS[Monto], AND(
                    [ID_Jugador] = [_THISROW].[ID_Jugador],
                    NOT([Perdonado]), NOT([Registro_Cancelado])
                  )))
Saldo_Neto      = [Total_Pagado] - [Total_Cobrado]     // este es el "Saldo Neto" — verde si >0, rojo si <0
Saldo_Favor     = IF([Saldo_Neto] > 0, [Saldo_Neto], 0)
Deuda_Total     = IF([Saldo_Neto] < 0, ABS([Saldo_Neto]), 0)
Fechas_Cargo    = SELECT(ASIGNACION_PAGOS[Fecha_Partido], AND(
                    [ID_Jugador] = [_THISROW].[ID_Jugador],
                    NOT([Perdonado]), NOT([Registro_Cancelado]), [Monto] > 0
                  ))
Partidos_Perdonados = SELECT(ASIGNACION_PAGOS[Fecha_Partido], AND(
                        [ID_Jugador] = [_THISROW].[ID_Jugador],
                        [Perdonado], NOT([Registro_Cancelado])
                      ))
```

**Semántica confirmada:** `Perdonado` = deuda de un partido específico que se perdona (dejar de sumar a la deuda, sin quitar el partido del historial). `Registro_Cancelado` = "como si la fila no existiera" — nunca debe influir en ningún cálculo, en ninguna CV que sume sobre `ASIGNACION_PAGOS`.

### Orden_Jerarquia (columna en ASIGNACION_PAGOS_Schema) — resuelve la prioridad de convocatoria

```
SWITCH([ID_Jugador].[Jerarquia],
  "Presidente", 1, "Directivo", 2, "Familia", 3, "Golden Pass", 4,
  "Portero", IF([ID_Jugador].[Saldo_Neto] > 0, 5, IF([ID_Jugador].[Saldo_Neto] = 0, 6, 7)),
  IF([ID_Jugador].[Saldo_Neto] > 0, 8, IF([ID_Jugador].[Saldo_Neto] = 0, 9, 10))
)
```
Menor número = mayor prioridad. Reemplaza el orden viejo por `Fecha_Pago` ASC. Requiere que `Saldo_Neto` ya exista y que la app esté **guardada** (dio `null`/error hasta hacerlo).

### Monto de ASIGNACION_PAGOS — dónde vive el cálculo (crítico: congelado, no App Formula)

El cobro se congela por `Fecha_Partido` — un cambio posterior en `VIP` o en `PARAMETROS.Valor` **no puede** alterar cobros ya generados. Por eso vive en el **Set-columns de las acciones "Partido"/"Torneo"** (se evalúa una sola vez, al generar el cobro), nunca en Initial Value (no reacciona a nada después de crear la fila) ni en App Formula (recalcularía en cada lectura, rompiendo el congelamiento):
```
IF([ID_Jugador].[VIP], 0, LOOKUP("Partido", "PARAMETROS", "Enlace", "Valor"))
```
(en la acción "Torneo", cambiar el literal `"Partido"` por `"Torneo"` dentro del `LOOKUP`).

### Gotchas de AppSheet confirmados esta sesión

- `SpreadsheetApp.getActiveSpreadsheet()` puede dar `null` en un Apps Script Web App (usar `SpreadsheetApp.openById(ID)` es más robusto).
- Guardar código (Ctrl+S) no actualiza una Web App ya desplegada — hace falta "Administrar implementaciones → Nueva versión".
- "Nueva implementación" crea una URL nueva; no es lo mismo que actualizar la existente.
- Un campo Yes/No con Initial Value + "Reset on edit" puede revertirse solo al guardar la fila — si un cambio manual "no pega", revisar esa casilla antes de sospechar de otra cosa.
- `IFERROR`, `INT`, `VALUE`, `ISEMPTY`, `VLOOKUP`/`HLOOKUP` no existen en AppSheet — usar `IF(ISBLANK(...))`, `NUMBER()`/`DECIMAL()`, `NUMBER()`, `COUNT(list)=0`, `LOOKUP()` respectivamente.

## Decisiones clave

1. **Todo se deriva, nada agregado se hardcodea**: goleadores, asistencia y perfil se calculan desde `eventos` + `alineaciones` con `statsJugador(id)`. Sigue siendo así con datos reales en vivo.
2. **Autogoles** (`Tipo_Gol: "Autogol"`) se excluyen del conteo de goles del jugador.
3. Sin fotos (nunca se migró ese campo) → avatar circular con iniciales (azul petróleo por defecto, rojo vino en equipo Rojo).
4. Perfil de jugador = **modal** (bottom-sheet en móvil, centrado en desktop), no página aparte.
5. Navegación por pestañas sticky con scroll horizontal en móvil.
6. **No hay botón manual de "Actualizar"** — es solo un comentario HTML huérfano en el código (`<!-- Actualizar datos... -->`, sin elemento real después). La carga es automática al abrir la página (`cargarDatos()` al final del script); para forzar un refresco hay que recargar la pestaña.
7. Empty states en todas las listas (sin convocatoria, sin goles, etc.) — no se rompe con datos vacíos.

## Componentes UI

- `header` — franja de club horizontal: escudo SVG + nombre + "Fundado en 2009 · Domingos 6:00 am", borde inferior dorado.
- `.tab` / `.view` — pestañas con subrayado dorado (estilo web de liga), sticky.
- `.player-row` — fila de jugador clickeable (avatar + nombre + posición + stat opcional).
- `.score-banner` / `.score-line` — marcador del último partido con etiquetas ROJO/AZUL.
- `.team-card` / `.team-head` — tarjeta Rojo/Azul de la alineación, cabecera de color sólido plano.
- `.pitch` / `.pitch-rows` / `.p-line` / `.pitch-player` — cancha de la alineación: líneas de cal (`.pl-outer`, `.pl-circle`, `.pl-box`, `.pl-box-in`) y chips de jugador (avatar + nombre corto + tag MVP/DIF).
- `.match-card` — fila de resultados tipo tabla de liga (grid: fecha | marcador | resultado+MVP).
- `.badge` / `.badge.mvp` — Diferenciador (neutro) y MVP (dorado sólido).
- `.modal` — perfil bottom-sheet en móvil / centrado en desktop, `stat-grid` de 6 cajas.
- `.dif-rayo-svg` / `.lesion-cruz-svg` / `.cap-corona-svg` — íconos superpuestos en la cancha (rayo=Diferenciador, cruz roja=Lesión, corona=Capitán); posicionamiento CSS ajustado para no superponerse si un jugador tiene varios a la vez.
- `.comunicado-banner` — banner de la pestaña Comunicado: borde dorado grueso, ícono de megáfono, oculto por completo si no hay ningún comunicado vigente.

## Datos mock — nota

Nombres confirmados reales: Alex Diaz, Carlos Rengifo, Jhonattan Tibocha, Jose Oviedo, Giovanni Rengifo. El resto (IDs 6-28) son placeholders a reemplazar. Plantilla mock: 28 jugadores (3 arqueros, 9 defensas, 9 mediocampistas, 7 delanteros); cada partido juegan 24 (12 por equipo) y descansan 4. Partidos quincenales de enero a junio 2026; los goles en `eventos` suman exactamente el marcador de cada partido y los goleadores pertenecen al equipo correcto de su alineación.
