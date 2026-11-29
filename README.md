# 🎯 Plinko

Juego de Plinko online con cuentas de usuario, saldo propio, ranking global y tienda de personalización, conectado a una base de datos en la nube con Supabase.

> ⚠️ **Proyecto educativo.** Todo el dinero del juego es ficticio y no tiene ningún valor real.

🎮 **Jugar:** https://tadeoblancoxd-ux.github.io/PROYECTO-FINAL-PLINKO/

---

## 📖 Sobre el proyecto

Este es el proyecto final de la materia: un sitio web conectado a una base de datos online, desarrollado con ayuda de IA. La idea es recrear el clásico Plinko, donde una bola cae entre filas de clavos, rebota hacia un lado o hacia el otro y termina en un casillero con un multiplicador, y usar la base de datos para guardar todo lo importante: usuarios, saldos, historial, ranking y compras de la tienda.

## ✨ Características

- **Cuenta propia:** registro con usuario y contraseña, sin mails.
- **Tablero de 12 filas** con 13 casilleros y multiplicadores de x0,3 a x33.
- **Apuesta a tu manera:** elegís el monto o usás ½, 2× y Máx. Podés lanzar varias bolas seguidas.
- **Bono cada 3 minutos:** 100 monedas gratis para que nunca te quedes sin jugar.
- **Ranking top 10** de los jugadores con más saldo, con tu fila resaltada.
- **Historial** de tus últimas jugadas, con lo que ganaste o perdiste en cada una.
- **🛒 Tienda:** gastá tus monedas en fondos y bolas de distintos colores. Lo que comprás queda guardado en tu cuenta y lo ves desde cualquier dispositivo.
- **Pensado para el celular:** se juega cómodo en vertical y también en la compu.

## 🕹️ Cómo se juega

1. Creá tu cuenta y arrancás con **1000 monedas**.
2. Elegí cuánto apostar y tirá la bola.
3. Mirá dónde cae: el casillero define el multiplicador que se aplica a tu apuesta.
4. Si te quedás corto, reclamá el bono y volvé a la carga.
5. Con tus ganancias, pasá por la tienda y personalizá tu tablero y tu bola.

## 🛒 Tienda

Hay **6 fondos** y **6 bolas**, con precios desde gratis hasta 3000 monedas.

| Fondos | Precio | Bolas | Precio |
|---|---|---|---|
| Clásico | Gratis | Dorada | Gratis |
| Esmeralda | 250 | Lima | 200 |
| Océano | 500 | Cian | 450 |
| Carbón | 900 | Roja | 800 |
| Atardecer | 1500 | Violeta | 1400 |
| Neón | 3000 | Blanca | 2500 |

Podés tener un fondo y una bola equipados a la vez. Lo equipado se guarda en tu perfil.

## 📊 Las probabilidades

En cada clavo la bola va 50% a la izquierda y 50% a la derecha. Después de 12 clavos, la mayoría termina en el centro y muy pocas llegan a los extremos: es una campana de Gauss en acción.

| Multiplicador | Probabilidad |
|---|---|
| x33 | 0,02% (cada extremo) |
| x11 | 0,29% |
| x4 | 1,6% |
| x2 | 5,4% |
| x1,1 | 12,1% |
| x0,6 | 19,3% |
| x0,3 | 22,6% (centro) |

Los multiplicadores están calibrados para que, a la larga, se recupere cerca del 99% de lo apostado (retorno esperado de ~0,99), igual que en un Plinko de verdad.

## 🔒 Juego limpio

Ni la bola ni el saldo se manejan desde el navegador, así que no se puede hacer trampa:

- **El resultado de cada tirada lo decide el servidor.** La página solo anima lo que ya se sorteó.
- **El saldo está protegido.** Nadie puede editarlo a mano ni gastar más de lo que tiene.
- **Las compras de la tienda se validan en el servidor:** se verifica el saldo, se descuenta y se registra el ítem en una sola operación.
- **El bono usa la hora del servidor.** Cambiar el reloj de tu compu o celular no sirve de nada.
- **Seguridad por usuario (RLS):** cada jugador solo puede ver sus propios datos.

## 🗄️ Base de datos (Supabase)

| Tabla | Para qué sirve |
|---|---|
| `perfiles` | Usuario, saldo, último bono reclamado y los ítems equipados |
| `items` | Catálogo de la tienda (fondos y bolas, con su precio y estilo) |
| `user_items` | Qué ítems compró cada usuario |

Además se usan funciones del servidor (`comprar_item`, `equipar_item`) para que las operaciones sensibles no se puedan manipular desde el navegador, y autenticación de Supabase para el login.

## 🛠️ Tecnologías

| Parte | Tecnología |
|---|---|
| Front-end | HTML, CSS y JavaScript puro, con el tablero dibujado en `canvas` |
| Base de datos y login | Supabase (PostgreSQL + Auth) |
| Publicación | GitHub Pages |
| Desarrollo | Con ayuda de IA |

## 📁 Estructura del proyecto

```
├── index.html     # Página principal
├── css/           # Estilos
├── js/            # Lógica del juego, login, ranking y tienda
├── supabase/      # Scripts SQL de la base de datos
└── serve.ps1      # Script para levantar el sitio en local
```

---

*Proyecto con fines educativos. Sin dinero real.*
