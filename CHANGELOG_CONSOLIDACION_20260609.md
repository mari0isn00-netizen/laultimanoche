# Consolidacion La Ultima Noche - 2026-06-09

## Objetivo

Fase de estabilizacion para una noche real con 15-25 personas conectadas. No se han anadido juegos nuevos ni mecanicas experimentales.

## Cambios aplicados

- Eliminados duplicados legacy criticos: queda una unica definicion de `startMentiroso()`, `startCaso()`, `/api/admin/vote/close`, `renderImpostorAdmin()`, `renderCasoAdmin()`, `renderCasoTV()` y `renderCasoMobile()`.
- Eliminada UI legacy de Mentiroso: controles de jugada manual, declaraciones manuales, inputs antiguos y rutas admin heredadas de orden/cartas/play/pass/resolve/winner.
- Anadido panel admin `Recover game` con acciones: reconstruir estado, reiniciar fase, volver a briefing, volver al lobby y volver al hub.
- Anadido modo `Stress test` en admin para 5, 10, 15 y 20 jugadores fake con votos y actualizaciones de estado.
- Contrabando: anadida autoasignacion de capitanes y mensaje de bloqueo mas claro.
- Ultimo Examen: sustituido el fallback generico de TV por un renderer dedicado de gran final con rosco, letra activa, equipo y ranking.

## Pruebas ejecutadas

- `node -c server.js`
- Parse de scripts inline de `admin.html`, `tv.html` y `mobile.html` con `new Function(...)`.
- Smoke test HTTP en instancia local `http://127.0.0.1:3468`.
- Arranque via `/api/admin/game/start` de: Impostor, Pintamonas, Contrabando, Mentiroso, Caso Cerrado y Ultimo Examen.
- Recovery: `reconstruct`, `restart_phase`, `briefing`, `lobby`, `hub`.
- Stress test: 5, 10, 15 y 20 jugadores fake.
- Contrabando: autoasignacion de capitanes con 12 jugadores fake.
- Playwright: TV, admin y movil sin errores de consola actuales.

## Riesgos restantes

- La carpeta tiene copias legacy en `public/` y `dist/`; las rutas principales `/admin`, `/tv` y `/mobile` sirven los HTML raiz, pero conviene no abrir directamente `/public/admin.html`.
- No hay repositorio Git en esta carpeta, asi que la comparacion formal se ha hecho por busqueda, sintaxis y pruebas runtime.
- La prueba de carga simula estado y votos desde backend; no sustituye una prueba real con 20 navegadores fisicos conectados por Wi-Fi.
