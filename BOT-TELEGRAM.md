# Bot editor de 24K por Telegram — real, listo para conectar

El dueño (Dorado) cambia precios, promociones y horario escribiendo en
Telegram, como por WhatsApp. El bot muestra la vista previa y solo aplica
el cambio si Dorado toca **Confirmar**. Nada cambia sin confirmación.

> ⚠️ El token NUNCA va en archivos del paquete, ni en el chat, ni en
> capturas. Solo como variable de entorno en Vercel (paso 3).
>
> ⚠️ PENDIENTE — secreto del webhook: el webhook todavía no verifica
> el `secret_token` de Telegram (Sesión 27, 1 dic 2026). No crear el bot
> hasta tener el secreto implementado en `api/telegram-bot.js`; si no,
> cualquiera que adivine la URL podría mandar mensajes falsos al bot.
> El bot sí verifica que el mensaje venga del chat del dueño, pero la
> verificación de origen del webhook es el siguiente paso.

## Qué hace el bot

- `/start` y `/ayuda` — lista de comandos con ejemplos.
- `/precios` — los 9 precios actuales, leídos de Supabase.
- `Corte $200` o `/precio Corte 200` — vista previa
  `Corte de pelo: $180 → $200` con botones Confirmar / Cancelar.
- `/promo 2x1 en corte los martes` — vista previa + confirmar. La promo
  se guarda con la clave `promo_active`, la misma que lee la página
  (defecto `promo_activa` corregido, Sesión 27).
- `/sinpromo` — quita la promoción activa (vista previa + confirmar).
- `/horario sábado hasta las 6` — cambia el cierre real del sábado a las
  18:00 (clave `hours_sat`, la que lee la página). También funciona
  `lunes a viernes abre a las 9` (mueve la apertura en `hours_weekday`).
  Si el bot no entiende el día o la hora (o es domingo, que está
  cerrado), guarda el texto como nota (`horario_nota`) y avisa que el
  horario se cambia desde el panel del dueño.
- Cualquier texto que no entienda: responde con `/ayuda` y **no cambia nada**.
- Solo responde al chat del dueño (`TELEGRAM_OWNER_CHAT_ID`). A nadie más
  le contesta ni le aplica cambios.
- El cambio pendiente vive en Supabase (`settings`, clave
  `pending_telegram_<chatId>`), así que sobrevive aunque la función se
  apague entre mensajes. Se borra al confirmar o al cancelar.

Precios reales de partida (HeyGoldie, 30 nov 2026): Corte $180, Corte
DELUXE $255, Corte y barba $230, Corte y barba DELUXE $320, Corte niño
$180, Diseño o greca $20–$50, Toalla caliente y masaje $25, Alineado de
cejas $40, Aplicación de pigmento $25.

Escrituras por RPC validadas (Sesión 27, sección 8 de
`supabase-schema.sql`): el bot ya no escribe directo en las tablas.
Precios por `actualizar_precio`, ajustes por `guardar_ajuste`, borrado
del pendiente por `borrar_ajuste`.

## Conectarlo en 5 minutos

### 1. Crear el bot en BotFather (2 min, en el teléfono de Dorado o Miguel)

1. En Telegram busca **@BotFather** (el verificado, con la palomita).
2. Manda `/newbot`.
3. Nombre del bot: `24K Barber Bot`.
4. Usuario del bot: algo como `barber24k_bot` (tiene que terminar en
   `bot` y estar libre; si está ocupado, prueba `barber24k_tepic_bot`).
5. BotFather te da el **token** (una cadena larga con `:` en medio).
   Cópialo. **No lo pegues en ningún chat ni archivo.**

### 2. Crear las tablas en Supabase (si no están)

En el proyecto Supabase, SQL Editor, ejecuta en este orden:

1. `supabase-schema.sql` completo (crea `barbers`, `reservations`,
   `booking_activity`, `service_prices` y `settings`).
2. La **sección 8** de `supabase-schema.sql` sola (funciones RPC y
   endurecimiento; si ya se ejecutó el archivo completo, esta sección
   ya quedó aplicada — verificar que las funciones existan en
   Database → Functions).

NO ejecutar `telegram-rls.sql`: quedó sustituido por la sección 8.

Verifica en Table Editor que `service_prices` tiene las 9 filas con los
precios de arriba.

### 3. Poner las variables en Vercel (2 min)

En el proyecto de Vercel: **Settings → Environment Variables**,
agrega estas 4 (sin comillas, ámbito Production):

| Variable | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token de BotFather |
| `TELEGRAM_OWNER_CHAT_ID` | el chat id del dueño (ver paso 4) |
| `SUPABASE_URL` | URL del proyecto (Project Settings → API) |
| `SUPABASE_ANON_KEY` | anon key (Project Settings → API) |

Después de agregarlas, haz un redeploy (Deployments → ⋯ → Redeploy)
para que la función las lea.

### 4. Sacar el chat id del dueño y activar el webhook (1 min)

Primero, sin `TELEGRAM_OWNER_CHAT_ID` puesto, el bot dice su chat id solo:

1. Despliega el sitio en Vercel. La función queda en:
   `https://<TU-DOMINIO>/api/telegram-bot`
2. Activa el webhook con este curl (reemplaza `<TOKEN>` y
   `<TU-DOMINIO>`; el token va en la URL, no lo compartas):

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<TU-DOMINIO>/api/telegram-bot"
```

Debe responder `{"ok":true,"result":true,"description":"Webhook was set"}`.

3. Dorado abre el bot en Telegram y manda `/start`.
4. El bot responde: `Tu chat id es: 123456789`. Ese número es el
   `TELEGRAM_OWNER_CHAT_ID`: ponlo en Vercel (paso 3) y redeploy.
5. Dorado manda `/start` otra vez: ahora sí ve la lista de comandos.

### 5. Probarlo

- Dorado escribe: `Corte $200`
- El bot responde: `¿Aplico este cambio? Precio de Corte de pelo: $180 → $200`
  con botones Confirmar / Cancelar.
- Toca **Confirmar** → `Listo, ya quedó: Corte de pelo: $180 → $200 ✅`
- Revisa la página: el Corte ya dice $200. En Supabase,
  `service_prices` fila `corte` ahora tiene `price = 200`.
- Prueba también un texto sin sentido, por ejemplo `hola que tal`:
  el bot responde con la ayuda y **no cambia nada**.
- Para volver a dejarlo en $180: `Corte $180` → Confirmar.
- Prueba `/horario sábado hasta las 6` → Confirmar: el sábado en la
  página ahora cierra a las 18:00.
- Prueba `/promo 2x1 en corte los martes` → Confirmar: el banner de
  promo aparece en la página (antes no aparecía: defecto corregido).

## Si el bot no responde

| Síntoma | Qué revisar |
|---|---|
| No contesta nada | ¿El webhook quedó puesto? Repite el curl del paso 4 y revisa que responda `ok:true`. ¿La URL del sitio es la correcta (sin `/` al final)? |
| Contesta `Tu chat id es...` siempre | Falta `TELEGRAM_OWNER_CHAT_ID` en Vercel, o el redeploy después de ponerlo. |
| Dice `bot no configurado` (al probar la URL en el navegador) | Falta `TELEGRAM_BOT_TOKEN` en Vercel, o el redeploy. |
| Vista previa sí, pero Confirmar falla | Faltan `SUPABASE_URL` / `SUPABASE_ANON_KEY`, o no se ejecutó la sección 8 del schema (el bot escribe por RPC, no directo). |
| Error `403 bot was blocked` | Dorado bloqueó al bot: que lo desbloquee y mande `/start`. |
| Cambia el precio pero la página sigue igual | La página lee precios de Supabase solo cuando hay config puesta en `supabase-config.js`; en modo demo usa los precios locales. Conecta Supabase en la página también. |

## Qué NO hace todavía (honesto)

- El bot no sabe cambiar la foto de un barbero.
- El webhook todavía no verifica el `secret_token` de Telegram
  (pendiente, ver aviso de arriba).
- Las RPC del bot las puede llamar cualquiera con la anon key dentro
  de su validación (precio $10–$2,000, claves permitidas): la
  autenticación real del dueño (Supabase Auth) queda para después.
- El bot de WhatsApp queda como simulador aparte (ver BOT-COMANDOS.md
  si existe); el canal real del dueño es Telegram, por voto de Miguel
  el 30 nov 2026: es más rápido, sin verificación de Meta.
