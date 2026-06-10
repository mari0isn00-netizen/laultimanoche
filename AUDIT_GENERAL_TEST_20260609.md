# Audit general + test de juegos - 2026-06-09

## Entorno probado

- Servidor local: `http://127.0.0.1:3000`
- Estado final tras pruebas: `STANDBY`, sin juego activo, sin `flowError`.
- Jugadores reales conectados al final: 3.

## Smoke test tecnico

- `node -c server.js`: OK.
- Scripts embebidos de `tv.html`, `mobile.html`, `admin.html`: OK.
- `npm run build`: OK.
- Rutas:
  - `/api/state`: 200
  - `/api/admin/state`: 200
  - `/tv`: 200
  - `/admin`: 200
  - `/mobile`: 200
  - `/favicon.ico`: 204

## Consola navegador

- TV: sin errores de consola al cargar y al renderizar juegos.
- Admin: login correcto, sin errores ni warnings.
- Mobile: sin errores ni warnings.
- Warning menor detectado en TV: preload de `fonts/rocket-pop.otf` no usado inmediatamente. No bloquea.

## Juegos probados

| Juego | Arranque admin | Estado inicial | TV render | Observacion |
| --- | --- | --- | --- | --- |
| El Impostor | OK | `IMPOSTOR_LOBBY` | OK | Avance hasta `IMPOSTOR_VOTING` OK. |
| El Pintamonas | OK | `PINTAMONAS_LOBBY` | OK | Finalizacion guiada marca resultados. Faltan controles admin avanzados. |
| Contrabando | OK | `CONTRABANDO_SETUP` | OK | Requiere capitanes antes de partida activa; guard correcto. |
| El Mentiroso | OK | `MENTIROSO_TURN` | OK | Pausa/reanudar OK. |
| Caso Cerrado | OK | `CASO_PRIVATE_BRIEFING` | OK | Voto, cierre, reveal y puntos OK. |
| Ultimo Examen | OK | `rosco` | OK | TV usa renderer generico, visualmente menos trabajado que otros juegos. |

## Hallazgos de auditoria

1. Hay duplicados legacy en `server.js`:
   - `/api/admin/vote/close` aparece dos veces.
   - `startMentiroso()` aparece varias veces; gana la ultima definicion.
   - `startCaso()` aparece dos veces; gana la ultima definicion.

2. Hay duplicados legacy en frontend:
   - `renderImpostorAdmin()` aparece dos veces.
   - `renderCasoAdmin()`, `renderCasoTV()` y `renderCasoMobile()` tienen version nueva posterior que sobreescribe la anterior.

3. Admin conserva controles manuales antiguos de Mentiroso:
   - `Registrar jugada`
   - inputs manuales de declaracion/cartas
   Estos ya no son el flujo recomendado y pueden confundir.

4. TV tiene renderer generico para `examen`:
   - Funciona y no rompe, pero no se siente tan terminado como Impostor, Contrabando, Mentiroso o Caso.

5. Contrabando tiene guards correctos pero poco explicativos:
   - Si no hay capitanes, `next` falla con `Faltan lideres`.
   - Seria mejor que admin ofreciera una accion directa de autoasignar capitanes.

6. `index.html` sigue siendo legacy:
   - No se usa en la ruta oficial TV, pero conserva placeholders antiguos.

## Riesgos

- Los duplicados no rompen ahora, pero aumentan riesgo de que un cambio futuro toque la funcion equivocada.
- La dependencia de Firebase remoto queda activa si `.env` la configura; algunos logs antiguos reaparecen desde persistencia.
- No se ha probado en moviles fisicos ni con varios navegadores reales conectados a la vez.

## Recomendacion de siguiente pase

1. Limpiar duplicados legacy de `server.js`, `admin.html`, `mobile.html`, `tv.html`.
2. Quitar o esconder controles manuales antiguos de Mentiroso.
3. Crear renderer TV dedicado para Ultimo Examen.
4. Mejorar admin de Contrabando con autoasignacion de capitanes.
5. Ensayo real con 5-8 moviles conectados.
