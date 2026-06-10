# Changelog visual — CONTRABANDO (TV)

> Solo cambios **visuales y de sensación** en `tv.html`.
> **No** se tocó backend, lógica, flujo, nombres de estados ni integración WebSocket/REST.
> Se respetan todos los nombres de fase del servidor (`CONTRABANDO_SETUP`, `TEAM_REVEAL`,
> `BRIEFING`, `ACTIVE`, `EVENT`, `VALIDATION`, `FINAL_RUSH`, `RESULTS`, `WINNER`, `END`)
> y los campos de `gameState` existentes (`teams`, `scores`, `teamProgress`, `itemsByTeam`,
> `submissions`, `activity`, `event`, `bonus`, `winner`, `leaderId`, `finalRush`, `objectiveIndex`, `timerEnd`).

## Dirección artística
Contrabando pasa de "panel limpio" a **centro de operaciones clandestino en directo**:
papel kraft, cinta de peligro amarilla/negra, mapa con rutas, cajas/etiquetas de envío,
coordenadas, sellos rojos, alertas y luz cálida nocturna. Estética coherente con La Última Noche
pero con mundo propio (kraft + logística + contrabando).

## Pantallas rediseñadas

1. **Team Reveal (`SETUP` / `TEAM_REVEAL`)** — "Selección de bandas".
   Dos paneles enfrentados (Banda Roja vs Banda Azul) con un sello **VS** central; los nombres
   caen como recortes de papel con animación escalonada. Cinta de peligro arriba/abajo.

2. **Briefing (`BRIEFING`)** — Informe secreto.
   Dossier de papel kraft con sello **CONFIDENCIAL**, "OPERACIÓN CONTRABANDO",
   "CARGA EN TRÁNSITO" y "OBJETIVO: completar más entregas que el rival".

3. **Active Game (`ACTIVE`)** — Centro de mando. Nunca se ve vacío:
   misión gigante por banda (objeto + ruta + nº entregas), temporizador grande,
   marcador de bandas con corona al líder, evento activo, **actividad reciente** (feed de campo)
   y alerta visual cuando queda poco tiempo. Actualización **en sitio** (sin parpadeo).

4. **Events (`EVENT` + overlay)** — Golpe visual a pantalla completa con flash, nombre enorme,
   color/alerta según el evento (INSPECCIÓN, ALERTA MÁXIMA → rojo intenso) y sonido. Vuelve al juego solo.

5. **Deliveries (`VALIDATION` + overlay)** — Inspección inline mientras hay caja pendiente.
   Al validar: **sello "ENTREGA" + puntos grandes** y sonido de validación; al rechazar:
   **sello "RECHAZADO"** rojo y sonido seco. El feed de actividad se actualiza.

6. **Leader Change (overlay)** — Al cambiar el líder: franja "EQUIPO X TOMA EL LIDERATO"
   con animación de barrido, color del equipo y sonido. La corona salta a la banda líder.

7. **Final Rush (`FINAL_RUSH`)** — Modo intenso últimos 2 min: fondo pulsante rojo,
   multiplicador **×1.5 PUNTOS** visible, sello ALERTA MÁXIMA, timer urgente — sin perder legibilidad.

8. **Winner Screen (`RESULTS` → `WINNER` → `END`)** — Secuencia épica:
   "OPERACIÓN FINALIZADA" → recuento de puntos por banda → ganador revelado con slam,
   confeti/luces, banda ganadora enorme, puntos finales y estado para volver al hub.

## Animaciones añadidas
Entrada de misión, caída de nombres (team reveal), golpe de evento (flash+slam),
sello de validación, puntos sumándose, barrido de cambio de líder, pulso de final rush,
slam + confeti del ganador.

## Sonidos (hooks, vía `tvTone` existente — sin nuevas dependencias)
- Nueva misión/ruta → `role`
- Evento activado → `turn` (o `out` si es alerta)
- Entrega aceptada → `seal`
- Entrega rechazada → `out`
- Cambio de líder → `ranking`
- Últimos segundos → `tick` (cada segundo ≤10s)
- Ganador → `win`

## Detalle técnico
- Toda la lógica de juego sigue en `server.js` intacta.
- `renderContrabandoTV(gs)` reescrita: enruta por fase y actualiza nodos en sitio
  para evitar el parpadeo del refresco cada 500 ms (mismo intervalo, sin cambiarlo).
- Nuevo `cbDetect(gs)` invocado en `applyEventState` para disparar overlays y sonidos
  comparando el estado anterior — solo lee el estado, no lo modifica.
- Nuevo contenedor `#cb-overlay` dentro de `.tv-stage` para los golpes visuales
  (escala junto al stage). Overlays se autodestruyen por temporizador.

## Archivos tocados
- `tv.html` (CSS de Contrabando, `renderContrabandoTV` y subpantallas, overlays + sonidos, contenedor `#cb-overlay`)
- `CHANGELOG_VISUAL_CONTRABANDO.md` (nuevo, este archivo)

> Nota: `tv.html` está duplicado en `public/tv.html`. Si tu despliegue sirve desde `public/`,
> copia el `tv.html` actualizado allí también.
