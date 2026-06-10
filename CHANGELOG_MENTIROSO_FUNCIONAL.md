# El Mentiroso funcional

Fecha: 2026-06-09

## Que estaba roto

- Habia dos motores de Mentiroso dentro de `server.js`: uno viejo por contadores y acciones manuales, y otro posterior por cartas. Funcionaba por orden de declaracion, pero dejaba rutas y estados antiguos vivos.
- El estado no seguia un contrato unico de juego real. Mezclaba `players.hand`, `pile`, `currentPlay`, `roundRank` y compatibilidad antigua.
- No existia un `CardRegistry` central. Algunas pantallas usaban rutas sueltas para dorsos.
- La declaracion del jugador no era una decision explicita: el movil enviaba implicitamente la cantidad seleccionada.
- No habia test automatizado del motor para jugada verdadera, falsa, desafio, penalizacion y ganador.

## Que se arreglo

- Se creo `shared/mentiroso-card-registry.js` como unica fuente de cartas:
  - `id`
  - `rank`
  - `suit`
  - `image`
- Se creo `shared/mentiroso-engine.js` como motor puro de turnos y estados.
- El estado real ahora usa el contrato:
  - `gameId`
  - `status`
  - `players`
  - `deck`
  - `hands`
  - `discardPile`
  - `currentPlayerId`
  - `currentTargetRank`
  - `currentDeclaration`
  - `lastPlayedCards`
  - `challengeWindowEndsAt`
  - `challengerId`
  - `round`
  - `logs`
  - `winnerId`
  - `payoutApplied`
- El servidor queda como adaptador de jugadores reales, puntos, persistencia y WebSocket.
- El estado publico de TV/admin/movil no expone `hands`.
- El movil envia `cardIds`, `declaredRank` y `declaredCount`; el servidor valida todo.
- La TV usa `cardBackImage` recibido del estado, no rutas sueltas.
- Se anadieron tests de motor con `npm run test:mentiroso`.

## Guards implementados

- Minimo 3 jugadores.
- No jugar fuera de turno.
- No jugar cartas que no tienes.
- No confirmar sin cartas seleccionadas.
- No declarar cantidad distinta a cartas seleccionadas.
- No desafiar siendo jugador activo.
- No desafiar dos veces.
- No desafiar fuera de ventana.
- No aplicar penalizacion dos veces.
- No duplicar cartas.
- No perder cartas.
- Total de cartas constante: 52.

## Archivos modificados

- `server.js`
- `mobile.html`
- `tv.html`
- `public/mobile.html`
- `public/tv.html`
- `public/admin.html`
- `package.json`

## Archivos nuevos

- `shared/mentiroso-card-registry.js`
- `shared/mentiroso-engine.js`
- `scripts/test-mentiroso-engine.js`
- `CHANGELOG_MENTIROSO_FUNCIONAL.md`

## Como probar

1. Ejecutar:
   `npm run test:mentiroso`

2. Arrancar servidor:
   `npm start`

3. Abrir:
   - TV: `http://127.0.0.1:3000/tv.html`
   - Movil: `http://127.0.0.1:3000/mobile`
   - Admin: `http://127.0.0.1:3000/admin`

4. Unir al menos 3 jugadores desde moviles.

5. Desde admin, iniciar El Mentiroso.

6. En el movil del jugador activo:
   - Seleccionar cartas reales.
   - Elegir cantidad declarada.
   - Confirmar.

7. En otros moviles:
   - Pulsar MENTIROSO durante la ventana.
   - Si nadie pulsa, el turno avanza automaticamente.

8. En TV:
   - Ver turno actual.
   - Ver rango objetivo.
   - Ver declaracion.
   - Ver monton boca abajo.
   - Ver reveal si hay desafio.
   - Ver ganador cuando alguien queda a 0 cartas.
