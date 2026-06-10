# Changelog QA — 2026-06-09

## Bugs corregidos

### admin.html

- **renderCasoAdmin**: el panel del Caso Cerrado ahora resuelve roles correctamente.
  - Antes: leía `roles.accused.name`, `roles.defense.name`, etc. → siempre `undefined` (server expone IDs).
  - Después: resuelve `accusedId`/`defenseId`/`prosecutorId`/`witnessIds[]`/`juryIds[]` contra `sv.players`.
  - Impacto: el admin ahora ve nombres de acusado, defensa, fiscal, testigos y jurado durante la partida.

- **renderMentirosoAdmin**: el panel del Mentiroso ahora muestra turno, jugada, desafío y montón reales.
  - Antes: dependía de campos que no existen en el public state (`currentTurnName`, `currentPlay`, `challenge`, `pileSize`).
  - Después: deriva nombre desde `currentPlayerId` + `players[]`, construye `play` desde `currentDeclaration` + `lastPlayedCards.length`, `challenge` desde `challengerId`, `pileSize` desde `discardPile.length`.
  - Impacto: el admin ya no opera a ciegas.

### mobile.html

- Eliminadas 3 funciones duplicadas muertas: `renderImpostorWord`, `renderImpostorGame`, `renderImpostorTargets`. Solo se mantiene la versión activa (la que JS hoisting ya ganaba).

## Verificación post-fix

Todos los flujos críticos pasan smoke E2E:

- 6/6 juegos arrancan sin errores
- Examen ciclo completo (start → intro → launch → correct → finish) OK con `pointsApplied=true`
- Persistencia round-trip OK (mata server con estado activo, relanza, estado restaurado)
- Safe reset desde cualquier juego limpia a HUB/STANDBY
- Stress 5/10/15/20 jugadores: sin errores, <5 ms por operación

## Archivos modificados

- `admin.html`
- `mobile.html`
- `public/admin.html`, `public/mobile.html` (sincronizados)
- `dist/` (regenerado)

## Archivos nuevos

- `QA_REPORT_FINAL.md` — informe completo de QA
- `CHANGELOG_QA_20260609.md` — este archivo

## Sin tocar

- `server.js` no requirió cambios en esta pasada (todos los bugs estaban en los renderers admin/mobile).
- Resto de juegos (Impostor, Pintamonas, Contrabando, Examen, motor de Caso/Mentiroso/Contrabando) intactos.
