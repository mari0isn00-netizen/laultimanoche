# EL MENTIROSO — Fix de turnos y rediseño de la mano (móvil)

Fecha: 2026-06-09
Alcance: corregir el flujo de turnos y hacer que la mano del móvil **se sienta** como cartas reales.

## Cambios

### `server.js`
- **Auto-avance de fase PENALTY → siguiente turno** (`MENTIROSO_PENALTY_MS = 6000 ms`).
  Antes la TV se quedaba congelada en `MENTIROSO_PENALTY` esperando al admin.
  Ahora el motor programa un timer (`mentirosoSchedulePenaltyAdvance`) que:
  - desde `mentirosoResolveChallenge` se arma al entrar en PENALTY,
  - desde `mentirosoNormalize` se vuelve a armar si el servidor se reinicia
    en mitad de un reveal.
- **Rotación real del rango de la ronda**: `mentirosoStartTurn` ahora hace
  `roundIndex++` después de fijar el `roundRank`. Cada turno el rango
  declarable cambia (As → 2 → 3 → … → Rey → As …), igual que en la baraja
  física de El Mentiroso.
- Se mantienen los guards existentes (no fuera de turno, no doble desafío,
  no jugar cartas que no tienes, no auto-desafiarse, integridad 52/52).

### `mobile.html`
- **Mano en abanico real**:
  - Las cartas dejan de ser un scroll horizontal y pasan a `position:absolute`
    con `transform: translate() rotate()` calculado por carta para formar
    un arco simétrico.
  - Apertura del abanico proporcional al número de cartas (14º–50º).
  - Carta seleccionada: sube 22px, glow dorado, microvibración (`@keyframes
    mt-card-wiggle`) y borde luminoso.
  - Cartas desactivadas (no es tu turno): se ven en saturación reducida pero
    siguen visibles — el jugador **siempre** ve su mano.
- **Fallback de dorsos**: si por algún motivo el `hand` está vacío pero el
  servidor reporta `myCards > 0`, se pintan dorsos boca abajo (`BACK_BLUE.png`)
  en abanico mientras llega el estado privado real.
- Responsive: en pantallas <380px las cartas pasan a 80×118 y el alto del
  abanico baja a 200px.

## Cómo probar

1. `npm install` (la primera vez).
2. `node server.js` → abre `http://localhost:3000/admin.html`, `tv.html` y
   `mobile.html?room=...` desde móviles.
3. Conecta **al menos 3 jugadores** (mínimo del modo).
4. En admin: *El Mentiroso → Nueva partida*. Cada móvil debe recibir su mano
   real en abanico.
5. Jugador activo: selecciona N cartas → botón **DECLARAR** (la declaración
   se autocompleta con el rango de la ronda y la cantidad seleccionada).
6. Los demás móviles muestran el botón rojo **¡MENTIROSO!** durante 5s.
   - Si nadie pulsa → el turno avanza automático al cerrarse la ventana.
   - Si alguien pulsa → reveal automático (compara cartas reales vs rango),
     penalización (las cartas van a la mano del culpable) y a los **6s**
     el turno avanza solo a PENALTY → TURN del siguiente jugador.
7. Ganador: cuando un jugador se queda sin cartas y se cierra la jugada,
   `mentirosoRoundEnd` + `mentirosoFinish` se encadenan automáticamente.

## Lo que funciona

- Turnos cerrados sin saltos: solo el jugador activo puede jugar; los
  demás solo pueden desafiar.
- Integridad de 52 cartas en todo momento (`mentirosoValidateIntegrity`).
- Reveal automático con las cartas reales (no hace falta admin).
- Penalización: el pile entero migra a la mano del culpable.
- Auto-avance tras penalización y tras ventana sin desafío.
- Mano en abanico con PNGs reales (`/assets/cards/*.png`).
- Pausa/reanudar y safe-reset desde admin siguen disponibles.

## Pendiente / fuera de este parche

- TV: la pila central sigue mostrándose como número + cartas individuales en
  el reveal; no se ha rediseñado la "mesa clandestina" completa todavía.
- Sonidos: los hooks existen en `tv.html` (`maybePlayMentirosoSound`) pero
  los assets de audio no se han sustituido.
- Animación de “las cartas vuelan hacia el culpable” en la TV.
- Winner screen con spotlight + cartas cayendo: por hacer.

## Archivos modificados

- `server.js`
- `mobile.html`
- `CHANGELOG_MENTIROSO_FIX.md` (este archivo)
