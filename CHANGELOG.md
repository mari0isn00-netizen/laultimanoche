# v1.0 — EL PINTAMONAS completo

Reescritura total del Pintamonas: de demo (un dibujante, adivinar exacto) a concurso en directo listo para la graduación.

## Nuevo
- **FSM de 6 estados** dirigida por el servidor: `PINTAMONAS_LOBBY · GENERATING · PREPARATION · DRAWING · ROUND_END · GAME_END`, con transiciones automáticas por tiempo (bucle a 250 ms).
- **Banco de 300 palabras** dibujables en 10 categorías (Comida, Animales, Objetos, Videojuegos, Películas, Tecnología, Instituto, Verano, Internet, Cultura general).
- **Selección de dibujante por rotación**: todos dibujan una vez antes de repetir; nunca dos seguidos. Una partida = un ciclo completo.
- **Preparación de 10 s**: la palabra + categoría solo en el móvil del dibujante; la TV muestra "PREPARANDO RONDA".
- **Lienzo en el móvil** (dibujante): lápiz, borrador, limpiar, 8 colores y grosor. Coords normalizadas 0..1 con mismo aspecto que la TV (sin distorsión).
- **Chat libre en directo** con detección automática de aciertos (ignora mayúsculas, tildes y espacios); la palabra acertada nunca se filtra en el chat. Quien acierta deja de enviar; el dibujante no puede chivarla.
- **Pistas dinámicas** automáticas: 60 s → categoría · 30 s → primera letra · 15 s → nº de letras.
- **Puntuación**: 1º 100 · 2º 75 · 3º 50 · resto 25; dibujante +25 por cada acierto.
- **Eventos de TV**: "ÚLTIMOS 30s", cuenta atrás final, animación a 5 s, con sonidos.
- **Replay (timelapse)** al acabar la ronda (~5 s) seguido de "LA PALABRA ERA…", reparto de puntos y clasificación.
- **TV como escenario**: dibujante + cronómetro con anillo, marcador de aciertos, pistas, chat en directo, celebraciones (confeti/banner) y `GAME_END` con ganador.
- **Sonidos elegantes** sintetizados (acordes do-mi-sol, no arcade) para inicio, cambio de dibujante, acierto, pista, últimos segundos, replay y victoria.
- Acciones de admin `pinta_skip` (saltar fase/ronda) y `pinta_end`.
- **Reskin "collage físico"** de toda la escena de TV (antes parecía un dashboard genérico): mesa cálida con luces, el lienzo como hoja de cuaderno pegada con cinta washi de colores, cronómetro y pistas en tarjetas de papel con textura, marcador de aciertos en post-it verde, chat como libreta con renglón y letra manuscrita, revelación en cartel de papel, clasificación en fichas rotadas, y recortes físicos reales (pinturas, paleta de acuarela, pluma, tintero, tijeras, despertador) repartidos por la mesa. Usa las primitivas de `shared/collage.css`.

# v0.8 — Intros épicas

## Nuevo
- **CSS cinematográfico para las 7 intros temáticas**: cada juego entra con su propia identidad visual
  - CASO CERRADO: expediente con líneas, sellos animados rojos ("EXPEDIENTE", "CASO #xxx"), tarjetas de evidencia
  - EL IMPOSTOR: 7 siluetas que aparecen escalonadas, 5 cartas haciendo flip continuo
  - ÚLTIMO EXAMEN: rosco real con 23 letras girando, fondo verde-lima
  - CONTRABANDO: scanner que recorre la pantalla, sellos "CLASIFICADO" / "URGENTE"
  - PLANO SECUENCIA: tira de película arriba y abajo deslizándose, claqueta, countdown 3-2-1
  - EL MENTIROSO: mesa de fieltro verde, 5 cartas cayendo escalonadas
  - EL PINTAMONAS: blobs de color pulsantes en fondo crema
- **Animación `gi-title-slam`**: el título del juego entra con escala 0.4 → 1.08 → 1 + blur 20px → 0 + drop-shadow grande
- **Animación `gi-kick-in`**: el kicker abre con letter-spacing 1em → 0.55em
- **Sellos animados** (`.stamp-anim`): caen rotando con escala 3 → 1 + bounce
- **Sparkles de fondo** por defecto en cualquier intro sin tema

## Pendiente
- SFX/whoosh sincronizados con el slam del título
- Variante "TEAM_REVEAL" con vs animado entre los 2 equipos
- QA en mobile real
# v0.9-flow-safe - Admin hermetico y TV estable

## Nuevo
- State machine central `FLOW` con fases oficiales y transiciones permitidas.
- Endpoint guiado `/api/admin/flow/action` para acciones de evento en vivo.
- `transitionLock` y `commandId` para evitar dobles clicks y comandos duplicados.
- `SAFE RESET` sin borrar jugadores, puntos, ranking ni juegos jugados.
- `HARD RESET` con confirmacion textual `BORRAR TODO`.
- Log de admin persistente en el estado global.
- Panel admin guiado con estado actual, accion recomendada, manuales y modo test.
- Modo test: simular 20 jugadores, votos, puntos, final de ronda y limpiar simulacion.
- TV adaptada a `GAME_ACTIVE`.
- Results, Ranking, Awards y Showcase tienen pantallas funcionales minimas.
- Fuente del logo restaurada a `Rocket Pop` y variables CSS corregidas.
- Render TV protegido contra repintados cuando no cambia el estado visible.

## Cambios
- `GAME` y `LOADING` quedan como alias legacy; el flujo oficial usa `GAME_ACTIVE` y `GAME_INTRO`.
- Cerrar votacion abre `LOBBY`; el juego se marca como jugado al empezar realmente.
- Reset antiguo pasa a safe reset en backend.

## Validado
- Smoke test completo con 20 jugadores simulados: `VOTING -> LOBBY -> TEAM_REVEAL -> GAME_INTRO -> GAME_ACTIVE -> RESULTS -> RANKING`.
- Comprobado que repetir acciones no rompe el estado.
- TV carga `STANDBY - LIVE` con 0 imagenes rotas.
- Admin carga panel guiado y hard reset.

# v0.10-impostor-real - El Impostor hermetico

## Nuevo
- Motor real de `EL IMPOSTOR` con estados internos estrictos:
  `IMPOSTOR_LOBBY -> IMPOSTOR_GENERATING -> IMPOSTOR_ROLE_REVEAL -> IMPOSTOR_TURN_BRIEF -> IMPOSTOR_TURN_ACTIVE -> IMPOSTOR_TURN_RESULT -> IMPOSTOR_DISCUSSION -> IMPOSTOR_VOTING -> IMPOSTOR_VOTE_RESULTS -> IMPOSTOR_ELIMINATION -> IMPOSTOR_CHECK_WIN -> IMPOSTOR_ROUND_END -> IMPOSTOR_GAME_END`.
- Banco de 80+ pares palabra/pista y boton admin `Generar Otro Par` antes de repartir roles.
- Seleccion automatica de impostores: 6-9 jugadores = 1, 10-15 = 2, 16-25 = 3.
- Estado publico sin spoilers: TV/moviles no reciben palabra ni impostores hasta fin de partida.
- Estado privado por movil: normales ven `PALABRA`, impostores ven `PISTA`, sin decir explicitamente su rol.
- Turnos automaticos de 10s, debate de 60s, votacion de 30s y desempate de 20s.
- Votacion validada: vivos solamente, sin autovoto, sin eliminados y sin doble voto.
- Desempate entre empatados; si vuelve a empatar, nadie queda expulsado.
- Check de victoria: normales ganan si no quedan impostores; impostores ganan si igualan o superan a normales vivos.
- Pagos idempotentes por `payoutId` con bonus de votos correctos, ultimo normal e impostor menos votado.
- Controles de recuperacion admin: pausa, reanudar, repetir fase, cancelar y siguiente accion segura.
- Modo test especifico de Impostor: 12 jugadores, iniciar, turno, votos, empate y victorias forzadas.

## Validado
- `node --check server.js`.
- Sintaxis JS embebida de `admin.html`, `mobile.html` y `tv.html`.
- HTTP 200 en `tv.html`, `mobile.html` y `admin.html`.
- Test backend: crear 12 jugadores, iniciar, avanzar a turno, forzar empate y victoria normal.
- Comprobado que el estado publico no filtra palabra ni impostores durante `IMPOSTOR_ROLE_REVEAL`, mientras admin si ve palabra/pista/impostores.

## Fix urgente movil
- El movil ahora reconoce `GAME_ACTIVE` ademas del alias legacy `GAME`.
- Si un movil tiene un jugador viejo guardado y el servidor no lo reconoce, se limpia la sesion local y vuelve a la pantalla de entrar.
- Validado por WebSocket: jugador valido recibe `player_state` con `PALABRA/PISTA`; jugador invalido recibe recuperacion `identify_failed`.

# v0.11-impostor-show - Impostor con presencia de juego

## Cambios
- Reglas nuevas de impostores: 3-5 jugadores = 1, 6-10 = 2, 11-20 = 3, 21+ = 4.
- Minimo para iniciar bajado a 3 jugadores.
- Movil de Impostor redisenado con atmosfera propia, contador circular, ronda, vivos, turno, votos y listos.
- TV de Impostor redisenada como escena principal: `LE TOCA A`, nombre del jugador, contador grande, vivos, votos y turno.
- Eliminado el texto visible tipo `Esperando al admin` de Impostor.
- Eliminados botones visibles de test/demo del panel admin de Impostor.
- Audio WebAudio sutil para inicio/fases/turnos/votacion/resultados/expulsion/victoria y ticks finales.

## Validado
- Impostor inicia con 3 jugadores.
- Con 3 jugadores asigna 1 impostor.
- Estado publico no filtra impostores.
- Estado privado movil recibe `PALABRA/PISTA`, `status`, `isTurn` y `phaseEndsAt`.
- Sintaxis limpia en servidor, admin, movil y TV.

# v0.12-session-manager - Sesion global persistente

## Nuevo
- Arquitectura oficial de noche: `STANDBY -> JOIN_SESSION -> HUB -> VOTING -> GAME_INTRO/GAME_ACTIVE -> RESULTS -> HUB`.
- `SessionManager` central para altas, reconexiones, desconexiones y jugadores conectados.
- Los jugadores se unen una vez durante la noche y persisten entre juegos.
- La votacion usa los jugadores de la sesion global, no un lobby de juego.
- `LOBBY` queda como alias legacy de `HUB` para no romper botones/rutas antiguas.
- TV entiende `JOIN_SESSION` y `HUB` como sala global con QR y lista de jugadores.
- Movil entiende `JOIN_SESSION` y `HUB`; si ya tiene jugador, entra a la sala global.
- Admin tiene acciones manuales `Abrir sesion` y `Hub`.

## Validado
- En `STANDBY` no se puede entrar todavia.
- En `JOIN_SESSION` los jugadores pueden entrar.
- `HUB -> VOTING -> HUB` conserva jugadores y selecciona juego ganador.
- Desde `HUB` con ganador cerrado la accion recomendada es lanzar intro.
- `GAME_ACTIVE -> RESULTS -> HUB` conserva los jugadores y recomienda nueva votacion.

# v0.13-impostor-readable - Ritmo y victoria epica

## Cambios
- El Impostor deja de avanzar con microfases ilegibles:
  - turno activo: 15s
  - debate: 90s
  - votacion: 45s
  - desempate: 30s
  - resultados de votos: 8s
  - eliminacion: 9s
  - nueva ronda: 7s
- El debate no se cierra por mayoria de `listo` durante los primeros 12s.
- TV: nueva escena final epica para `IMPOSTOR_GAME_END` con beams, lluvia visual, ganador gigante, palabra, pista e impostores revelados.
- Movil: tarjeta final de veredicto con ganador, palabra, pista e impostores.
- Corregido test interno de victoria para no crear estado imposible sin roles repartidos.
- Contadores de TV y movil sincronizados con los nuevos tiempos.

## Validado
- Inicio real con 3 jugadores asigna 1 impostor.
- Victoria publica `winner`, `word`, `hint` e `impostors` para la animacion final.
- Sintaxis limpia en `server.js`, `admin.html`, `mobile.html` y `tv.html`.

# v0.17-contrabando-technical-lockdown - Flujo tecnico hermetico

## Cambios
- Contrabando ahora usa maquina de estados formal:
  `CONTRABANDO_SETUP`, `CONTRABANDO_TEAM_REVEAL`, `CONTRABANDO_BRIEFING`, `CONTRABANDO_ACTIVE`, `CONTRABANDO_EVENT`, `CONTRABANDO_VALIDATION`, `CONTRABANDO_FINAL_RUSH`, `CONTRABANDO_RESULTS`, `CONTRABANDO_WINNER`, `CONTRABANDO_END`.
- `Siguiente accion segura` en admin avanza solo por transiciones validas.
- Equipos reales de dos bandas, sin equipos vacios y con rollback si una edicion manual dejaria el estado invalido.
- Edicion manual de equipo desde admin antes de empezar la partida.
- Misiones persistentes con `id`, `title`, `description`, `type`, `difficulty`, `basePoints`, `duration`, `modifiers`, `completedBy`, `startedAt`, `endsAt`.
- Eventos con `effect`, `duration`, `startedAt`, `endsAt` y `active`; ya no se disparan aleatoriamente, solo por control admin.
- Validaciones protegidas:
  - no valida sin mision activa
  - no acepta mision cancelada/saltada
  - no permite doble click rapido
  - no acepta la misma mision dos veces para el mismo equipo
- Admin puede aceptar, rechazar, dar puntos extra, cancelar mision y saltar mision.
- Winner flow real: resultados -> ganador -> cierre -> hub.
- `contrabandoGame` queda persistido como snapshot tecnico junto a `gameState`.
- Logs tecnicos de partida iniciada, equipos, misiones, entregas, eventos, liderato, final rush y ganador.

## Validado
- `node --check server.js`.
- `npm run build`.
- Smoke test API completo: setup, team reveal, briefing, active, validacion, bloqueo doble click, puntos extra, skip, results, winner, end y vuelta a HUB.
- Test de edicion manual: intento de dejar equipo vacio bloqueado con rollback correcto.

# v0.14-impostor-score-endflow - Cierre, puntos y SFX

## Cambios
- `IMPOSTOR_GAME_END` dura 16s para que la animacion de victoria sea legible antes de pasar a resultados.
- Al terminar El Impostor el flujo avanza automaticamente a `RESULTS`, no vuelve a `STANDBY`.
- Sistema de puntuacion real de Impostor con eventos explicitos:
  - +40 victoria del pueblo
  - +60 victoria impostora
  - +30 impostor que aguanta varias rondas
  - +20 normal eliminado que habia votado bien
  - +10 voto correcto
  - +10 superviviente final
  - +10 impostor que pasa desapercibido
- Los puntos son idempotentes por partida: no se pueden aplicar dos veces por accidente.
- El estado publico expone `lastRoundDeltas`, `pointsSnapshot` y `scoreEvents` para TV/moviles.
- TV y movil tienen SFX adicionales al cambiar de fase global, entrar en resultados/ranking y cerrar votos/listos.
- Corregido el texto legacy que decia que Impostor necesitaba 6 jugadores.

## Validado
- `node --check server.js`.
- Sintaxis JS embebida de `admin.html`, `mobile.html` y `tv.html`.
- Smoke test real: 3 jugadores, inicio de Impostor, victoria forzada, puntos aplicados, deltas publicos visibles y transicion `GAME_ACTIVE -> RESULTS`.
- Estado final limpio dejado en `JOIN_SESSION` con 0 jugadores falsos y servidor activo en puerto 3000.

# v0.15-impostor-word-bank - Banco rey de palabras

## Cambios
- Sustituido el banco anterior de El Impostor por 110 pares estructurados.
- El banco ahora usa objetos `{ word, hint, difficulty, category }`.
- Incluye el set base pedido: Tinder/Fuego, Piscina/Verano, Examen/Nervios, Instagram/Filtro, Netflix/Sofa, Graduacion/Final, Mentira/Secreto, Barbacoa/Humo, Discoteca/Pulsera y WhatsApp/Ultima hora.
- Las pistas son cortas y vagas, pensadas para juego social: apps, instituto, noche, comida, verano, ciudad, musica, videojuegos y conceptos abstractos.
- El generador guarda `wordCategory` y `wordDifficulty` en `gameState`.
- Compatibilidad mantenida con pares antiguos `[word, hint]` por si se amplian rapido en el futuro.
- El estado publico no filtra palabra/pista/categoria/dificultad hasta el final de la partida.

## Validado
- `node --check server.js`.
- Banco verificado: 110 pares, 0 incompletos, 0 duplicados.
- Sintaxis JS embebida de `admin.html`, `mobile.html` y `tv.html`.
- Smoke test real: 3 jugadores, inicio de Impostor, admin recibe palabra/pista/categoria/dificultad y TV publica no recibe spoilers.

# v0.16-votes-and-contextual-teams - Mas votados y equipos contextuales

## Cambios
- Los jugadores ya no reciben equipo al unirse a la sesion global.
- `team` nace como `null` y se asigna solo si el juego lo requiere.
- Juegos que generan equipos al arrancar: `CONTRABANDO`, `PLANO SECUENCIA`, `ULTIMO EXAMEN`.
- Juegos individuales/de roles limpian equipos para no mostrar informacion irrelevante: `EL IMPOSTOR`, `PINTAMONAS`, `EL MENTIROSO`, `CASO CERRADO`.
- El movil sincroniza la insignia de equipo desde el estado vivo, incluso si el equipo se genera despues de entrar.
- Resultados de votacion de Impostor ordenados por votos, con `isTop` y `voteLeaders`.
- TV de Impostor muestra un bloque grande con el nombre de los mas votados.
- TV de `EL PUEBLO DECIDE` muestra `MAS VOTADO: ...` al cerrar la votacion.

## Validado
- Al entrar 4 jugadores en `JOIN_SESSION`, todos quedan sin equipo.
- Al iniciar `EL IMPOSTOR`, siguen sin equipo.
- Al iniciar `CONTRABANDO`, se generan equipos `rojo/azul/amarillo/verde` con `teamGameId=contrabando`.
- Smoke de votos de Impostor: `lastVoteTally` ordenado y `voteLeaders` expuesto a TV.
- `node --check server.js`.
- Sintaxis JS embebida de `admin.html`, `mobile.html` y `tv.html`.
