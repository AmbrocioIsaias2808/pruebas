# C++ Judge

Plataforma interactiva para practicar C++: un docente crea una **práctica** (una tanda de ejercicios), da de alta cada ejercicio desde la GUI (código para completar o corregir + casos de prueba), y comparte un enlace. El alumno abre el enlace, edita el código en el navegador, lo compila y ejecuta en vivo, y solo avanza al siguiente ejercicio cuando su solución pasa todos los casos de prueba (incluyendo casos ocultos). El docente ve en todo momento la lista de alumnos inscritos, su progreso y el código que enviaron.

## Roles

- **Alumno**: se registra (correo, contraseña, nombre, número de control) o entra directamente desde el enlace de una práctica con solo su nombre y número de control (sin necesidad de crear una cuenta con contraseña).
- **Docente**: crea prácticas, da de alta/edita/elimina ejercicios y casos de prueba, y consulta el progreso de sus alumnos.

**No hay autoservicio para volverse docente** (a propósito, para que no cualquiera pueda crear contenido): todo el mundo se registra como alumno y un administrador promueve la cuenta manualmente:

```bash
cd server
npm run set-role -- correo@ejemplo.com docente
```

## Arquitectura

```
client/    React + Vite + Monaco Editor (el editor de VS Code en el navegador)
server/    Node/Express + SQLite (usuarios, prácticas, ejercicios, progreso) + compilación sandboxed en Docker
```

- **Prácticas**: cada una tiene un código corto único (p. ej. `K7XQ2P`) y un enlace `/p/<código>` para compartir. Los ejercicios de una práctica tienen su propio orden de desbloqueo, independiente de otras prácticas.
- **Progreso**: por alumno y por ejercicio. El primer ejercicio de una práctica empieza `unlocked`, el resto `locked`; al pasar todos los casos de un ejercicio se marca `completed` y se desbloquea el siguiente **dentro de esa práctica**.
- **Ejecución de código**: cada envío se compila y corre **dentro de un contenedor Docker efímero** (imagen `cpp-judge-runner`), sin red, con memoria/CPU/procesos limitados, sistema de archivos de solo lectura y usuario sin privilegios. Ver `server/src/execution/dockerRunner.js`.
- **Casos de prueba públicos vs. ocultos**: cada ejercicio define casos públicos (el alumno ve entrada/salida esperada/obtenida) y ocultos (solo se informa si pasó o no), para evitar que basten los casos de ejemplo para "pasar" sin resolver el problema real.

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

**Variables de entorno** (`server/.env`, ver `server/.env.example`):

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `PORT` | `4000` | Puerto HTTP del backend. |
| `JWT_SECRET` | — | Firma los tokens de sesión. **Cámbialo en producción** (`deploy/install.sh` genera uno aleatorio automáticamente). |
| `EXECUTION_MODE` | `docker` | `docker` (aislado, recomendado) o `subprocess` (sin aislamiento, solo desarrollo). |
| `DOCKER_RUNNER_IMAGE` | `cpp-judge-runner` | Imagen usada para compilar/ejecutar el código del alumno. |
| `COMPILE_TIMEOUT_MS` | `10000` | Tiempo máximo de compilación antes de matar el contenedor. |
| `RUN_TIMEOUT_MS` | `5000` | Tiempo máximo de ejecución por caso de prueba. |
| `MAX_OUTPUT_BYTES` | `65536` | Tamaño máximo de stdout/stderr capturado (se trunca el resto). |
| `CORS_ORIGIN` | `http://localhost:5173` | Origen permitido para peticiones del frontend. |
| `MAX_CONCURRENT_EXECUTIONS` | `2 × núm. de CPUs` | Cuántas compilaciones/ejecuciones Docker corren **a la vez**; el resto espera en cola. Evita que una ráfaga de envíos simultáneos sature la CPU del servidor y provoque timeouts falsos en código correcto (ver `server/src/execution/concurrencyLimiter.js`). Súbelo solo si el servidor tiene más núcleos disponibles para esto. |
| `MAX_EXECUTION_QUEUE` | `50` | Cuántos envíos pueden esperar en cola antes de rechazar nuevos con `503` ("El servidor está saturado...") en vez de dejarlos esperando indefinidamente. |

### 2. Frontend

```bash
cd client
npm install
npm run dev
```

Abre `http://localhost:5173`. En desarrollo, Vite hace proxy de `/api` hacia `http://localhost:4000`.

Para producción: `npm run build` genera `client/dist`, que puede servirse como archivos estáticos (por ejemplo detrás del mismo proceso Express, un CDN, o nginx) apuntando las peticiones `/api` al backend.

### 3. Crear tu primer docente y una práctica de ejemplo (opcional)

```bash
cd server
# 1. Regístrate normalmente desde la app (http://localhost:5173/register)
# 2. Promuévete a docente:
npm run set-role -- tu-correo@ejemplo.com docente
# 3. (Opcional) crea una práctica de ejemplo con los 5 ejercicios de muestra:
npm run seed -- tu-correo@ejemplo.com
```

El comando `seed` imprime el enlace (`/p/<código>`) listo para compartir con tus alumnos.

## Despliegue en un servidor (producción)

Para un servidor Ubuntu/Debian propio (VPS, on-prem, etc.), `deploy/install.sh` automatiza todo: instala Docker/Node/nginx si faltan, genera `server/.env` con un `JWT_SECRET` aleatorio, construye la imagen sandbox, compila el frontend, y deja el backend corriendo como servicio de systemd (`cpp-judge`) detrás de nginx.

```bash
git clone -b claude/cpp-exercises-platform-1aih6h https://github.com/AmbrocioIsaias2808/pruebas.git cpp-judge
cd cpp-judge
sudo ./deploy/install.sh                 # sirve por IP, sin HTTPS
sudo ./deploy/install.sh tu-dominio.com   # o con un dominio ya apuntando al servidor
```

Es idempotente: si algo falla a medio camino (por ejemplo el clásico `authentication required` de Docker Hub al jalar la imagen base — el script ya hace `docker logout` antes de intentar), simplemente vuelve a correrlo.

Con dominio, para activar HTTPS después: `sudo certbot --nginx -d tu-dominio.com` (instala certbot con `sudo apt install certbot python3-certbot-nginx` si no lo tienes).

Cuando subas cambios de código más adelante:

```bash
cd cpp-judge
sudo ./deploy/update.sh   # git pull + reinstala deps + recompila + reinicia el servicio
```

Comandos útiles una vez desplegado:

```bash
sudo systemctl status cpp-judge     # estado del backend
sudo journalctl -u cpp-judge -f     # logs en vivo
sudo systemctl restart cpp-judge    # reiniciar tras cambiar server/.env a mano
```

## Flujo de uso

### Como docente

1. Inicia sesión → **Mis prácticas** muestra tus prácticas y un formulario para crear una nueva (título + descripción).
2. Al crear una práctica, entras a su vista de gestión con dos pestañas:
   - **Ejercicios**: alta (`+ Nuevo ejercicio`), edición y eliminación. El formulario de ejercicio incluye título, descripción, dificultad, el código inicial (editor Monaco) y una lista editable de casos de prueba (cada uno con nombre, entrada, salida esperada y si es oculto).
   - **Alumnos**: lista de quienes se han unido (nombre, número de control, ejercicios completados, intentos totales), con un enlace a **Ver detalle** por alumno: el estado de cada ejercicio y el último código que envió.
3. El enlace para compartir (`http://.../p/<código>`) aparece en la parte superior de la vista de gestión, con un botón de copiar en la lista de prácticas.

### Como alumno

1. Abre el enlace de la práctica (`/p/<código>`).
   - Si ya tienes cuenta y sesión iniciada: un botón te une con un clic.
   - Si no tienes cuenta: un formulario pide solo **nombre** y **número de control** (sin contraseña) y te une de inmediato.
2. Resuelve los ejercicios en orden: edítalos en el editor, usa **Ejecutar casos de ejemplo** para probar, y **Enviar solución** para validar contra todos los casos (incluidos los ocultos) y desbloquear el siguiente.

> El acceso rápido (solo nombre + número de control) no tiene contraseña: para continuar desde otro dispositivo, vuelve a abrir el mismo enlace de la práctica con el mismo número de control. Si ese número de control ya tiene una cuenta con contraseña, la plataforma lo rechaza y pide iniciar sesión normalmente, para que nadie pueda "entrar" con el número de control de otra persona.

## Seguridad

- El código del estudiante nunca corre en el proceso del servidor: siempre se delega a `docker run` con `--network none`, límites de memoria/CPU/pids, `--cap-drop ALL`, `--read-only` y un usuario sin privilegios (ver `server/docker/runner.Dockerfile` y `server/src/execution/dockerRunner.js`).
- Hay timeouts independientes para compilación y ejecución de cada caso de prueba; si se exceden, el contenedor se mata (`docker kill`).
- La salida capturada (stdout/stderr) se trunca a un tamaño máximo para evitar que un programa que imprime sin parar agote memoria del servidor.
- Las contraseñas se guardan con bcrypt; las sesiones usan JWT firmado con `JWT_SECRET` (cámbialo en producción).
- Solo el docente dueño de una práctica puede editarla, gestionar sus ejercicios o ver el roster/progreso de sus alumnos (verificado en cada ruta, no solo en la UI).

## Estructura de la API

Todas las rutas (salvo registro/login/`by-code`) requieren `Authorization: Bearer <token>`.

| Método | Ruta | Rol | Descripción |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | — | Crea una cuenta de alumno (correo, contraseña, nombre, número de control) |
| POST | `/api/auth/login` | — | Inicia sesión |
| GET | `/api/auth/me` | cualquiera | Usuario actual |
| GET | `/api/practices/mine` | cualquiera | Prácticas propias (creadas si es docente, inscritas si es alumno) |
| POST | `/api/practices` | docente | Crea una práctica (genera código único) |
| GET | `/api/practices/by-code/:code` | — | Info pública de una práctica (para la pantalla de unirse) |
| POST | `/api/practices/by-code/:code/join` | — / cualquiera | Une al usuario autenticado, o crea una cuenta ligera (nombre + número de control) y une |
| GET | `/api/practices/:id` | docente dueño | Detalle de gestión: ejercicios + casos de prueba completos |
| PATCH | `/api/practices/:id` | docente dueño | Edita título/descripción |
| GET | `/api/practices/:id/exercises` | inscrito o dueño | Lista de ejercicios con estado, para el alumno |
| GET | `/api/practices/:id/roster` | docente dueño | Lista de alumnos inscritos con progreso |
| GET | `/api/practices/:id/students/:userId` | docente dueño | Detalle por ejercicio de un alumno (estado, intentos, último código) |
| POST | `/api/practices/:practiceId/exercises` | docente dueño | Crea un ejercicio (con sus casos de prueba) |
| PATCH | `/api/exercises/:id` | docente dueño | Edita un ejercicio y reemplaza sus casos de prueba |
| DELETE | `/api/exercises/:id` | docente dueño | Elimina un ejercicio |
| GET | `/api/exercises/:id` | inscrito | Detalle de un ejercicio desbloqueado (código guardado, casos públicos) |
| POST | `/api/exercises/:id/run` | inscrito | Compila y corre solo los casos públicos (no afecta el progreso) |
| POST | `/api/exercises/:id/submit` | inscrito | Compila y corre todos los casos; si pasan todos, marca completado y desbloquea el siguiente |
