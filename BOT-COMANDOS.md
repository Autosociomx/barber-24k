# Bot editor por WhatsApp — 24K Goldn Barber Shop

El dueño (Dorado) edita su página escribiendo como por WhatsApp, sin
programador y sin entrar a ningún panel complicado. Modelo Conecta X:
**la página es gratis; lo que se cobra son $3,000 MXN/año por el acceso
a editarla por WhatsApp con bot.**

## Estado honesto (30 nov 2026)

- **HOY hay un SIMULADOR dentro del panel del dueño** (`panel.html`,
  sección "Editar por WhatsApp (bot)"). El dueño escribe ahí el mensaje
  como lo escribiría por WhatsApp, el bot responde con la **vista previa**
  del cambio y los botones **Confirmar / Cancelar**. Nada cambia sin que
  confirme. Lo confirmado SÍ cambia la página y la base (Supabase o demo
  local).
- **El bot REAL de WhatsApp Business todavía NO está conectado.** Falta:
  número de WhatsApp Business del dueño, verificación de Meta (Business
  Manager), webhook y aprobación. Ver "Qué falta para el bot real" abajo.
- **El bot REAL de Telegram va aparte** (ver `BOT-TELEGRAM.md`): mismo
  flujo (vista previa + Confirmar/Cancelar), sin verificación de Meta.
  Los dos bots usan las mismas tablas (`settings`, `service_prices`) y
  el mismo parser (`parseBotCommand` en `db.js`).

## Comandos (los mismos en el simulador y en el bot real)

El bot entiende español normal, con o sin acentos, con o sin "$". Siempre
responde primero con la vista previa; el cambio se aplica solo al confirmar.

### Cambiar un precio

| Mensaje | Qué cambia |
|---|---|
| `Corte $200` | Corte de pelo: $180 → $200 |
| `Corte DELUXE $300` | Corte DELUXE: $255 → $300 |
| `Corte y barba $250` | Corte y barba: $230 → $250 |
| `Corte y barba DELUXE $350` | Corte y barba DELUXE: $320 → $350 |
| `Corte niño $150` | Corte niño: $180 → $150 |
| `Cejas $50` | Alineado de cejas: $40 → $50 |
| `Toalla $30` | Toalla caliente y masaje: $25 → $30 |
| `Pigmento $30` | Aplicación de pigmento: $25 → $30 |
| `Diseño $30` | Diseño o greca: pasa de rango $20–$50 a precio fijo $30 |

Precios aceptados: de $10 a $2,000 MXN. Si el dueño escribe un precio
fuera de ese rango, el bot pregunta de nuevo en vez de aplicarlo.

### Poner o quitar una promo

| Mensaje | Qué cambia |
|---|---|
| `Promo: 2x1 en corte los martes` | Activa esa promo; se ve en el héroe de la página del cliente |
| `Promo 10% en barba este fin de semana` | Igual, con el texto que escriba el dueño |
| `Corte 2x1` | También se entiende como promo (sin escribir la palabra "promo") |
| `Quita la promo` | Quita la promo activa; la página ya no muestra promo |

Sin promo activa, el héroe **no muestra nada**: nunca se inventa una promo.

### Cambiar horarios

| Mensaje | Qué cambia |
|---|---|
| `Horario sábado hasta las 6` | El sábado cierra a las 18:00 (antes 17:00) |
| `Horario sábado hasta las 18:00` | Igual, con hora exacta |
| `Horario lunes a viernes abre a las 9` | Entre semana abre a las 09:00 |
| `Horario lunes a viernes hasta las 8` | Entre semana cierra a las 20:00 |

Reglas: "hasta las 6" = 18:00, "hasta las 2" = 14:00, "hasta las 12"
= 12:00. Las citas **ya agendadas** después de la nueva hora de cierre
no se mueven ni se cancelan; solo ya no se puede reservar más tarde.
El domingo está cerrado: para abrirlo hay que dar apertura y cierre
("Domingo de 10 a 5").

### Activar o desactivar un servicio

| Mensaje | Qué cambia |
|---|---|
| `Desactiva corte niño` | Corte niño ya no se ve en la página ni se puede reservar |
| `Activa corte niño` | Vuelve a estar activo |

### Cambiar el WhatsApp de citas

| Mensaje | Qué cambia |
|---|---|
| `WhatsApp 311 123 4567` | El WhatsApp de citas de toda la página pasa a ese número |

El número debe tener 10 dígitos. Cambia el botón de WhatsApp, el pie
de la página y el enlace de confirmación de la cita.

### Lo que el bot NO entiende (todavía)

Si el mensaje no coincide con ningún comando, el bot responde con los
ejemplos. Todavía NO entiende: cambiar el nombre de un barbero, agregar
un barbero nuevo, cambiar la foto de la fachada, cambiar la dirección,
ni mover citas ya agendadas. Esos cambios se hacen en el panel directo
o se piden aparte.

## Editor directo (respaldo, en el mismo panel)

Debajo del simulador, el panel tiene el editor directo: tabla de los 9
servicios con precio y casilla Activo (botón "Guardar precios" y
"Restablecer precios originales"), promo con su casilla de activa,
WhatsApp de citas y horarios (mañana/tarde entre semana, sábado).
Es lo mismo que hace el bot, sin chat.

## Dónde se guarda cada cambio

- `service_prices` (Supabase): precio y activo por servicio.
- `settings` (Supabase): `promo_text`, `promo_active`, `whatsapp_citas`,
  `hours_weekday`, `hours_sat`, `hours_sun`.
- Sin Supabase conectado (modo demo local), los cambios se guardan en
  el navegador del dueño (`localStorage`) y solo se ven ahí. Para que
  los vea el cliente en su celular, la base en la nube tiene que estar
  conectada (ver README-DEPLOY.md, Paso 1).

## Qué falta para el bot REAL de WhatsApp

1. **Número de WhatsApp Business del dueño** (puede ser el mismo
   311-136-4934 si se pasa a Business, o uno nuevo). Solo el dueño puede
   hacerlo desde su teléfono.
2. **Verificación de Meta**: cuenta en Meta Business Manager verificada
   (la verificación de empresa puede tardar días y pedir documentos del
   negocio).
3. **Webhook**: un endpoint que reciba los mensajes (Netlify Function
   con el mismo parser de `db.js`) y responda con la vista previa y los
   botones Confirmar / Cancelar.
4. **Aprobación del dueño** para que el bot conteste en su número y para
   el cobro de $3,000 MXN/año por el acceso de edición.

Mientras eso no esté, el simulador del panel + el bot real de Telegram
(BOT-TELEGRAM.md) son el camino: el dueño ya puede cambiar precios,
promo, horarios y WhatsApp hoy mismo, desde el panel.
