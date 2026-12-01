/* 24K Goldn Barber Shop — Bot editor por Telegram (Vercel Serverless Function).
 *
 * Webhook real de Telegram, sin dependencias externas (solo fetch nativo).
 * El dueño (Dorado) cambia precios, promociones y horario escribiendo
 * como por WhatsApp; el bot muestra VISTA PREVIA y solo aplica el cambio
 * cuando el dueño toca Confirmar. Nada cambia sin confirmación.
 *
 * Variables de entorno en Vercel (NUNCA en archivos ni en el chat):
 *   TELEGRAM_BOT_TOKEN      token de BotFather
 *   TELEGRAM_OWNER_CHAT_ID  chat id del dueño (el bot lo dice si no está puesto)
 *   SUPABASE_URL            URL del proyecto Supabase
 *   SUPABASE_ANON_KEY       anon key del proyecto Supabase
 *
 * Sin token o sin Supabase configurado, responde 200 con
 * {"ok": false, "error": "bot no configurado"} y no rompe nada.
 *
 * Escrituras por RPC validadas (Sesión 27, 1 dic 2026): el bot ya NO hace
 * upsert/PATCH directo en `settings`/`service_prices` (anon ya no puede):
 * precios por `actualizar_precio`, ajustes por `guardar_ajuste` y borrado
 * del pendiente por `borrar_ajuste` (ver supabase-schema.sql, sección 8).
 * PENDIENTE: el webhook todavía no verifica el secreto de Telegram
 * (`secret_token` en setWebhook): no crear el bot hasta tenerlo.
 *
 * Tablas que usa (ver supabase-schema.sql, sección 8 — RPCs validadas):
 *   service_prices (service_id text PK, price integer, active boolean)
 *   settings       (key text PK, value text, updated_at)
 * El cambio pendiente se guarda en settings con key
 * "pending_telegram_<chatId>" para que sobreviva entre invocaciones
 * serverless; se borra al confirmar o al cancelar.
 */

'use strict';

// Precios reales de 24K (HeyGoldie, 30 nov 2026). Son el respaldo local:
// si Supabase responde, manda lo que hay en service_prices.
const DEFAULT_PRICES = [
  { id: 'corte', name: 'Corte de pelo', price: 180 },
  { id: 'corte-deluxe', name: 'Corte DELUXE', price: 255 },
  { id: 'corte-barba', name: 'Corte y barba', price: 230 },
  { id: 'corte-barba-deluxe', name: 'Corte y barba DELUXE', price: 320 },
  { id: 'corte-nino', name: 'Corte niño', price: 180 },
  { id: 'diseno-greca', name: 'Diseño o greca', price: null }, // $20–$50 según diseño
  { id: 'toalla-caliente', name: 'Toalla caliente y masaje', price: 25 },
  { id: 'cejas', name: 'Alineado de cejas', price: 40 },
  { id: 'pigmento', name: 'Aplicación de pigmento', price: 25 },
];

function formatPrice(price) {
  if (price === null || price === undefined) return '$20–$50';
  return '$' + price;
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Alias que el dueño puede escribir, del más específico al más general.
const SERVICE_ALIASES = [
  ['corte y barba deluxe', 'corte-barba-deluxe'],
  ['corte y barba', 'corte-barba'],
  ['corte deluxe', 'corte-deluxe'],
  ['corte de pelo deluxe', 'corte-deluxe'],
  ['corte nino', 'corte-nino'],
  ['corte de nino', 'corte-nino'],
  ['corte nina', 'corte-nino'],
  ['corte de pelo', 'corte'],
  ['diseno', 'diseno-greca'],
  ['greca', 'diseno-greca'],
  ['toalla', 'toalla-caliente'],
  ['toalla caliente', 'toalla-caliente'],
  ['ceja', 'cejas'],
  ['cejas', 'cejas'],
  ['pigmento', 'pigmento'],
  ['corte', 'corte'],
];

function findService(text) {
  const n = norm(text);
  for (const [alias, id] of SERVICE_ALIASES) {
    if (n.includes(alias)) {
      return DEFAULT_PRICES.find((s) => s.id === id) || null;
    }
  }
  return null;
}

const HELP =
  'Bot editor de 24K Goldn Barber Shop ✂️\n' +
  'Solo el dueño puede usarme. Escribe el cambio, te muestro cómo queda\n' +
  'y solo lo aplico si tocas Confirmar.\n\n' +
  'Comandos:\n' +
  '/precios — ver los 9 precios actuales\n' +
  '/ayuda — ver esta lista\n\n' +
  'Cambiar un precio (escribe así, sin comando también vale):\n' +
  '  Corte $200\n' +
  '  /precio Corte 200\n' +
  '  Corte y barba DELUXE $350\n\n' +
  'Promoción:\n' +
  '  /promo 2x1 en corte los martes\n' +
  '  /sinpromo — quita la promoción activa\n\n' +
  'Horario (cambia el horario real de la página):\n' +
  '  /horario sábado hasta las 6\n\n' +
  'Si escribes algo que no entiendo, te muestro esta lista y no cambio nada.';

// ---------- Telegram API ----------

function tgApi(token) {
  return 'https://api.telegram.org/bot' + token;
}

async function tgSend(token, chatId, text, replyMarkup) {
  const body = { chat_id: chatId, text };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const res = await fetch(tgApi(token) + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error('Telegram sendMessage falló:', res.status);
  return res.ok;
}

async function tgAnswerCallback(token, callbackId, text) {
  try {
    await fetch(tgApi(token) + '/answerCallbackQuery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackId, text: text || '' }),
    });
  } catch (e) {
    console.error('answerCallbackQuery falló:', e.message);
  }
}

const CONFIRM_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '✅ Confirmar', callback_data: 'tg_confirm' },
      { text: '❌ Cancelar', callback_data: 'tg_cancel' },
    ],
  ],
};

// ---------- Supabase REST ----------

function sbHeaders(anonKey) {
  return {
    apikey: anonKey,
    Authorization: 'Bearer ' + anonKey,
    'Content-Type': 'application/json',
  };
}

async function sbGetPrices(url, anonKey) {
  try {
    const res = await fetch(
      url + '/rest/v1/service_prices?select=service_id,price,active&order=service_id',
      { headers: sbHeaders(anonKey) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return null;
    // Mezcla: lo de Supabase manda; lo que falte se completa con el respaldo.
    const byId = {};
    rows.forEach((r) => { byId[r.service_id] = r.price; });
    return DEFAULT_PRICES.map((s) => ({
      id: s.id,
      name: s.name,
      price: byId[s.id] === undefined ? s.price : byId[s.id],
    }));
  } catch (e) {
    console.error('sbGetPrices falló:', e.message);
    return null;
  }
}

// Llamada a una función RPC validada (Sesión 27, schema sección 8).
// Anon ya no escribe directo en las tablas: solo SELECT + EXECUTE.
async function sbRpc(url, anonKey, fn, params) {
  const res = await fetch(url + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: sbHeaders(anonKey),
    body: JSON.stringify(params || {}),
  });
  if (!res.ok) throw new Error('RPC ' + fn + ': ' + res.status);
  try { return await res.json(); } catch (e) { return null; }
}

async function sbPatchPrice(url, anonKey, serviceId, price) {
  await sbRpc(url, anonKey, 'actualizar_precio', { p_service_id: serviceId, p_price: price, p_active: true });
}

async function sbUpsertSetting(url, anonKey, key, value) {
  await sbRpc(url, anonKey, 'guardar_ajuste', { p_key: key, p_value: value });
}

async function sbGetSetting(url, anonKey, key) {
  const res = await fetch(
    url + '/rest/v1/settings?select=value&key=eq.' + encodeURIComponent(key),
    { headers: sbHeaders(anonKey) }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0].value : null;
}

async function sbDeleteSetting(url, anonKey, key) {
  // Solo borra pendientes del bot (claves pending_telegram_*).
  await sbRpc(url, anonKey, 'borrar_ajuste', { p_key: key });
}

// ---------- Lógica del bot ----------

// "sábado hasta las 6" / "lunes a viernes abre a las 9" ->
// { dayKey: 'sat' | 'weekday', kind: 'close' | 'open', time: 'HH:MM' }.
// El domingo no se toca por bot (cerrado; abrirlo se hace en el panel).
// Devuelve null si no se entiende el día o la hora.
function parseHorario(text) {
  const n = norm(text);
  let dayKey = null, dayLabel = '';
  if (n.includes('sabado')) { dayKey = 'sat'; dayLabel = 'el sábado'; }
  else if (/(lunes a viernes|entre semana|lun a vie|lunes|martes|miercoles|jueves|viernes)/.test(n)) { dayKey = 'weekday'; dayLabel = 'de lunes a viernes'; }
  else return null;
  const closeM = n.match(/(hasta las|hasta la|cierra a las|cierra)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/);
  const openM = n.match(/(abre a las|abre|desde las)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/);
  if (closeM) {
    const time = parseHourToken(closeM[2], true);
    if (!time) return null;
    return { dayKey, dayLabel, kind: 'close', time };
  }
  if (openM) {
    const time = parseHourToken(openM[2], false);
    if (!time) return null;
    return { dayKey, dayLabel, kind: 'open', time };
  }
  return null;
}
// "6" -> "18:00" si es cierre, "06:00" si es apertura; "6:30 pm" -> "18:30".
function parseHourToken(token, isClose) {
  const m = String(token || '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (m[3] === 'pm') { if (h < 12) h += 12; }
  else if (m[3] === 'am') { if (h === 12) h = 0; }
  else if (isClose) { if (h >= 1 && h <= 11) h += 12; }
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return (h < 10 ? '0' : '') + h + ':' + (min < 10 ? '0' : '') + min;
}
// Aplica un cambio de horario ya confirmado: lee los bloques actuales,
// mueve la apertura o el cierre, y guarda el JSON en hours_weekday o
// hours_sat (las claves que lee la página). Devuelve el resumen.
async function applyHorarioConfirm(sbUrl, sbKey, pending) {
  const key = pending.dayKey === 'sat' ? 'hours_sat' : 'hours_weekday';
  const current = (await sbGetSetting(sbUrl, sbKey, key)) || '[]';
  let blocks;
  try {
    blocks = JSON.parse(current);
    if (!Array.isArray(blocks) || !blocks.length) throw new Error('sin bloques');
  } catch (e) {
    throw new Error('No pude leer el horario actual (' + key + ').');
  }
  const toMin = (hhmm) => { const p = String(hhmm).split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1], 10); };
  const t = toMin(pending.time);
  if (pending.kind === 'close') {
    const last = blocks[blocks.length - 1];
    if (t <= toMin(last.open)) throw new Error('Esa hora de cierre es antes de la apertura.');
    last.close = pending.time;
  } else {
    const first = blocks[0];
    if (t >= toMin(first.close)) throw new Error('Esa hora de apertura es después del cierre.');
    first.open = pending.time;
  }
  await sbUpsertSetting(sbUrl, sbKey, key, JSON.stringify(blocks));
  return 'Horario ' + pending.dayLabel + ' actualizado: ' + (pending.kind === 'close' ? 'cierra' : 'abre') + ' a las ' + pending.time + '. Ya se ve así en la página.';
}

function pendingKey(chatId) {
  return 'pending_telegram_' + chatId;
}

async function handleMessage(ctx, text) {
  const { token, ownerChatId, sbUrl, sbKey, chatId } = ctx;
  const t = String(text || '').trim();
  const low = t.toLowerCase();

  // /start y /ayuda (también con @nombrebot pegado).
  if (/^\/(start|ayuda)(@\S+)?(\s|$)/.test(low)) {
    await tgSend(token, chatId, HELP);
    return;
  }

  // /precios
  if (/^\/precios(@\S+)?(\s|$)/.test(low)) {
    const prices = (sbUrl && sbKey && (await sbGetPrices(sbUrl, sbKey))) || DEFAULT_PRICES;
    const lines = prices.map((s) => '• ' + s.name + ': ' + formatPrice(s.price)).join('\n');
    await tgSend(
      token,
      chatId,
      'Precios actuales de 24K:\n' + lines + '\n\nPara cambiar uno escribe, por ejemplo: Corte $200'
    );
    return;
  }

  // /promo <texto>
  const promoMatch = t.match(/^\/promo(@\S+)?\s+(.+)$/i);
  if (promoMatch) {
    const promo = promoMatch[2].trim();
    if (!promo) {
      await tgSend(token, chatId, 'Escribe la promoción después de /promo. Ejemplo:\n/promo 2x1 en corte los martes');
      return;
    }
    await savePendingAndPreview(ctx, {
      type: 'promo',
      label: 'Promoción',
      detail: '“' + promo + '”',
      promo,
    });
    return;
  }

  // /sinpromo
  if (/^\/sinpromo(@\S+)?(\s|$)/.test(low)) {
    await savePendingAndPreview(ctx, {
      type: 'sinpromo',
      label: 'Quitar promoción',
      detail: 'la promoción activa dejará de mostrarse en la página',
    });
    return;
  }

  // /horario <texto> — cambia el horario REAL de la página (Sesión 27):
  // "sábado hasta las 6" mueve el cierre del sábado a las 18:00 en
  // `hours_sat`; "lunes a viernes abre a las 9" mueve la apertura en
  // `hours_weekday`. Si no se entiende el día o la hora (o es domingo,
  // que está cerrado), se guarda como nota y el bot avisa que el horario
  // se cambia desde el panel del dueño.
  const horarioMatch = t.match(/^\/horario(@\S+)?\s+(.+)$/i);
  if (horarioMatch) {
    const horario = horarioMatch[2].trim();
    const parsed = parseHorario(horario);
    if (parsed) {
      await savePendingAndPreview(ctx, {
        type: 'horario',
        label: 'Horario ' + parsed.dayLabel,
        detail: (parsed.kind === 'close' ? 'cierra' : 'abre') + ' a las ' + parsed.time + ' (horario real de la página)',
        horario,
        dayKey: parsed.dayKey,
        kind: parsed.kind,
        time: parsed.time,
      });
    } else {
      await savePendingAndPreview(ctx, {
        type: 'horario_nota',
        label: 'Nota de horario',
        detail: '“' + horario + '” (no entendí el día o la hora; se guarda como nota)',
        horario,
      });
    }
    return;
  }

  // Cambio de precio: "/precio Corte 200" o texto libre "Corte $200".
  const precioCmd = t.match(/^\/precio(@\S+)?\s+(.+)$/i);
  const precioText = precioCmd ? precioCmd[2] : t;
  const precioMatch = precioText.match(/^(.*?)\s+\$?\s*(\d{1,5})\s*(mxn|pesos)?\s*$/i);
  if (precioMatch) {
    const service = findService(precioMatch[1]);
    const nuevo = parseInt(precioMatch[2], 10);
    if (service && nuevo >= 10 && nuevo <= 2000) {
      const prices = (sbUrl && sbKey && (await sbGetPrices(sbUrl, sbKey))) || DEFAULT_PRICES;
      const actual = prices.find((s) => s.id === service.id);
      const antes = actual ? actual.price : service.price;
      await savePendingAndPreview(ctx, {
        type: 'precio',
        label: 'Precio de ' + service.name,
        detail: formatPrice(antes) + ' → ' + formatPrice(nuevo),
        serviceId: service.id,
        serviceName: service.name,
        antes: antes === null ? null : antes,
        nuevo,
      });
      return;
    }
    if (service) {
      await tgSend(token, chatId, 'Ese precio se ve raro ($' + nuevo + '). Los precios van de $10 a $2,000. ¿Cuánto es en realidad?');
      return;
    }
  }

  // No se entendió: ayuda, sin cambiar nada.
  await tgSend(
    token,
    chatId,
    'No te entendí, y no cambié nada. 😅\n\n' + HELP
  );
}

async function savePendingAndPreview(ctx, pending) {
  const { token, sbUrl, sbKey, chatId } = ctx;
  if (!sbUrl || !sbKey) {
    await tgSend(
      token,
      chatId,
      'Todavía no tengo la base conectada (falta SUPABASE_URL y SUPABASE_ANON_KEY en Vercel), así que no puedo guardar el cambio.\n\nLo que pediste: ' + pending.label + ' — ' + pending.detail
    );
    return;
  }
  try {
    await sbUpsertSetting(sbUrl, sbKey, pendingKey(chatId), JSON.stringify(pending));
  } catch (e) {
    console.error('No se pudo guardar el pendiente:', e.message);
    await tgSend(token, chatId, 'No pude guardar la vista previa (falló la base). Inténtalo de nuevo en un rato.');
    return;
  }
  await tgSend(
    token,
    chatId,
    '¿Aplico este cambio?\n' + pending.label + ': ' + pending.detail + '\n\nToca Confirmar solo si está bien.',
    CONFIRM_KEYBOARD
  );
}

async function handleCallback(ctx, callback) {
  const { token, sbUrl, sbKey, chatId } = ctx;
  const data = callback.data || '';
  await tgAnswerCallback(token, callback.id, '');

  if (data !== 'tg_confirm' && data !== 'tg_cancel') return;

  if (!sbUrl || !sbKey) {
    await tgSend(token, chatId, 'Falta conectar la base (SUPABASE_URL / SUPABASE_ANON_KEY). No apliqué ningún cambio.');
    return;
  }

  let pendingRaw = null;
  try {
    pendingRaw = await sbGetSetting(sbUrl, sbKey, pendingKey(chatId));
  } catch (e) {
    console.error('No se pudo leer el pendiente:', e.message);
  }
  if (!pendingRaw) {
    await tgSend(token, chatId, 'Ya no hay ningún cambio pendiente (quizá ya se aplicó o se canceló).');
    return;
  }

  let pending;
  try {
    pending = JSON.parse(pendingRaw);
  } catch (e) {
    pending = null;
  }
  if (!pending || !pending.type) {
    await tgSend(token, chatId, 'El cambio pendiente venía incompleto. No apliqué nada.');
    return;
  }

  if (data === 'tg_cancel') {
    try { await sbDeleteSetting(sbUrl, sbKey, pendingKey(chatId)); } catch (e) { /* no crítico */ }
    await tgSend(token, chatId, 'Cancelado. No cambié nada. 👍');
    return;
  }

  // Confirmar: aplicar según el tipo.
  try {
    let resumen = '';
    if (pending.type === 'precio') {
      await sbPatchPrice(sbUrl, sbKey, pending.serviceId, pending.nuevo);
      resumen = pending.serviceName + ': ' + formatPrice(pending.antes) + ' → ' + formatPrice(pending.nuevo);
    } else if (pending.type === 'promo') {
      await sbUpsertSetting(sbUrl, sbKey, 'promo_text', pending.promo);
      await sbUpsertSetting(sbUrl, sbKey, 'promo_active', 'true');
      resumen = 'Promoción activa: “' + pending.promo + '”';
    } else if (pending.type === 'sinpromo') {
      await sbUpsertSetting(sbUrl, sbKey, 'promo_active', 'false');
      resumen = 'Promoción quitada de la página';
    } else if (pending.type === 'horario') {
      resumen = await applyHorarioConfirm(sbUrl, sbKey, pending);
    } else if (pending.type === 'horario_nota') {
      await sbUpsertSetting(sbUrl, sbKey, 'horario_nota', pending.horario);
      resumen = 'Nota de horario guardada: “' + pending.horario + '”. El horario real se cambia desde el panel del dueño.';
    } else {
      await tgSend(token, chatId, 'Ese tipo de cambio no lo reconozco. No apliqué nada.');
      return;
    }
    try { await sbDeleteSetting(sbUrl, sbKey, pendingKey(chatId)); } catch (e) { /* no crítico */ }
    await tgSend(token, chatId, 'Listo, ya quedó: ' + resumen + ' ✅\nYa se ve en la página y en el panel del dueño.');
  } catch (e) {
    console.error('Error al aplicar el cambio:', e.message);
    await tgSend(token, chatId, 'Quise aplicar el cambio pero falló la base. No quedó aplicado; inténtalo de nuevo.');
  }
}

// ---------- Handler de Vercel ----------
// Vercel ya parsea el body JSON cuando viene con
// Content-Type: application/json; si llega como texto, se parsea aquí.

module.exports = async (req, res) => {
  const send = (obj) => res.status(200).json(obj);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return send({ ok: false, error: 'bot no configurado' });
  }

  let update = req.body;
  if (typeof update === 'string') {
    try {
      update = JSON.parse(update || '{}');
    } catch (e) {
      return send({ ok: false, error: 'update inválido' });
    }
  }
  if (!update || typeof update !== 'object') update = {};

  const ownerChatId = process.env.TELEGRAM_OWNER_CHAT_ID;
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_ANON_KEY;

  try {
    // Mensaje de texto.
    if (update.message && update.message.chat) {
      const chatId = String(update.message.chat.id);
      // Sin dueño configurado: el bot dice su chat id para configurarlo.
      if (!ownerChatId) {
        await tgSend(
          token,
          chatId,
          'Hola, soy el bot editor de 24K. Todavía no tengo dueño configurado.\n\nTu chat id es: ' + chatId + '\n\nPonlo en Vercel como variable TELEGRAM_OWNER_CHAT_ID y vuelve a escribirme.'
        );
        return send({ ok: true });
      }
      // Solo el dueño: a nadie más se le responde ni se le aplica nada.
      if (chatId !== String(ownerChatId)) {
        return send({ ok: true });
      }
      await handleMessage(
        { token, ownerChatId, sbUrl, sbKey, chatId },
        update.message.text || ''
      );
      return send({ ok: true });
    }

    // Botón Confirmar / Cancelar (callback_query).
    if (update.callback_query && update.callback_query.message) {
      const chatId = String(update.callback_query.message.chat.id);
      if (!ownerChatId || chatId !== String(ownerChatId)) {
        return send({ ok: true });
      }
      await handleCallback(
        { token, ownerChatId, sbUrl, sbKey, chatId },
        update.callback_query
      );
      return send({ ok: true });
    }

    return send({ ok: true });
  } catch (e) {
    // Nunca devolver 500: Telegram reintentaría el update en bucle.
    console.error('telegram-bot error:', e.message);
    return send({ ok: false, error: 'error interno' });
  }
};
