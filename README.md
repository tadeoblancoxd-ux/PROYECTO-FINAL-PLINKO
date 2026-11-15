# Qué es

Plinko es ese juego donde una bola cae entre filas de clavos, rebota para un lado o para el otro y termina en un casillero con un multiplicador. Algunos premian poco, otros pagan hasta 33 veces lo apostado.

Esta versión tiene cuentas de usuario, saldo propio y un ranking global para ver quién la juntó en pala. Todo con monedas virtuales: acá no se pierde ni se gana plata real.

Características
Cuenta propia. Te registrás con usuario y contraseña, sin mails ni vueltas.
Tablero de 12 filas. 13 casilleros con multiplicadores de x0,3 a x33.
Apuesta a tu manera. Elegís el monto o usás ½, 2× y Máx. Podés lanzar varias bolas seguidas.
Bono cada 3 minutos. Reclamás 100 monedas gratis, así nunca te quedás sin juego.
Ranking top 10. Los jugadores con más saldo, con tu fila resaltada.
Historial. Tus últimas jugadas, con lo que ganaste o perdiste en cada una.
Hecho para el celular. Se juega cómodo en vertical, y también en la compu.
Cómo se juega
Creá tu cuenta y arrancás con 1000 monedas.
Elegí cuánto apostar y tirá la bola.
Mirá dónde cae. El casillero define el multiplicador que se aplica a tu apuesta.
Si te quedás corto, reclamá el bono y volvé a la carga.
Las probabilidades

En cada clavo la bola va 50% a la izquierda y 50% a la derecha. Después de 12 clavos, la mayoría termina en el centro y muy pocas llegan a los extremos: es una campana de Gauss en acción.

x33   ▏ 0,02%   (cada extremo)
x11   ▏ 0,29%
x4    █ 1,6%
x2    █████ 5,4%
x1,1  ████████████ 12,1%
x0,6  ███████████████████ 19,3%
x0,3  ███████████████████████ 22,6%   (centro)

Los premios grandes existen pero son raros. Los multiplicadores están calibrados para que, a la larga, se recupere cerca del 99% de lo apostado (retorno esperado de ~0,99), igual que en un Plinko de verdad.

Juego limpio

Ni la bola ni el saldo se manejan desde el navegador, así que no se puede hacer trampa:

El resultado de cada tirada lo decide el servidor. La página solo anima lo que ya se sorteó.
El saldo está protegido. Nadie puede editarlo a mano, ni gastar más de lo que tiene aunque apriete "Jugar" mil veces seguidas.
El bono usa la hora del servidor. Cambiar el reloj de tu compu o celular no sirve de nada.
Hecho con
	
Front-end	HTML, CSS y JavaScript puro, con el tablero dibujado en canvas
Base de datos y login	Supabase (PostgreSQL + Auth)
Publicación	GitHub Pages
Sobre el proyecto

Proyecto final escolar: un sitio web conectado a una base de datos online, desarrollado con ayuda de IA. Todo el dinero del juego es ficticio y no tiene ningún valor real.

https://tadeoblancoxd-ux.github.io/PROYECTO-FINAL-PLINKO/
