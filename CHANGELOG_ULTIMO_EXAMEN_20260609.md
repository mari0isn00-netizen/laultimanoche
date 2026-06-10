# Changelog — Último Examen completo (2026-06-09)

## Resumen

Reescritura completa del juego final **Último Examen**. Sustituye el placeholder
de rosco genérico (con preguntas incorrectas y sin estado real) por un motor
completo de juicio-final estilo Pasapalabra con doble rosco, robo, pasapalabra,
control admin granular, pantallas dedicadas en TV y móvil, y scoring por dificultad.

## Archivos modificados

- `server.js`
  - Nuevo banco `EXAMEN_BANK = { A: [...], B: [...] }` con 60 preguntas reales (30 por equipo).
  - Schema unificado: `{ id, team, letter, subject, difficulty, question, answer, acceptedAnswers, points }`.
  - Helper `examenQ()` y `examenPoints()` para construir preguntas.
  - Reescritura completa de `startExamen()` con state machine (`EXAMEN_STATUSES`).
  - Nuevas funciones: `examenAssignTeams`, `examenFindNextQuestion`, `examenPublicQuestion`, `examenRoscoLetters`, `examenLaunchNextQuestion`, `examenMarkCorrect`, `examenMarkWrong`, `examenPass`, `examenSkip`, `examenPickAnswerer`, `examenFinish`, `examenNextSafeAction`, `examenPublicState`, `examenPrivateFor`, `examenBroadcastPrivate`, `examenAdminState`, `examenSetStatus`, `examenLog`.
  - Reemplazo total de `/api/admin/examen/letter` y `/api/admin/examen/answer` por 13 endpoints granulares (start, team-reveal, intro, launch, pick-answerer, correct, wrong, pass, skip, next, swap-teams, award, end, safe-reset, test/:action).
  - `getAdminState` expone `examenAdmin`.
  - `safeGameState` rama examen ahora devuelve estado público rico (roscos, scores, progress, currentQuestion).
  - Nuevo case `examen_volunteer` en el handler WebSocket.

- `tv.html`
  - `renderExamenTV` reescrito desde cero. Soporta los 6 status (SETUP, TEAM_REVEAL, INTRO, ACTIVE, RESULTS, END).
  - Pantalla de presentación dos-equipos para SETUP/REVEAL/INTRO con tipografía Anton/Display.
  - Pantalla ACTIVE: dos roscos a izquierda y derecha (estados answered/wrong/passed/active), letra activa central enorme, pregunta gigante con chips de materia/dificultad/puntos, banner "¡REBOTE!" en robos, panel con miembros de cada equipo (destacando respondedor actual y bloqueado por last-answerer).
  - Pantalla RESULTS/END: ceremonia ganador con marcador final.

- `admin.html`
  - Nueva card `#examen-admin-card` antes de Impostor.
  - `renderExamenAdmin(sv)` actualiza status, pregunta actual (con respuesta esperada visible solo para admin), marcador, log.
  - Selects dinámicos para respondedor (deshabilita al last-answerer) y para corrección manual.
  - Botones: Siguiente acción segura, Revelar equipos, Intro, Lanzar pregunta, Correcto/Incorrecto/Pasar/Saltar, Terminar, Safe reset, Asignar respondedor, Corrección manual ±N puntos.
  - Sección "Modo test" colapsable con 8 botones de simulación.

- `mobile.html`
  - Nueva pantalla `#screen-game-examen` con header, marcador equipo vs equipo, caja de pregunta con letra circular, status, botón "PUEDO RESPONDER" grande, mensaje de bloqueo, pantalla de victoria/derrota.
  - `renderExamenMobile(gs)` actualiza todos los elementos según estado público privado.
  - Routing en `render(sv)` añade el caso `gs.type==='examen'`.
  - Handler `case 'game_private'` añade rama examen.
  - `examenVolunteer()` envía `examen_volunteer` por WebSocket.

- `public/tv.html`, `public/admin.html`, `public/mobile.html`
  - Sincronizados con la versión raíz (para deploy estático).
- `dist/`
  - Reconstruido con `npm run build`.

## Archivos nuevos

- `ULTIMO_EXAMEN_TEST.md` — test report con resultados de smoke E2E.
- `CHANGELOG_ULTIMO_EXAMEN_20260609.md` — este archivo.

## Compatibilidad

- Estados antiguos persistidos del rosco viejo (`activeLetter, letters, answered, skipped, questionsPublic`) son sobrescritos por el nuevo state machine al iniciar. No se intenta migración (no tiene sentido — el juego no estaba realmente jugable).
- `EXAMEN_QUESTIONS` se mantiene como objeto vacío para que cualquier referencia residual no rompa.
- Resto de juegos (Impostor, Mentiroso, Caso Cerrado, Contrabando, Pintamonas) intactos.

## Validación

Ver `ULTIMO_EXAMEN_TEST.md`. Resumen: 14/14 smoke tests pasan; `node -c server.js` y `npm run build` OK.

## Backup

- Pre-sesión: `BACKUP_LUN_PRE_SESION_20260609-191931.zip` (346 MB) en `C:\Users\jmmar\Downloads\Sent\`.
- Post-sesión: ver `ULTIMO_EXAMEN_FINAL_*.zip` generado al cierre.
