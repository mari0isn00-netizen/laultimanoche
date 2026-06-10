# Último Examen — Test Report (2026-06-09)

## Resumen

Reescritura completa del juego **Último Examen** (Pasapalabra-style, gran final).
Reemplaza el rosco genérico anterior por un motor de estado real con doble rosco,
banco de 60 preguntas validadas, sistema de robo/pasapalabra, scoring por dificultad,
control admin granular y pantallas dedicadas en TV y móvil.

## Smoke tests automáticos (PASA)

Ejecutado via `curl` contra `node server.js` (puerto 3457):

| Test | Resultado |
| --- | --- |
| `node -c server.js` | ✅ OK |
| `npm run build` | ✅ OK (dist/ generado) |
| `POST /api/admin/examen/test/start` (sim 8 + start) | ✅ `phase=GAME_ACTIVE`, `examen.status=EXAMEN_SETUP`, `teams=['rojo','azul']` |
| `POST /api/admin/examen/team-reveal` | ✅ status → `EXAMEN_TEAM_REVEAL`, nextSafeAction = "Lanzar intro" |
| `POST /api/admin/examen/intro` | ✅ status → `EXAMEN_INTRO` |
| `POST /api/admin/examen/launch` | ✅ `q.letter='Z'`, `q.subject='historia'`, `q.points=15` |
| `POST /api/admin/examen/correct` | ✅ `scores={rojo:15,azul:0}`, turno rota a `azul` |
| `POST /api/admin/examen/wrong` | ✅ `isSteal=true`, `stealInfo={fromTeam:'azul',toTeam:'rojo'}` |
| `POST /api/admin/examen/correct` (steal éxito) | ✅ +5 robo → `scores={rojo:20,azul:0}`, `isSteal=false` |
| `POST /api/admin/examen/pass` | ✅ pasapalabra registrado en `progress.passed` |
| `POST /api/admin/examen/pick-answerer` (id válido) | ✅ `currentAnswererId` asignado |
| `POST /api/admin/examen/pick-answerer` (id equipo equivocado) | ✅ Rechazado: "Ese jugador no está en el equipo que responde" |
| `POST /api/admin/examen/test/finish` | ✅ `status=EXAMEN_END`, `winner=rojo`, `pointsApplied=true`, +50 a cada miembro del ganador |
| `POST /api/admin/examen/safe-reset` | ✅ `phase=HUB`, `activeGame=null`, `gameState={}` |

## Reglas implementadas

- **Mínimo 4 jugadores conectados** — `startExamen` lanza error si no llegan.
- **2 equipos exactos** (rojo + azul). Sin overlap.
- **Roscos independientes**: 25 preguntas por equipo, banco propio (EXAMEN_BANK.A / .B).
- **Schema de pregunta**: `{ id, team, letter, subject, difficulty, question, answer, acceptedAnswers, points }`.
- **Puntos por dificultad**: easy=10, medium=15, hard=20.
- **Robo (rebote)**: respuesta incorrecta abre robo automático al otro equipo. Robo correcto = +5. Robo fallido cierra y rota turno.
- **Pasapalabra**: pregunta marcada como pendiente, reaparecerá tras primera vuelta.
- **No-doble-respondedor**: `lastAnswerer` por equipo. `pick-answerer` rechaza al último que respondió. Mobile bloquea botón "PUEDO RESPONDER".
- **Bonus rosco completo**: +100 a cada miembro del equipo que termine las 25.
- **Bonus ganador**: +50 a cada miembro.
- **Empate posible** si scores idénticos al terminar.
- **payoutId**: evita doble aplicación de puntos al terminar (`pointsApplied`).
- **snapshotResults** llamado al finalizar → `state.round.resultReady=true` para que la fase RESULTS funcione.

## Banco de preguntas (60 totales)

30 por equipo, distribuidas en materias:
- matemáticas, biología, historia, lengua, geografía, física, química, cultura general.

Distribución por dificultad: aprox 40% easy, 40% medium, 20% hard.

Calidad revisada: todas las preguntas anteriores (que estaban rotas — Kenia en Europa, jimnasia, oboe de metal, etc) han sido descartadas.

## Endpoints añadidos

```
POST /api/admin/examen/start            (iniciar)
POST /api/admin/examen/team-reveal      (revelar equipos)
POST /api/admin/examen/intro            (lanzar intro)
POST /api/admin/examen/launch           (lanzar siguiente pregunta)
POST /api/admin/examen/pick-answerer    (asignar respondedor)
POST /api/admin/examen/correct          (validar correcto)
POST /api/admin/examen/wrong            (incorrecto / abrir robo)
POST /api/admin/examen/pass             (pasapalabra)
POST /api/admin/examen/skip             (admin descarta pregunta)
POST /api/admin/examen/next             (siguiente acción segura)
POST /api/admin/examen/swap-teams       (intercambia rosco entre equipos)
POST /api/admin/examen/award            (corrección manual de puntos)
POST /api/admin/examen/end              (terminar + aplicar puntos)
POST /api/admin/examen/safe-reset       (vuelve a HUB sin tocar puntos)
POST /api/admin/examen/test/:action     (modo test: players|start|auto-question|auto-correct|auto-wrong|auto-pass|finish|safe-reset)
```

## WebSocket

- `game_private` (servidor → mobile): payload tipo `examen` con `myTeam, isMyTurn, canVolunteer, blockedByLast, currentQuestion, teamScore, opponentScore`, etc.
- `examen_volunteer` (mobile → servidor): jugador se ofrece a responder. Servidor valida turno + no-doble, asigna `currentAnswererId`.
- `examen_volunteer_ok` / `examen_error`: confirmaciones al cliente.

## Pendientes / mejoras opcionales

- Animaciones SFX puntuales (rosco-pop ya existe, reveal final podría tener animación dedicada).
- Sonidos: hooks de audio para correcto/incorrecto/robo no enganchados a `LUNAudio` — se deja para una pasada de polish.
- Heartbeat para timers automáticos por pregunta (actualmente todo es admin-driven; user no pidió timers).
- Más preguntas (banco extensible añadiendo entradas a `EXAMEN_BANK.A`/`.B`).

## Cómo probar manualmente

1. `node server.js`
2. Abre `/admin` (pw: `lun2026`), `/tv` y al menos 4 móviles desde `/mobile`.
3. En la card "Último Examen — Gran Final":
   - `Test: 8 jugadores` (si no tienes móviles reales)
   - `Test: iniciar` → arranca el juego con equipos asignados
4. Click "Siguiente Acción Segura" repetidamente para avanzar SETUP → TEAM_REVEAL → INTRO → ACTIVE.
5. En cada pregunta:
   - Opcional: elegir respondedor en el select y "Asignar respondedor"
   - O dejar al mobile auto-volunteer pulsando "PUEDO RESPONDER"
   - Validar con `✓ Correcto`, `✗ Incorrecto`, `↪ Pasar`, `⏭ Saltar`
   - Cuando un equipo falla, el botón Incorrecto abre robo automáticamente — el siguiente Correcto/Incorrecto resuelve el robo.
6. `Terminar juego` aplica puntos y mueve a EXAMEN_RESULTS (TV muestra ceremonia ganador).
7. Desde admin, pulsar el "Siguiente acción recomendada" global lleva al ranking.
