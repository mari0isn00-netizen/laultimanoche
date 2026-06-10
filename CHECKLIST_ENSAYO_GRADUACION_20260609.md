# Checklist de ensayo general

## Antes de abrir puertas

- Arrancar servidor y confirmar URL local de TV, movil y admin.
- Entrar al admin con la contrasena real.
- Abrir TV en pantalla completa.
- Conectar 5 moviles reales y comprobar que aparecen en jugadores.
- Probar volumen: musica, efectos y mute.
- Hacer `SAFE RESET`, no `HARD RESET`.

## Ensayo con grupo pequeno

- Generar 10-15 jugadores fake desde admin solo para ensayo.
- Abrir votacion, votar desde movil y cerrar votacion.
- Iniciar Impostor y avanzar hasta votacion.
- Iniciar Pintamonas y comprobar dibujo movil/TV.
- Iniciar Contrabando, usar `Asignar automaticamente` si no hay capitanes y avanzar a briefing.
- Iniciar Mentiroso y comprobar que solo aparece el flujo actual, sin jugadas manuales legacy.
- Iniciar Caso Cerrado y avanzar briefing, votacion, reveal y resultados.
- Iniciar Ultimo Examen y comprobar que TV muestra el renderer de gran final.
- Volver al hub despues de cada juego.

## Recovery

- Durante un juego activo, probar `Reconstruir estado`.
- Probar `Reiniciar fase` si un timer se queda raro.
- Probar `Volver a briefing` si los jugadores no han leido instrucciones.
- Probar `Volver al lobby` si hay que reiniciar solo el juego.
- Probar `Volver al hub` si se cancela el juego sin perder sesion.

## Prueba de carga

- Ejecutar stress 5, 10, 15 y 20.
- Confirmar que admin no se queda bloqueado.
- Confirmar que TV sigue actualizando.
- Confirmar que movil reconecta si se recarga.

## Justo antes del evento real

- Limpiar jugadores fake.
- Reiniciar a standby.
- Comprobar ranking inicial.
- Comprobar que no queda votacion abierta.
- Comprobar que no queda juego activo antiguo.
- Abrir el QR o URL movil real.
- Hacer una prueba de conexion con 2-3 personas reales.
