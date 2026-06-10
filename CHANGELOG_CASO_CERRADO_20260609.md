# Changelog Caso Cerrado - 2026-06-09

## Backup

- Backup inicial creado antes de nuevas modificaciones.
- Backup final generado al cerrar la sesion.

## Frontend audit y pulido

- Anclada la ruta `/tv` para evitar `Cannot GET /tv`.
- Limpiado `favicon.ico` 404 con respuesta 204.
- Limpia advertencia PWA movil agregando `mobile-web-app-capable`.
- TV Caso Cerrado ya no reconstruye todo el expediente cada segundo: la escena se monta por caso/fase y los datos vivos actualizan reloj, votos y testigo.
- Caso Cerrado en TV usa expediente clasificado, sello confidencial, panel de tribunal, pruebas visibles, fase, temporizador, votos y reveal dramatico.
- Movil Caso Cerrado muestra briefing privado por rol, informacion secreta ampliada, temporizador y voto con confirmacion.
- Admin Caso Cerrado muestra fase, pausa, reloj, votos, expediente, roles, testigos, jurado y verdad cuando se revela.

## Caso Cerrado

- Implementado minimo de 5 jugadores.
- Banco ampliado a 50 casos.
- Fases normalizadas con prefijo `CASO_`:
  `CASO_SETUP`, `CASO_CASE_GENERATION`, `CASO_ROLE_ASSIGNMENT`, `CASO_PRIVATE_BRIEFING`, `CASO_PREPARATION`, `CASO_OPENING`, `CASO_PROSECUTION`, `CASO_DEFENSE`, `CASO_WITNESSES`, `CASO_CROSS_EXAMINATION`, `CASO_FINAL_STATEMENTS`, `CASO_JURY_DELIBERATION`, `CASO_VOTING`, `CASO_REVEAL`, `CASO_RESULTS`, `CASO_GAME_END`.
- Asignacion automatica sin roles duplicados: acusado, defensa, fiscal, testigos y jurado.
- Informacion privada por rol: acusado, defensa, fiscal, testigos y jurado.
- Votacion solo para jurado, solo en `CASO_VOTING`, sin doble voto.
- Reveal separa veredicto del jurado y verdad del caso.
- Puntos con guard `pointsApplied` y `payoutId`.
- Estado persistente sincronizado en `casoGame`.
- Admin puede avanzar, pausar, reanudar, repetir fase, forzar votacion, cerrar votacion, revelar verdad y safe reset.

## Modo test admin

- Botones para generar 8 jugadores fake, iniciar caso, simular voto culpable/inocente, simular resultado culpable/inocente y safe reset.
- Corregido test de jugadores para reconectar simulados persistidos.

## Verificacion

- `node -c server.js`
- Sintaxis JS embebida de `tv.html`, `mobile.html`, `admin.html`
- `npm run build`
- Rutas `/api/state`, `/tv`, `/admin`, `/mobile`
- Flujo API de Caso Cerrado con test start y resultado.
