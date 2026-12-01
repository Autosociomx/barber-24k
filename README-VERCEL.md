# Barber Shop 24K — Paquete Vercel (PILOTO EN HÍBRIDO)

Página de reservas en vivo de **24K Goldn Barber Shop** (Tepic), con base
Supabase ya conectada. Opción votada por Miguel el 30 nov 2026 (Vercel
Hobby) porque Netlify Free se quedó sin créditos hasta el 13 dic 2026.

**Estado: PILOTO EN HÍBRIDO junto a Goldie, no sustituto** (Parlamento
Sesión 27, 1 dic 2026; voto de Miguel: "corrígelo y hazlo funcionar para
entregarlo hoy"). La página nueva y Goldie conviven: Goldie sigue
recibiendo las citas viejas y los clientes que ya lo usan; la página
nueva atiende a los clientes nuevos que llegan por Instagram y WhatsApp.
**No apagar Goldie hoy.** Se apaga solo cuando la página tenga: (a)
confirmación automática al cliente, (b) recordatorio automático,
(c) anticipo/depósito, (d) una semana real sin doble reserva. Hoy tiene
cero de las cuatro: por eso es piloto.

## Qué hay aquí

- `index.html` — página del cliente: dirección y teléfono reales
  (Cam. Viejo a los Metates, Lomas de Cortes, Tepic; tel. 311-136-4934
  como **Teléfono**, NO como WhatsApp — el botón de WhatsApp dice
  "por confirmar"), 9 servicios con precios reales (HeyGoldie, 30 nov
  2026), galería de Instagram, cursos ("inscripciones abiertas" por
  confirmar), 5 barberos con foto (Néstor, Erick, Abrahm Martínez,
  Dafnne, Jonathan Shavez — sin apellidos inventados; Dorado es el
  dueño, NO barbero), reserva por barbero con bloqueo por hora, promo
  cuando hay una activa. Sin enlace al panel en el pie: el panel es
  solo su link aparte (1 dic 2026).
- `panel.html` — panel del dueño (enlace aparte, no se comparte con
  clientes; lleva `noindex, nofollow`): **puerta de PIN** (1 dic 2026:
  PIN por defecto 123456; al entrar, el panel pide crear el PIN propio
  de 6 dígitos en automático; la sesión queda guardada en cada aparato,
  computadora y celular; hay Cambiar PIN y Cerrar sesión; el PIN vive
  como hash en settings.panel_pin_hash, RPC cambiar_pin, sección 10),
  reservas por barbero y día con botón Aprobar por cita (la confirmada
  sigue bloqueando su hora), zona EN VIVO "Agendando...", editor directo
  de precios, promo, WhatsApp y horarios (con domingo), y sección
  Clientes (CRM) con segmentos y recordatorios/ofertas por WhatsApp.
  Sin chat simulado (quitado 1 dic 2026) y sin la caja de advertencia
  (quitada 1 dic 2026, la puerta de PIN la sustituye).
- `db.js` — habla con Supabase por **RPC validadas** (Sesión 27,
  sección 8 y sección 9 del schema): reservar, confirmar, cancelar,
  listar, clientes del CRM y cambiar precios ya no son inserts/updates
  directos. Sin config, modo demo local.
- `supabase-config.js` — **YA LLENO** con la URL y la anon key pública
  del proyecto `barber-24k` (ref ddkbogcwsaeulmvayywx). La anon key es
  pública por diseño. NUNCA poner aquí la service_role key.
- `api/telegram-bot.js` — webhook del bot de Telegram (Vercel Serverless
  Function, Node, sin dependencias). Vive en `/api/telegram-bot`. La
  promo se guarda con `promo_active` (la clave que lee la página) y
  `/horario` cambia el horario real (`hours_weekday`/`hours_sat`).
- `supabase-schema.sql` — las 5 tablas + RLS + GRANTs (ejecutado en
  Supabase el 30 nov 2026) + **sección 8: 7 funciones RPC y
  endurecimiento** + **sección 9: confirmar_cita y clientes_crm**
  (1 dic 2026). Cada sección se ejecuta sola en el SQL Editor (ver
  "Despliegue", paso 2). Sin la sección que le toca, las reservas por
  RPC fallan (a propósito, no hay fallback silencioso al insert
  directo).
- `assets/` — fachada + fotos reales de los 5 barberos.
- `BOT-TELEGRAM.md` — pasos para crear el bot en BotFather y activarlo.

## Despliegue (Vercel)

1. Crear el proyecto en Vercel con esta carpeta (import desde GitHub o
   `vercel` CLI) con el nombre `barber-24k`, cuenta
   **autosociomx@gmail.com** (la cuenta vieja de Vercel ya no existe).
2. **Ejecutar la sección 8 del schema en Supabase** (SQL Editor,
   proyecto `barber-24k`): pegar SOLO la sección 8 y ejecutar. Verificar
   que las 7 funciones existen (Database → Functions: `huecos_ocupados`,
   `reservar_cita`, `cancelar_cita`, `listar_reservas_panel`,
   `actualizar_precio`, `guardar_ajuste`, `borrar_ajuste`). Y verificar
   con curl que leer barberos sigue en HTTP 200:
   `curl -s -o /dev/null -w "%{http_code}" "https://ddkbogcwsaeulmvayywx.supabase.co/rest/v1/barbers?select=id,name&apikey=<ANON-KEY>" -H "Authorization: Bearer <ANON-KEY>"` (debe dar 200).
   La anon key está en `supabase-config.js`.
   **Estado verificado 1 dic 2026 12:16: la sección 8 SÍ está aplicada**
   en el proyecto real (6/6 pruebas con curl: reserva, huecos,
   cancelación y bloqueo de lectura directa). La sección 9 se aplica
   igual: pegar SOLO la sección 9 en el SQL Editor y ejecutar.
3. Poner el **dominio final** en `index.html`: buscar `__DOMINIO__` en
   la etiqueta `og:image` y reemplazarlo por el dominio real de Vercel
   (p. ej. `https://barber-24k.vercel.app`). Sin esto, la miniatura de
   la página no se ve al compartirla por WhatsApp.
4. Variables de entorno en Vercel (Settings → Environment Variables,
   Production):
   - `SUPABASE_URL` = https://ddkbogcwsaeulmvayywx.supabase.co
   - `SUPABASE_ANON_KEY` = la anon key del proyecto (la misma de
     `supabase-config.js`)
   - `TELEGRAM_BOT_TOKEN` = token de BotFather (cuando el dueño cree el bot)
   - `TELEGRAM_OWNER_CHAT_ID` = chat id del dueño (el bot lo dice en
     `/start` si no está puesto)
5. Activar el webhook de Telegram con la URL final:
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<tu-dominio>/api/telegram-bot`
   (PENDIENTE: el secreto del webhook — ver "Qué sigue abierto").
6. El panel del dueño es `<dominio>/panel.html` — enlace aparte, no va en
   la página del cliente. **Pasarlo SOLO a Dorado por WhatsApp privado.**

## OJO — plan Hobby

Vercel Hobby es gratis pero su uso es **personal no comercial**. Esta
página es el piloto/demo de la barbería. Si se vuelve el sitio en vivo
del negocio que cobra, el plan correcto es Pro (**$20 USD/mes**). La base
Supabase no cambia: es el mismo proyecto `barber-24k` (plan Free).

## Rutina escrita para Dorado (el dueño) — piloto híbrido

Mientras la página y Goldie conviven, Dorado hace esto todos los días:

1. **Aprobar cada cita en el panel y confirmarla por WhatsApp**: cuando
   llega una reserva nueva en el panel (o en Goldie), Dorado toca
   **Aprobar** en esa cita y luego **Avisar por WhatsApp** (el mensaje
   ya va escrito con nombre, barbero, día y hora). La página todavía
   NO confirma sola.
2. **Recordatorio la noche anterior**: la noche antes, Dorado manda el
   recordatorio por WhatsApp a cada cliente del día siguiente (desde la
   sección Clientes del panel: botón **Recordar por WhatsApp**; y a los
   que llevan 30+ días sin venir, **Enviar oferta** desde el segmento).
   La página todavía NO recuerda sola.
3. **Revisar Goldie Y el panel en horas pico** (10:00–12:00 y 16:00–20:00):
   las dos agendas no se sincronizan entre sí. Si un cliente reserva en
   Goldie y otro en la página a la misma hora con el mismo barbero, hay
   doble reserva: el primero que avisa gana y al otro se le ofrece otra
   hora. Revisar las dos antes de confirmar.
4. **El panel es solo para él**: el enlace del panel NO se comparte en
   público ni en el grupo de la barbería. Solo Dorado, por WhatsApp
   privado. Si alguien más lo tiene, avisar para cambiar el enlace.
5. **Precios y promos por Telegram**: cuando el bot esté conectado,
   Dorado cambia precios y promos escribiendo en Telegram ("Corte $200",
   "/promo 2x1 en corte los martes") y confirma con el botón. Nada
   cambia sin tocar Confirmar.

## Seguridad — estado honesto (Sesión 27)

Qué cerró la sección 8 (RPC validadas):
- Nadie puede leer la tabla entera de reservas con la anon key (nombres
  y teléfonos ya no se descargan con un SELECT).
- Nadie puede reescribir ni borrar citas con un update/insert directo;
  cancelar solo cambia el status, por RPC.
- Nadie puede reservar con precio, duración o día inventados: precio y
  duración los pone el servidor; la RPC valida barbero activo, día
  dentro de 30 días, hora en el horario real y solape por rangos con
  candado por barbero/día.
- Nadie puede cambiar precios fuera de $10–$2,000 ni claves libres en
  settings; la promo solo por `promo_active`.

Qué SIGUE ABIERTO (piloto con el panel en revisión):
- **El panel tiene PIN, pero es una puerta blanda, no un login real.**
  El PIN por defecto es 123456 y el panel obliga a cambiarlo en la
  primera entrada. La sesión queda guardada por aparato. Límite: el
  hash se lee por la misma vía que los ajustes (anon), así que un PIN
  de 6 dígitos se puede adivinar por fuerza bruta si alguien consigue
  el enlace. Por eso el enlace sigue siendo solo para Dorado, por
  WhatsApp privado. El login con correo y clave (Supabase Auth) es el
  siguiente paso.
- Las RPC las puede llamar cualquiera con la anon key dentro de su
  validación: cancelar una cita conociendo su id, listar el panel,
  cambiar un precio dentro del rango. No se puede leer la tabla entera
  ni reescribir columnas.
- **Sin CAPTCHA** en el formulario: un script podría llenar huecos con
  reservas válidas. Vigilar la tabla y borrar reservas falsas a mano.
- **Sin secreto del webhook de Telegram** (`secret_token`): no crear el
  bot hasta tenerlo implementado.
- Sin confirmación automática al cliente, sin recordatorio automático,
  sin anticipo, sin sincronización con Goldie (ver "Rutina" y "piloto
  híbrido" arriba).

## Qué queda para después (según la síntesis de la Sesión 27)

- **Autenticación del dueño** (Supabase Auth) en el panel + clave
  real, para que el enlace no sea la única protección (el PIN rápido
  quedó implementado 1 dic 2026; Auth es la versión fuerte).
- **CAPTCHA** en el formulario de reserva.
- **Secreto del webhook** de Telegram (`secret_token`) + verificación
  de origen en `api/telegram-bot.js`.
- **Confirmación automática al cliente** (WhatsApp/Messenger) al
  reservar y **recordatorio automático** la noche anterior.
- **Anticipo/depósito** (Goldie ya lo tiene en sus planes de pago).
- **Sincronización con Goldie** (o apagar Goldie cuando se cumplan los
  4 criterios del piloto: confirmación automática, recordatorio,
  anticipo y una semana sin doble reserva).
- **WhatsApp Business real** (número del dueño + verificación de Meta +
  webhook) para que el botón de WhatsApp deje de decir "por confirmar".
- **Confirmar con Dorado** (pendientes de la Sesión 27): ¿311-136-4934
  recibe WhatsApp? ¿La pausa lun–vie 14:00–16:00 es real? ¿311 504 6721
  sigue siendo de ellos? ¿Apellidos de Néstor, Erick y Dafnne? ¿El
  curso sigue abierto, precio y duración? ¿Piden anticipo? ¿El detalle
  DELUXE está bien? ¿Goldie se queda para citas viejas y se revisa a
  diario, o se apaga?
