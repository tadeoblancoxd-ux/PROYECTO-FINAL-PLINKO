# Plinko (dinero ficticio) - Proyecto escolar

Juego tipo Plinko hecho con HTML, CSS y JavaScript puro (ES modules) + Supabase (Auth y Postgres). El sorteo de cada jugada y el control del bono se hacen en el servidor (funciones de Postgres), no en el navegador.

## Archivos del proyecto

- `index.html`: estructura de la página (login/registro y vista del juego: tablero, controles, historial y ranking).
- `css/style.css`: estilos mobile-first, tema oscuro y layout responsive (celular en vertical y escritorio).
- `js/config.js`: constantes `SUPABASE_URL` y `SUPABASE_ANON_KEY` que tenés que completar con los datos de tu proyecto.
- `js/app.js`: lógica del front: autenticación (usuario -> email ficticio), carga de perfil y multiplicadores desde la base, llamadas a las funciones RPC, animación del tablero/canvas siguiendo el camino devuelto por el servidor, bono con cuenta regresiva sincronizada, historial y leaderboard.
- `supabase/schema.sql`: script completo de base de datos (tablas `perfiles`, `multiplicadores`, `jugadas`, trigger de alta de perfil, funciones `jugar_plinko`, `reclamar_bono`, `segundos_para_reclamar`, `obtener_leaderboard`, permisos y políticas RLS).
- `README.md`: este archivo con los pasos para correrlo.

## Pasos para hacerlo funcionar

### 1) Crear el proyecto y pegar el schema en Supabase

1. Entrá a [supabase.com](https://supabase.com), creá una cuenta (si no tenés) y un proyecto nuevo.
2. En el panel del proyecto, andá a **Authentication -> Providers -> Email** y desactivá **"Confirm email"** (así el registro con usuario/contraseña funciona directo, sin verificación de correo, usando el truco `usuario@plinko-app.com`).
3. Andá a **SQL Editor**, creá una query nueva, pegá todo el contenido de `supabase/schema.sql` y ejecutalo (Run). Esto crea las tablas, inserta los multiplicadores, define el trigger, las funciones y las políticas de seguridad (RLS).

### 2) Completar `js/config.js`

1. En Supabase, andá a **Project Settings -> API**.
2. Copiá la **Project URL** y la clave **anon public**.
3. Abrí `js/config.js` y reemplazá los valores:

```js
export const SUPABASE_URL = "https://TU-PROYECTO.supabase.co";
export const SUPABASE_ANON_KEY = "TU_ANON_KEY";
```

> La clave `anon` es pública (el front la usa). La seguridad del saldo y las jugadas depende de RLS y de las funciones en la base, no de ocultar esta clave.

### 3) Subirlo a GitHub y activar GitHub Pages

1. Creá un repositorio nuevo en GitHub y subí todos los archivos del proyecto (manteniendo la estructura de carpetas `css/`, `js/`, `supabase/`).
   - Podés hacerlo desde la web ("Upload files") o con Git:
     ```bash
     git init
     git add .
     git commit -m "Plinko escolar"
     git branch -M main
     git remote add origin https://github.com/TU-USUARIO/TU-REPO.git
     git push -u origin main
     ```
2. En el repositorio, andá a **Settings -> Pages**.
3. En **Build and deployment -> Source** elegí **Deploy from a branch**.
4. Seleccioná la rama `main` y la carpeta `/ (root)` y guardá.
5. Esperá unos instantes: GitHub te va a mostrar la URL pública (por ejemplo `https://tu-usuario.github.io/tu-repo/`). Abrila para probar el juego.

## Notas

- Es dinero ficticio, proyecto escolar sin valor real.
- Para cambiar los multiplicadores no hace falta tocar el código: se editan en la tabla `multiplicadores` de la base de datos.
- Si probás en local, abrí el proyecto con un servidor estático (por ejemplo la extensión "Live Server" de VS Code), ya que los módulos ES no funcionan bien abriendo el HTML directo con `file://`. En GitHub Pages funciona sin cambios.