# Changelog - El Mentiroso

## Implementado

- Nueva maquina de estados tecnica:
  - `MENTIROSO_SETUP`
  - `MENTIROSO_PLAYER_ORDER`
  - `MENTIROSO_DEALING`
  - `MENTIROSO_TURN`
  - `MENTIROSO_CHALLENGE_WINDOW`
  - `MENTIROSO_REVEAL`
  - `MENTIROSO_PENALTY`
  - `MENTIROSO_ROUND_END`
  - `MENTIROSO_GAME_END`
- Partida conectada a jugadores reales de la sesion global.
- Minimo de 3 jugadores para iniciar.
- Orden de turnos generado y editable desde admin.
- `cardsRemaining` por jugador, editable desde admin.
- Soporte para cartas fisicas: el sistema registra declaracion, cantidad, desafios, penalizaciones y ganador.
- Boton movil `He jugado` para registrar declaracion.
- Boton movil `MENTIROSO` solo durante ventana valida.
- Desafio unico: se bloquea la ventana al primer acusador.
- Validacion admin:
  - `ERA MENTIRA`
  - `DECIA LA VERDAD`
  - penalizacion manual por numero de cartas.
- Guards:
  - no iniciar con menos de 3 jugadores.
  - no desafiar fuera de ventana.
  - no desafiarse a si mismo.
  - no doble desafio.
  - no avanzar con desafio pendiente.
  - no aplicar penalizacion dos veces.
  - no declarar ganador sin 0 cartas salvo override.
- Puntos globales:
  - ganador +100.
  - segundo +60.
  - tercero +30.
  - desafio correcto +20.
  - desafio incorrecto -10.
  - farol exitoso +15 desde admin.
- Winner flow:
  - deteccion de jugador con 0 cartas.
  - `MENTIROSO_ROUND_END`.
  - `MENTIROSO_GAME_END`.
  - aplica puntos al ranking global una sola vez.
  - marca el juego como jugado.
- TV especifica para El Mentiroso:
  - turno actual.
  - cartas restantes.
  - monton.
  - desafio destacado.
  - reveal de penalizacion.
  - pantalla de ganador.
- Admin tecnico:
  - siguiente accion segura.
  - registrar jugada.
  - pasar turno.
  - farol exitoso.
  - validar desafio.
  - editar cartas.
  - forzar ganador con override.
  - cancelar partida.

## Archivos modificados

- `server.js`
- `admin.html`
- `mobile.html`
- `tv.html`
- `public/admin.html`
- `public/mobile.html`
- `public/tv.html`
- `CHANGELOG_MENTIROSO.md`

## Que funciona

- Inicio desde flujo global o desde admin.
- Moviles reciben estado privado del jugador.
- TV recibe estado publico sin cartas ocultas.
- Admin controla todos los pasos seguros.
- Puntos se suman al ranking global.
- El estado se persiste con el resto de la sesion.

## Bugs conocidos / limites

- No simula una baraja completa por diseno: funciona como soporte para cartas fisicas.
- La veracidad de la jugada no la decide el sistema: la valida el admin.
- `Necesito repetir` y `Cancelar turno` en movil son avisos locales; las correcciones reales se hacen desde admin.

## Como probar

1. Abrir sesion global y unir al menos 3 jugadores.
2. Seleccionar o votar `EL MENTIROSO`.
3. Pasar por intro y empezar juego.
4. En admin, pulsar `Siguiente accion segura` hasta llegar a turno.
5. En el movil del jugador actual, pulsar `He jugado`, declarar cartas y cantidad.
6. En otro movil, pulsar `MENTIROSO` durante la ventana de desafio.
7. En admin, elegir `ERA MENTIRA` o `DECIA LA VERDAD` e introducir cartas de penalizacion.
8. Continuar turnos hasta que un jugador llegue a 0 cartas.
9. Confirmar winner flow y ranking global.
