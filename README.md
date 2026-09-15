# C++ Judge

Plataforma interactiva para practicar C++: el instructor publica ejercicios (código para completar o corregir), el estudiante lo edita en el navegador, lo compila y ejecuta en vivo, y solo avanza al siguiente ejercicio cuando su solución pasa todos los casos de prueba (incluyendo casos ocultos).

## Arquitectura

```
client/    React + Vite + Monaco Editor (el editor de VS Code en el navegador)
server/    Node/Express + SQLite (auth y progreso) + compilación sandboxed en Docker
server/exercises/   Contenido de los ejercicios (uno por carpeta)
```

- **Autenticación**: registro/login con email y contraseña (bcrypt + JWT).
- **Progreso**: se guarda en SQLite por usuario. Cada ejercicio empieza `locked` excepto el primero; al pasar todos los casos de un ejercicio se marca `completed` y se desbloquea el siguiente.
- **Ejecución de código**: cada envío se compila y corre **dentro de un contenedor Docker efímero** (imagen `cpp-judge-runner`), sin red, con memoria/CPU/procesos limitados, sistema de archivos de solo lectura y usuario sin privilegios. Ver `server/src/execution/dockerRunner.js`.
- **Casos de prueba públicos vs. ocultos**: cada ejercicio define casos públicos (el estudiante ve entrada/salida esperada/obtenida) y ocultos (solo se informa si pasó o no), para evitar que basten los casos de ejemplo para "pasar" sin resolver el problema real.

## Requisitos

- Node.js 20+
- Docker (para ejecutar el código de los estudiantes de forma aislada — **recomendado y requerido en producción**)
- g++ (solo si usarás el modo de desarrollo sin Docker, ver abajo)

## Puesta en marcha

### 1. Backend

```bash
cd server
npm install
cp .env.example .env   # ajusta JWT_SECRET en producción
npm run docker:build-runner   # construye la imagen sandbox (requiere Docker)
npm run dev
```

El servidor escucha en `http://localhost:4000`.

**Modo de ejecución** (`EXECUTION_MODE` en `.env`):
- `docker` (por defecto, recomendado): cada compilación/ejecución corre en un contenedor aislado. Requiere que `npm run docker:build-runner` se haya ejecutado y que el daemon de Docker esté disponible.
- `subprocess` (**solo para desarrollo local**, p. ej. si no tienes Docker instalado): compila y corre el código directamente en la máquina host, sin aislamiento de red/filesystem más allá de un timeout. **No usar en un despliegue expuesto a internet.**

### 2. Frontend

```bash
cd client
npm install
npm run dev
```

Abre `http://localhost:5173`. En desarrollo, Vite hace proxy de `/api` hacia `http://localhost:4000`.

Para producción: `npm run build` genera `client/dist`, que puede servirse como archivos estáticos (por ejemplo detrás del mismo proceso Express, un CDN, o nginx) apuntando las peticiones `/api` al backend.

## Agregar un ejercicio nuevo

Crea una carpeta en `server/exercises/<slug>/` con:

- `meta.json`: `{ "order": N, "title": "...", "difficulty": "facil|media|dificil", "description": "..." }`
- `starter.cpp`: el código inicial que ve el estudiante (con un `TODO` o un bug a corregir).
- `tests.json`: `{ "tests": [{ "name": "...", "stdin": "...", "expected": "...", "hidden": true|false }] }`

El orden (`order`) define la secuencia de desbloqueo. Los ejercicios se cargan de disco al iniciar el servidor (con caché en memoria).

## Seguridad

- El código del estudiante nunca corre en el proceso del servidor: siempre se delega a `docker run` con `--network none`, límites de memoria/CPU/pids, `--cap-drop ALL`, `--read-only` y un usuario sin privilegios (ver `server/docker/runner.Dockerfile` y `server/src/execution/dockerRunner.js`).
- Hay timeouts independientes para compilación y ejecución de cada caso de prueba; si se exceden, el contenedor se mata (`docker kill`).
- La salida capturada (stdout/stderr) se trunca a un tamaño máximo para evitar que un programa que imprime sin parar agote memoria del servidor.
- Las contraseñas se guardan con bcrypt; las sesiones usan JWT firmado con `JWT_SECRET` (cámbialo en producción).

## Estructura de la API

Todas las rutas bajo `/api/exercises` requieren `Authorization: Bearer <token>`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/api/auth/register` | Crea una cuenta |
| POST | `/api/auth/login` | Inicia sesión |
| GET | `/api/auth/me` | Usuario actual |
| GET | `/api/exercises` | Lista de ejercicios con estado (`locked`/`unlocked`/`completed`) |
| GET | `/api/exercises/:slug` | Detalle de un ejercicio desbloqueado (código guardado, casos públicos) |
| POST | `/api/exercises/:slug/run` | Compila y corre solo los casos públicos (no afecta el progreso) |
| POST | `/api/exercises/:slug/submit` | Compila y corre todos los casos; si pasan todos, marca completado y desbloquea el siguiente |
