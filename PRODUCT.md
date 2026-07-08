# PRODUCT.md — Dashboard Deportivo Los Bigotes F.C.

## Qué es

Página web estática, pública y responsiva que muestra la vida deportiva de **Los Bigotes F.C. (LBFC)**, club amateur fundado en 2009 que juega los domingos de 6:00 a 8:00 am. Hosteada en GitHub Pages, se comparte por link de WhatsApp.

Los equipos internos **Rojo** y **Azul** rotan cada partido — no son equipos fijos. La identidad del club es medieval y épica: caballeros con bigote, honor y camaradería.

## Para quién

- **Jugadores del club** (~18-20 personas): consultan si están convocados, la alineación, sus estadísticas.
- **Administrador** (Giovanni): comparte el link; los datos los mantiene en las Google Sheets, la web solo los refleja.

## Qué hace

0. **Comunicado** (opcional) — banner llamativo con el aviso vigente del club (controlado por Giovanni desde la hoja `COMUNICADOS`, sin tocar código). Si hay uno vigente, es la primera pestaña que se ve al abrir la app; si no hay ninguno, la pestaña queda oculta.
1. **Convocatoria** — convocados (Tipo="Convocado") y lista de espera (Tipo="Lista de espera") para la fecha más reciente de `ASIGNACION_PAGOS`. Visible el sábado, antes del partido. Cuando todos pasan a Tipo="Partido" (ya asignados a alineación), la vista muestra "convocatoria cerrada" con enlace a la Alineación.
2. **Alineación** — Equipo Rojo vs Equipo Azul del último partido **con datos reales registrados** (no cualquier fecha pasada), con MVP, Capitán, Diferenciador, e ícono de cruz si algún jugador salió por lesión. Visible post-partido.
3. **Jugadores** — tarjetas de todos los jugadores con nivel, XP y distinciones/emblemas ganados.
4. **Estadísticas — Salón de Leyendas**: rankings (Técnica Goleadora, Técnica de Pase Gol, Goleadores, Asistidores, Nivel de Leyenda, Puntos Temporada), 11 Distinciones (medallas doradas, una por métrica), 6 Emblemas (logros permanentes, chips azules), Fair Play. Sistema 100% automático por XP acumulado — ver `STATS.md` para las fórmulas completas.
5. **Partidos** — tarjeta por partido estilo Premier League: fecha, marcador, goleadores con minuto por equipo y MVP(s) — puede haber más de uno. Solo aparecen partidos con Alineación registrada, nunca fechas futuras sin datos.
6. **Información** — secciones informativas del club (reglas, formato, contacto) desde `info.json`.
7. **Perfil de jugador** — modal al hacer click: goles, asistencias, partidos, MVPs, Diferenciador, nivel/XP, distinciones, emblemas, % de puntualidad, equipo frecuente.

- Carga datos automáticamente al abrir — **en vivo**, sin botón manual de "Actualizar".
- Lee **una sola Google Sheet nativa** ("LBFC Web App 2027") vía **un Apps Script** publicado como Web App (JSON). Ver `MEMORY.md` para la arquitectura completa.

## Qué NO hace

- **La web (`index.html`) y su Apps Script publicado (`apps-script-lbfc2027.gs`) NUNCA escriben en ninguna Sheet** — solo lectura, sin excepciones. (Existe un script aparte, `apps-script-convocatoria-form.gs`, colgado de un Google Form, que sí escribe a propósito — reemplaza el tecleo manual de convocatoria. No es parte de la web ni del script publicado; ver `MEMORY.md`.)
- **NUNCA muestra datos financieros**: de `ASIGNACION_PAGOS` solo se usan `ID_Jugador`, `Nombre_Jugador`, `Fecha_Partido`, `Tipo_Asignacion`. `Monto`, `VIP`, `Perdonado`, `Registro_Cancelado` nunca se traen ni se renderizan. La hoja `PAGOS` (montos, forma de pago) está completamente fuera de alcance.
- No tiene login ni cuentas — acceso público por link.
- No usa frameworks ni backend — HTML/CSS/JS vanilla, archivo estático.
- No gestiona pagos, cobros ni deudas (eso vive en una herramienta privada aparte, fuera de este repo — ver memoria del proyecto).

## Estado actual

**En producción, en vivo.** `index.html` lee datos reales de la Sheet 2027 vía Apps Script — ya no hay `MOCK_DATA` de por medio salvo como fallback de desarrollo (si `FUENTES` está vacío, se muestra la maqueta sin avisos). Las fases "1 maqueta / 2 datos reales" ya se cerraron; el ciclo actual es agregar features (Comunicados, ajustes de reglas de XP) directo sobre datos en vivo.
