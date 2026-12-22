# Forja · negro y dorado

Forja es el entrenador de bolsillo de Jose Manuel: qué toca hoy, con qué peso, cuánto descansar,
cuándo bate un récord y cómo cambia su cuerpo. Estética de gimnasio premium: negro casi puro,
blanco cálido y un dorado champán plano que solo marca lo que importa.

## Principios

- **El dorado es señal, no decoración.** Ocupa como mucho un 5–8 % de la pantalla: el botón
  principal, la serie activa, los récords, el progreso. Dorado plano (`--gold`), nunca degradados
  metálicos, brillos ni biseles.
  Dos excepciones, siempre de un instante: el aviso de fin de descanso, que llena la pantalla en dorado para verse
  desde el banco, y el destello al empezar un intervalo.
- **Una cifra protagonista por bloque.** Kg, reps, tiempos y porcentajes en Barlow Condensed
  grande (`.readout`), con la unidad pequeña en gris al lado.
- **Jerarquía por tipografía y espacio.** Pocas tarjetas, separadores de 1 px (`border-line`,
  `divide-line`). Nunca una caja dentro de otra caja.
- **Mayúsculas solo en etiquetas cortas y títulos**: `.spec` (etiqueta condensada con tracking),
  títulos de página y nombres de ejercicio en cabecera. El texto corrido va en frase normal.
- **Sin verde.** Bien = dorado; completado/neutral = acero (`--ok`); atención = naranja
  (`--warn`); error = rojo apagado (`--danger`).
- **Hecho para el gimnasio:** objetivos táctiles ≥ 44 px (48 en la sesión), cifras legibles a un
  brazo de distancia, una acción principal por pantalla, todo funciona sin conexión.
- **Datos honestos.** Nada inventado: si falta un dato se dice («sin datos todavía») y se explica
  cómo conseguirlo. Ningún número sin su fecha o su base de cálculo a mano.
- **Texto entero.** 320 px de ancho funcionan; los nombres se parten en dos líneas.

## Marca

- **Símbolo**: tres láminas de metal que suben, cada una más caliente que la de abajo (`#8c7140`, `#c9a55c`,
  `#f0dcab`), y que leídas juntas son una F. Siempre sobre negro, sin caja, borde ni sombra.
- **Logotipo**: «FORJA» dibujada a mano con los mismos cortes en diagonal, no es una fuente. Blanco cálido.
- `components/brand/Brand.tsx`: `BrandMark`, `Wordmark`, `BrandHero` (entrada y carga) y `BrandRow` (cabecera de Hoy).
  Al cargar, las láminas laten por turnos: hacen de indicador.
- Iconos, insignia de notificación y pantallas de arranque de iOS salen de `scripts/make_icons.py`, con las mismas
  coordenadas: si cambia el dibujo, se cambian los dos.

## Tokens (`src/styles/globals.css`)

| Token / clase Tailwind                   | Valor                             | Uso                             |
| ---------------------------------------- | --------------------------------- | ------------------------------- |
| `bg-canvas` (`--bg`)                     | `#0a0a0a`                         | Fondo                           |
| `bg-panel` / `bg-panel-2` / `-3`         | `#121212` / `#1a1a1a` / `#242424` | Tarjetas, controles, pulsado    |
| `border-line` / `border-line-strong`     | `#24221f` / `#3a3732`             | Filetes de 1 px                 |
| `text-ink` / `text-ink-2` / `text-muted` | `#f3f0e8` / `#c9c3b6` / `#8f8a80` | Texto                           |
| `text-gold` `bg-gold` (= `signal`)       | `#c9a55c`                         | Señal dorada                    |
| `text-gold-light` / `gold-dark`          | `#e4c98f` / `#8c7140`             | Cifra destacada / filete dorado |
| `bg-signal-soft`                         | dorado 12 %                       | Fondo de la fila activa         |
| `text-ok` / `text-warn` / `text-danger`  | acero / naranja / rojo            | Estados                         |

Radios pequeños: 6 px controles, 8 px botones y bloques, 10 px tarjetas (`.card`).

## Tipografía

- Títulos, etiquetas y cifras: **Barlow Condensed** 500–700 (`font-display`, `.readout`, `.spec`).
- Texto: **Inter** variable (`font-sans`). Campos a 16 px en móvil (iOS no hace zoom).

## Piezas

- `components/ui`: `Button` (primary = dorado), `Card`, `Sheet` (hoja inferior), `Field`/`Input`/
  `Select`/`Textarea`, `Toast` (`useToast`), `primitives` (`Badge`, `Segmented`, `Chip`, `Row`,
  `EmptyState`, `Skeleton`, `SectionTitle`, `Divider`, `Switch`, `ToggleRow`).
- `components/kpi`: `Kpi` + `Delta`, `Meter` (barra fina con objetivo y franja), `Ticks` (un trazo
  por día), `Steps`, `Spark`.
- `components/charts/LineChart`: serie temporal con lectura al tocar, objetivo discontinuo y serie
  de comparación.
- `components/layout`: `PageHeader` (título grande en mayúsculas), `AppShell`, `TabBar`.

## Patrones

- Cabecera de página: `PageHeader large` con una etiqueta `.spec` dorada encima cuando ayuda.
- Bloque de datos: `.spec` arriba, cifra `.readout` grande, una línea gris que explica, y si ayuda
  un `Meter`/`Spark`/`LineChart`.
- Listas: filas de 52 px separadas por `divide-line`, sin tarjeta por fila.
- Medalla: un disco de pesas con su cifra (`rewards/Plate.tsx`); hierro, acero y cuatro dorados según el escalón. La que
  falta por ganar, solo el contorno a trazos con lo que falta.
- Entreno al reloj: pantalla completa negra, anillo con la cuenta y nombre del ejercicio legible a dos metros.
- Hoja inferior para crear y editar; botón principal dorado en el pie (`footer`).

## Movimiento

El movimiento nunca mueve la maquetación. Tiempos y curvas en `globals.css`.

- **Cambio de pantalla**: transición de vista nativa (`app/navigation.ts`, opción `viewTransition` del router). Las
  pestañas se funden, entrar en una pantalla la desliza desde la derecha y volver la devuelve (`<html data-nav>`);
  el gesto de atrás de iOS ya trae la suya y no se repite (`data-nav-native`). La pantalla que llega no anima
  además sus tarjetas (`data-arriving`). Sin soporte, cambio directo.
- **Hojas**: curva de iOS, se arrastran para cerrar y siguen la velocidad del dedo (`ui/sheetMotion.ts`).
- **Barra inferior**: la línea dorada viaja entre pestañas y se queda en la última en las pantallas interiores (`useTab`).
- **Datos**: las barras crecen, los trazos se descubren de izquierda a derecha; nunca se mueve la maquetación.
- **Aviso de carga**: una línea fina (`NavProgress`) solo si el código de la pantalla tarda.
- **Golpes**: récord, medalla y subida de nivel sueltan chispas (`components/fx/Sparks.tsx`, lienzo que se apaga solo) y
  suenan como un martillo. Nunca paran el uso: la serie siguiente se puede registrar a través.
- `prefers-reduced-motion` lo apaga todo (comprobado: ninguna animación en curso al navegar).
