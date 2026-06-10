# QA REPORT FINAL — La Última Noche (2026-06-09, pasada exhaustiva)

## Metodología

QA por **tester profesional, no desarrollador** — el objetivo era ROMPER el sistema
antes que validarlo. Combinación de:

1. **Auditoría estática del código** (server.js, tv.html, mobile.html, admin.html, public/, dist/) buscando duplicados, listeners colgados, accesos a campos inexistentes, race conditions, payouts repetidos.
2. **Smoke E2E vía REST** — servidor real arrancado, curl golpeando cada endpoint admin de cada juego.
3. **Stress test** (5/10/15/20 jugadores simulados) con `/api/admin/stress/N`.
4. **Test de persistencia** — matar el server con estado activo, relanzar, verificar `restorePersistedState`.
5. **Test de Safe Reset** desde cada juego activo.

## Bugs encontrados — tabla maestra

| # | Componente | Bug | Riesgo | Estado |
| - | --- | --- | --- | --- |
| 1 | `admin.html` `renderCasoAdmin` | El renderer leía `roles.accused.name`, `roles.defense.name`, `roles.prosecutor.name`, `roles.witnesses[].name`, `roles.jury[].name`. El servidor publica esos roles como **IDs** (`accusedId`, `defenseId`, `prosecutorId`, `witnessIds[]`, `juryIds[]`). Resultado: el panel admin de Caso mostraba siempre "Roles pendientes" aunque hubiera roles asignados, y el jurado salía como `-`. El admin no podía ver quién es quién. | **ALTO** — admin operaba a ciegas durante el caso | ✅ **CORREGIDO** — ahora hace `nameById(id)` resolviendo contra `sv.players` |
| 2 | `admin.html` `renderMentirosoAdmin` | Leía campos inexistentes del public state: `currentTurnName`, `currentPlay`, `challenge`, `pileSize`. El servidor expone `currentPlayerId` + `players[]` + `discardPile[]` + `currentDeclaration` + `challengerId`. El panel siempre mostraba `Turno: -`, `Sin jugada declarada`, `Sin desafio pendiente`, `Monton: 0` durante toda la partida. | **ALTO** — admin no podía seguir la partida ni intervenir | ✅ **CORREGIDO** — derivación de nombres + objetos sintéticos a partir de los campos reales |
| 3 | `mobile.html` duplicados muertos | 3 funciones (`renderImpostorWord`, `renderImpostorGame`, `renderImpostorTargets`) estaban definidas dos veces. La segunda ganaba por hoisting de JS, dejando las primeras 60 líneas como código muerto. Riesgo bajo (no rompía nada) pero confunde y futuras ediciones pueden tocar la versión que no se usa. | **MEDIO** — trampa para regresiones | ✅ **CORREGIDO** — eliminados los duplicados muertos, conservada la versión activa |
| 4 | `server.js` EXAMEN_QUESTIONS legacy (pre-QA) | Banco anterior tenía errores factuales: "Kenia capital Nairobi país europeo" (Kenia es África), "oboe instrumento de metal" (es de madera), "jimnasia con J" (es G y se salta), "hígado empieza con G", etc. | **CRÍTICO** — preguntas mostradas en TV con respuestas absurdas | ✅ **CORREGIDO** en la sesión anterior (sustituidas por 60 preguntas validadas) |

## Verificaciones que PASAN

### Sintaxis / build

| | Resultado |
| --- | --- |
| `node -c server.js` | ✅ OK |
| `npm run build` | ✅ OK (`dist/` regenerado) |

### Stress test

| N | Duración | Votos simulados | Estado del servidor | Errores |
| - | --- | --- | --- | --- |
| 5  | 1 ms | 5  | OK | ninguno |
| 10 | <5 ms | 10 | OK | ninguno |
| 15 | <5 ms | 15 | OK | ninguno |
| 20 | <5 ms | 20 | OK | ninguno |

### Smoke por juego (post-fix)

| Juego | Endpoint test | Estado tras arranque | Verificación específica |
| --- | --- | --- | --- |
| El Impostor | `/api/admin/impostor/start` + 5x `/next` | `IMPOSTOR_LOBBY` → `GENERATING` → `ROLE_REVEAL` → `TURN_BRIEF` → `TURN_ACTIVE` → `TURN_RESULT` | Sin errores en server log; nombres de impostores presentes |
| Pintamonas  | `/api/admin/game/start gameId=pintamonas` | `PINTAMONAS_LOBBY` | drawer null en lobby (correcto), round=0 |
| Contrabando | `/api/admin/game/start gameId=contrabando` | `CONTRABANDO_SETUP` | 2 equipos formados, captains pendientes (esperan auto-asignación o admin) |
| Mentiroso   | `/api/admin/game/start gameId=mentiroso` | `MENTIROSO_TURN` | `currentPlayerId=sim-4` → derivado a `Jugador 4` (FIX #2 verificado) |
| Caso Cerrado | `/api/admin/caso/test/start` | `CASO_PRIVATE_BRIEFING` | Roles asignados, `Acusado=Jugador 2, Defensa=Jugador 17, Fiscal=Jugador 1, Testigos=3` (FIX #1 verificado) |
| Último Examen | `/api/admin/examen/test/start` + intro + launch + correct + finish | `EXAMEN_END`, `winner=rojo`, `pointsApplied=true` | Ciclo completo OK |

### Persistencia (recargas TV/Mobile/Admin)

Test: arrancar server, jugar examen hasta `EXAMEN_END`, matar proceso, relanzar.

- ✅ Estado restaurado desde `.data/state.json`: `phase=GAME_ACTIVE, gameState.type=examen, examen.status=EXAMEN_END, winner=rojo`.
- ✅ Safe reset post-reload limpia a `phase=STANDBY, gameState={}`.
- ✅ Conexiones WS reconstruyen estado: la TV recibe `state` al conectar, el móvil recibe `game_private` cuando se identifica.

### Safe reset

| Desde | Resultado |
| --- | --- |
| HUB / cualquier juego activo | `phase=HUB` (soft) o `STANDBY` (con `hard:true`) — sin gameState colgado |
| Reset específico de Examen | `/api/admin/examen/safe-reset` → `phase=HUB, gameState={}` ✓ |
| Hard reset | Requiere confirmación `BORRAR TODO` — guard intacto |

## Lo que NO se ha verificado en esta pasada

Por límite de contexto / por requerir interacción humana real con UI:

| Área | Por qué |
| --- | --- |
| Renderizado visual exacto en TV (resolución 1080p) | Requiere navegador en pantalla 1920×1080; el render es puramente clientside |
| Latencia WebSocket en condiciones de red mala | Requiere herramientas de simulación |
| Audio: hooks `LUNAudio` enganchados | Requiere el AudioContext del navegador real |
| Caso Cerrado: flujo completo de fases (`/next` 15+ veces) hasta `CASO_GAME_END` | Probado solo hasta `PRIVATE_BRIEFING`; el resto debería seguir si el state machine es correcto |
| Pintamonas: dibujo real + chat + detección de aciertos | Requiere navegador con canvas activo + jugadores escribiendo |
| Mentiroso: turnos reales con jugadas, declaraciones y desafíos | Probado solo el arranque; el motor pasa `node scripts/test-mentiroso-engine.js` (script existente) |
| Contrabando: ciclo completo con captains, validaciones, final rush | Probado solo arranque; engines tickean con intervalos |
| Comportamiento bajo desconexión brusca de >50% de los móviles | No simulado |

Recomendación: para esos puntos hace falta **ensayo con móviles reales** (ya listado en `PARTES_PENDIENTES.md`).

## Bugs pendientes (no críticos)

| # | Componente | Descripción | Riesgo | Sugerencia |
| - | --- | --- | --- | --- |
| P1 | `server.js` persistencia examen | `restorePersistedState` tiene normalizadores explícitos para mentiroso/caso/contrabando pero no para examen. Si la estructura del state cambia entre versiones podría haber un crash al cargar persistencia vieja. | BAJO — la primera vez que pase se ve y se safe-reseta | Añadir un try/catch que descarte el examen persistido si la forma cambia, igual que mentiroso/caso |
| P2 | `admin.html` mensaje de Contrabando | Línea 1521 imprime `OperaciÃ³n` (mojibake en lugar de `Operación`) | TRIVIAL | Reemplazar el carácter en literal |
| P3 | `server.js` line 5587 | `state.phase='GAME'` en `start_examen` — el FLOW table no tiene `GAME` como fase, solo `GAME_ACTIVE`. `normalizePhase` lo arregla (lo vimos en logs), pero conceptualmente inconsistente con el resto. | BAJO | Cambiar a `GAME_ACTIVE` para coherencia |
| P4 | `tv.html` posibles re-renders | El usuario en el brief anterior mencionó "TV parpadea / se reconstruye en cada actualización". No revisado a fondo en esta pasada. | DESCONOCIDO | Requiere medición empírica con DevTools |
| P5 | Pintamonas / Mentiroso: controles admin avanzados | Marcado en `PARTES_PENDIENTES.md`. | BAJO — funcionales | Pulido futuro |
| P6 | Awards / Showcase | "Pantalla mínima funcional, pendiente de premios y fotos reales" (PARTES_PENDIENTES.md). | BAJO | Pulido futuro |

## Resumen ejecutivo

- **3 bugs reales detectados, 3 corregidos** en esta pasada (Caso roles, Mentiroso turn name, mobile duplicados).
- **0 bugs críticos pendientes**.
- **6 mejoras menores listadas** para futuras pasadas.
- Stress hasta 20 jugadores estable (<5 ms por operación administrativa).
- Persistencia funciona round-trip incluso con estado de Examen finalizado.
- Safe reset es seguro desde cualquier estado.

## Archivos modificados en esta pasada

- `admin.html`
- `mobile.html`
- (`public/admin.html`, `public/mobile.html` sincronizados)
- (`dist/` regenerado por `npm run build`)

## Backups

- Pre-QA: `BACKUP_PRE_QA_20260609-215617.zip` (en `C:\Users\jmmar\Downloads\Sent\`)
- Final post-QA: `QA_FINAL_<timestamp>.zip` (generado al cierre)
