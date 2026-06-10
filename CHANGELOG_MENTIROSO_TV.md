# EL MENTIROSO — Rediseño TV (mesa clandestina, parte 2)

Fecha: 2026-06-09
Alcance: TV. Pila visual real, cuenta atrás de desafío, cartas que vuelan al culpable, limpieza del reveal.

## Cambios

### `tv.html`

**1. Pila central visual (sustituye al simple número).**
- Nuevo bloque `.mt-centerpile` posicionado sobre el tapete, con una pila de hasta 24 dorsos
  reales (`/assets/cards/BACK_BLUE.png`) apilados con `--dx/--dy/--dr` aleatorios deterministas
  (vía `LUN.rand`) → cada carta cae con un pequeño jitter, generando la sensación de una pila
  física real, no un sprite plano.
- Bajo la pila, contador real (`N cartas en el montón`) en kicker dorado.
- El contador numérico anterior en el header (`.mt-pile .n/.lb`) se oculta cuando hay pila
  (`.mt-pile.has-stack` → `display:none`), evitando duplicar la información.
- Animación de entrada `mt-pc-in`: cada carta cae desde la esquina superior izquierda con
  rotación de 220º (`-50vw,-30vh` → posición final), escalonadas 15 ms.

**2. Cartas que vuelan al culpable (penalización visual).**
- Cuando `lastReveal.penaltyTargetId` está definido (status `MENTIROSO_PENALTY`/`ROUND_END`/
  `GAME_END`), la pila recibe la clase `.fly` y dispara `mt-pc-fly` (0.9 s, escalonado).
- El destino horizontal `--fx` se calcula a partir del índice del jugador penalizado dentro de
  `gs.order`, de modo que las cartas viajan hacia su columna en la franja inferior. El destino
  vertical es +360 px (hacia la fila de jugadores).
- El jugador penalizado ya tenía la clase `.hit` (animación `mt-pl-flyhit`) — ahora se sincroniza
  con las cartas que llegan.

**3. Ventana de desafío con cuenta atrás real.**
- Nuevo bloque `.mt-cd` que aparece solo durante `MENTIROSO_CHALLENGE_WINDOW` cuando aún
  no hay desafío registrado.
- Usa `gs.challengeEndsAt` (ya expuesto por el servidor) para:
  - una barra `<i>` que se vacía con `transform:scaleX(1→0)` en exactamente los `ms` restantes,
  - un contador grande en segundos que parpadea con `mt-cd-pulse`.
- Auto-re-render cada segundo (`window.__mtCdTimer = setTimeout(renderMentirosoTV, 1s)`) para
  refrescar el número entero; se cancela al cambiar de fase.

**4. Limpieza del reveal.**
- Eliminados tres `<div class="flip">` huérfanos (`✗ ♠ ♥`) que quedaban fuera de `.flipset`
  con la etiqueta de cierre desfasada. Ya estaban ocultos por CSS de emergencia
  (`.mt-reveal > .flip{display:none!important}`) pero rompían la estructura.
- Ahora `.flipset` contiene únicamente las cartas reales reveladas (`lastReveal.revealedCards`,
  con sus imágenes PNG reales).

## Cómo probar

1. `node server.js`
2. Conecta ≥3 móviles + TV + admin.
3. Admin → *El Mentiroso → Nueva partida*.
4. Juega varias rondas:
   - Comprueba que cada jugada hace **crecer la pila visual** en el centro de la mesa.
   - Cuando alguien declara, aparece la **cuenta atrás** (barra + segundos) bajo el quote.
   - Si nadie desafía, el turno avanza y la pila persiste.
   - Si alguien grita ¡MENTIROSO!, el reveal muestra las cartas reales y, al entrar en
     `PENALTY`, **toda la pila vuela hacia la columna del culpable** mientras su tarjeta
     vibra en rojo (`hit`).
   - En `GAME_END`, sigue la lluvia de cartas + nombre del ganador (sin cambios).

## Lo que funciona

- Pila central visualmente real, con assets PNG reales (no CSS).
- Cuenta atrás de desafío sincronizada con el servidor (`challengeEndsAt`).
- Animación de penalización: las cartas migran visualmente al culpable.
- Reveal limpio: solo cartas reales, sin glyphs de relleno.

## Pendiente / fuera de este parche

- Sustituir assets de audio reales (los hooks siguen mapeados a `tvTone`).
- Reveal carta a carta sincronizado con el flip (ahora se voltean todas con stagger CSS, pero
  no hay sonido individual por carta).
- Limpieza del motor antiguo en `server.js` (líneas 3001–3410, ya muerto por hoisting).
- QA en TV real (resoluciones grandes ≥1920px).

## Archivos modificados

- `tv.html`
- `CHANGELOG_MENTIROSO_TV.md` (este archivo)
