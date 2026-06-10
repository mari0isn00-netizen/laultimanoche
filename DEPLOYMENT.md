# Deploy y base de datos

Este proyecto no es solo una web estatica: el TV, el admin y los moviles hablan con el servidor por WebSocket y comparten una sesion en vivo.

## Que puede hacer Vercel

Vercel puede publicar los HTML, CSS, fuentes y assets. El archivo `vercel.json` deja estas rutas listas:

- `/` -> `tv.html`
- `/mobile` -> `mobile.html`
- `/admin` -> `admin.html`

Pero el backend actual usa `server.js`, Express y WebSocket persistente. Ese backend necesita un host con proceso Node vivo.

El deploy de Vercel esta configurado para generar `dist/` con:

```txt
npm run build
```

Asi Vercel publica solo estaticos y no intenta ejecutar `server.js` como funcion.

Si el backend esta publicado en otro dominio, define en Vercel:

```txt
LUN_BACKEND_URL=https://tu-backend.onrender.com
```

El build escribira `shared/runtime-config.js` y TV/admin/movil usaran ese backend para `/api` y WebSocket.

## Base de datos

En local, si no configuras nada, el estado se guarda en:

```txt
.data/state.json
```

Eso sirve para pruebas en tu ordenador, pero no afecta a una web publicada ni a otros usuarios fuera de tu maquina.

Para una sesion compartida de verdad, usa una base de datos remota. Este proyecto ya soporta Firebase Realtime Database:

```txt
FIREBASE_DATABASE_URL=https://graduacionfinal-5606a-default-rtdb.europe-west1.firebasedatabase.app/
STATE_STORE_KEY=lun:state:v1
```

Tambien soporta Upstash Redis por REST:

```txt
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
STATE_STORE_KEY=lun:state:v1
```

Con esas variables, el servidor guarda y recupera la sesion desde la base de datos remota.

## Ruta recomendada para el evento

La opcion mas estable es publicar todo el proyecto en un host Node que soporte WebSockets, por ejemplo Render, Railway o Fly.

Pasos:

1. Crea o usa tu Firebase Realtime Database.
2. Copia `FIREBASE_DATABASE_URL`.
3. Publica el repo en un host Node con `npm install` y `npm start`.
4. Define estas variables de entorno en el host:

```txt
ADMIN_PW=tu_clave_admin
FIREBASE_DATABASE_URL=https://graduacionfinal-5606a-default-rtdb.europe-west1.firebasedatabase.app/
STATE_STORE_KEY=lun:state:v1
```

5. Abre las rutas del host:

```txt
/tv.html
/admin
/mobile
```

## Render

He incluido `render.yaml` para que Render detecte:

- build: `npm install`
- start: `npm start`
- variables secretas para admin y Redis

## Vercel + backend separado

Se puede usar Vercel para estatico y otro host para el backend, pero ahora mismo el frontend conecta el WebSocket al mismo dominio (`location.host`). Para esa arquitectura habria que anadir una variable publica de URL del backend y ajustar TV, admin y movil.

Para evitar sorpresas el dia del evento, la recomendacion actual es: un solo host Node con WebSockets + Firebase Realtime Database.
