/* Barber Shop 24K — lógica compartida cliente / panel del dueño.
 * Base en la nube: Supabase (tabla `reservations`).
 * Si no hay config puesta en supabase-config.js, funciona en MODO DEMO LOCAL
 * (localStorage, solo en este navegador) y lo dice claro en pantalla.
 * NUNCA finge que está en vivo en la nube.
 *
 * Datos verificados (fuente: Instagram @24k_goldn_barber_shop y
 * https://book.heygoldie.com/24K-Goldn-Barber-Shop, 30 nov 2026).
 * No inventar precios, horarios, dirección ni WhatsApp.
 * El 311-136-4934 es TELÉFONO confirmado (pie de correos Goldie,
 * 30 nov 2026); como WhatsApp sigue POR CONFIRMAR.
 *
 * Cambios Sesión 27 (1 dic 2026, Parlamento, entrega piloto en híbrido):
 * - Reservas, cancelación y huecos ocupados por RPC con validación en
 *   el servidor (supabase-schema.sql, sección 8). Anon ya no escribe
 *   directo en `reservations`, `settings` ni `service_prices`.
 * - Horas pasadas de hoy filtradas; fecha máxima 30 días (en index.html).
 * - Descripciones DELUXE simplificadas: detalle completo por confirmar.
 */
(function (global) {
  'use strict';

  var BUSINESS = {
    name: '24K Goldn Barber Shop',
    shortName: 'Barber Shop 24K',
    instagram: 'https://www.instagram.com/24k_goldn_barber_shop/',
    instagramHandle: '@24k_goldn_barber_shop',
    whatsappDisplay: '311-136-4934',
    whatsappLink: 'https://wa.me/523111364934',
    goldieUrl: 'https://book.heygoldie.com/24K-Goldn-Barber-Shop',
    address: 'Cam. Viejo a los Metates, Lomas de Cortes, Tepic, Nay.',
    // Horario real de HeyGoldie. Instagram dice lun-vie 10-20, sáb 10-17;
    // HeyGoldie lo parte con descanso 14:00-16:00. Se usa el de HeyGoldie.
    hoursText: 'Lun–Vie 10:00–14:00 y 16:00–20:00 · Sáb 10:00–17:00 · Dom cerrado'
  };

  var SERVICES = [
    { id: 'corte', name: 'Corte de pelo', price: 180, duration: 60, desc: 'Corte a tu medida.' },
    { id: 'corte-deluxe', name: 'Corte de pelo DELUXE', price: 255, duration: 75, desc: 'Corte, ceja y diseño (detalle completo por confirmar).' },
    { id: 'corte-barba', name: 'Corte y barba', price: 230, duration: 60, desc: 'Corte y barba.' },
    { id: 'corte-barba-deluxe', name: 'Corte y barba DELUXE', price: 320, duration: 90, desc: 'Corte y barba DELUXE (detalle completo por confirmar).' },
    { id: 'corte-nino', name: 'Corte niño', price: 180, duration: 60, desc: 'Corte para niño.' },
    { id: 'diseno-greca', name: 'Diseño o greca', price: null, duration: 10, desc: 'Líneas, letras, dibujos, etc. $20 a $50, según el diseño.' },
    { id: 'toalla-caliente', name: 'Toalla caliente y masaje', price: 25, duration: 5, desc: 'Toalla caliente y masaje.' },
    { id: 'cejas', name: 'Alineado de cejas', price: 40, duration: 5, desc: 'Alineado de cejas.' },
    { id: 'pigmento', name: 'Aplicación de pigmento', price: 25, duration: 5, desc: 'Aplicación de pigmento.' }
  ];

  // Barberos: 5 en total, TODOS confirmados por Miguel con foto en la
  // barbería, 30 nov 19:05-19:50 (ver BARBEROS.md):
  // Néstor, Erick, Abrahm Martínez, Dafnne y Jonathan Shavez (así escrito
  // por Miguel). "Dorado" NO es uno de los 5 barberos: es el nombre del
  // perfil @24k_goldn_barber_shop y del dueño / la marca del local.
  var BARBERS = [
    { id: 'barbero-1', name: 'Néstor', photo: 'assets/barbero-nestor.jpg' },
    { id: 'barbero-2', name: 'Erick', photo: 'assets/barbero-erick.jpg' },
    { id: 'barbero-3', name: 'Abrahm Martínez', photo: 'assets/barbero-abrahm.jpg' },
    { id: 'barbero-4', name: 'Dafnne', photo: 'assets/barbero-dafnne.jpg' },
    { id: 'barbero-5', name: 'Jonathan Shavez', photo: 'assets/barbero-jonathan.jpg' }
  ];
  function barberById(id) {
    for (var i = 0; i < BARBERS.length; i++) {
      if (BARBERS[i].id === id) return BARBERS[i];
    }
    return null;
  }

  // Horario por día de semana (0=domingo). null = cerrado.
  // [apertura, cierre] en minutos desde medianoche, por bloque.
  var HOURS = {
    0: null,
    1: [[600, 840], [960, 1200]],
    2: [[600, 840], [960, 1200]],
    3: [[600, 840], [960, 1200]],
    4: [[600, 840], [960, 1200]],
    5: [[600, 840], [960, 1200]],
    6: [[600, 1020]]
  };

  function toMinutes(hhmm) {
    var p = String(hhmm).split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }
  function fromMinutes(m) {
    var h = Math.floor(m / 60), mm = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function formatPrice(price) {
    if (price === null || price === undefined) return '$20–$50';
    return '$' + price + ' MXN';
  }
  // Busca en la lista mezclada (con precios editados) si ya se cargó;
  // si no, en la base verificada de HeyGoldie.
  function serviceById(id) {
    var list = mergedServices || SERVICES;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  // ---- Precios y servicios editables por el dueño (bot de WhatsApp) ----
  // Los precios base viven en SERVICES (verificados en HeyGoldie, 30 nov 2026).
  // La tabla `service_prices` (Supabase) o los overrides locales (demo)
  // los sobreescriben: price (null = sin cambio; en greca null = rango
  // $20–$50) y active (false = no se muestra ni se puede reservar).
  var mergedServices = null;
  var DEMO_PRICES_KEY = 'barber24k_service_prices_demo';
  var DEMO_SETTINGS_KEY = 'barber24k_settings_demo';

  function baseServices() {
    return SERVICES.map(function (s) {
      return { id: s.id, name: s.name, price: s.price, duration: s.duration, desc: s.desc, active: true };
    });
  }
  function mergeServices(overrides) {
    return baseServices().map(function (s) {
      var o = overrides[s.id];
      if (!o) return s;
      return {
        id: s.id, name: s.name,
        price: (o.price === null || o.price === undefined) ? s.price : o.price,
        duration: s.duration, desc: s.desc,
        active: o.active !== false
      };
    });
  }
  // Lista de servicios con los precios editados aplicados.
  function loadServices() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('service_prices').select('*')
          .then(function (res) {
            var overrides = {};
            if (!res.error && res.data) res.data.forEach(function (r) { overrides[r.service_id] = r; });
            mergedServices = mergeServices(overrides);
            return mergedServices;
          })
          .catch(function () { mergedServices = mergeServices({}); return mergedServices; });
      }
      var overrides = {};
      try { overrides = JSON.parse(global.localStorage.getItem(DEMO_PRICES_KEY) || '{}') || {}; } catch (e) { overrides = {}; }
      mergedServices = mergeServices(overrides);
      return mergedServices;
    });
  }
  function getServices() { return mergedServices || baseServices(); }

  // Guarda un precio (y/o activo) de un servicio. price null = volver al
  // precio base verificado. Devuelve la lista mezclada actualizada.
  function saveServicePrice(serviceId, price, active) {
    return ready.then(function () {
      var rec = { service_id: serviceId, price: (price === null || price === undefined) ? null : price, active: active !== false };
      if (mode === 'supabase' && supabaseClient) {
        // Precio validado en el servidor ($10–$2,000, servicio real):
        // anon ya no hace upsert directo en service_prices.
        return rpc('actualizar_precio', {
          p_service_id: serviceId,
          p_price: (price === null || price === undefined) ? null : price,
          p_active: active !== false
        }).then(function () { return loadServices(); });
      }
      var o = {};
      try { o = JSON.parse(global.localStorage.getItem(DEMO_PRICES_KEY) || '{}') || {}; } catch (e) { o = {}; }
      o[serviceId] = rec;
      try { global.localStorage.setItem(DEMO_PRICES_KEY, JSON.stringify(o)); } catch (e) {}
      mergedServices = mergeServices(o);
      return mergedServices;
    });
  }
  function toggleService(serviceId, active) {
    var cur = serviceById(serviceId);
    return saveServicePrice(serviceId, cur ? cur.price : null, active);
  }

  // ---- Ajustes editables (settings): promo, WhatsApp, horarios ----
  var DEFAULT_SETTINGS = {
    promo_text: '',
    promo_active: 'false',
    whatsapp_citas: '311-136-4934',
    hours_weekday: '[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"20:00"}]',
    hours_sat: '[{"open":"10:00","close":"17:00"}]',
    hours_sun: 'closed'
  };
  var currentSettings = null;

  function formatPhoneDisplay(digits) {
    var d = String(digits).replace(/\D/g, '').slice(-10);
    return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  }
  function parseHoursBlocks(value) {
    if (!value || value === 'closed') return null;
    try {
      var arr = JSON.parse(value);
      if (!Array.isArray(arr)) return null;
      return arr.map(function (b) { return [toMinutes(b.open), toMinutes(b.close)]; })
        .filter(function (b) { return b[0] != null && b[1] != null && b[1] > b[0]; });
    } catch (e) { return null; }
  }
  function hoursBlocksToValue(blocks) {
    return JSON.stringify(blocks.map(function (b) { return { open: fromMinutes(b[0]), close: fromMinutes(b[1]) }; }));
  }
  // Aplica los ajustes cargados: WhatsApp de citas, promo y horarios.
  function applySettings(s) {
    currentSettings = s;
    var digits = String(s.whatsapp_citas || '').replace(/\D/g, '');
    if (digits.length >= 10) {
      BUSINESS.whatsappDisplay = formatPhoneDisplay(digits);
      BUSINESS.whatsappLink = 'https://wa.me/52' + digits.slice(-10);
    }
    var wd = parseHoursBlocks(s.hours_weekday);
    var sat = parseHoursBlocks(s.hours_sat);
    var sun = parseHoursBlocks(s.hours_sun);
    if (wd) { [1, 2, 3, 4, 5].forEach(function (d) { HOURS[d] = wd; }); }
    if (sat) HOURS[6] = sat;
    if (s.hours_sun === 'closed') HOURS[0] = null;
    else if (sun) HOURS[0] = sun;
  }
  function loadSettings() {
    return ready.then(function () {
      var out = {};
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out[k] = DEFAULT_SETTINGS[k]; });
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('settings').select('*')
          .then(function (res) {
            if (!res.error && res.data) res.data.forEach(function (r) { out[r.key] = r.value; });
            applySettings(out);
            return out;
          })
          .catch(function () { applySettings(out); return out; });
      }
      try {
        var stored = JSON.parse(global.localStorage.getItem(DEMO_SETTINGS_KEY) || '{}') || {};
        Object.keys(stored).forEach(function (k) { out[k] = stored[k]; });
      } catch (e) {}
      applySettings(out);
      return out;
    });
  }
  function saveSetting(key, value) {
    return ready.then(function () {
      var v = String(value == null ? '' : value);
      if (mode === 'supabase' && supabaseClient) {
        // Ajuste validado en el servidor (solo claves permitidas):
        // anon ya no hace upsert directo en settings.
        return rpc('guardar_ajuste', { p_key: key, p_value: v })
          .then(function () { return loadSettings(); });
      }
      var stored = {};
      try { stored = JSON.parse(global.localStorage.getItem(DEMO_SETTINGS_KEY) || '{}') || {}; } catch (e) { stored = {}; }
      stored[key] = v;
      try { global.localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(stored)); } catch (e) {}
      var out = {};
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out[k] = DEFAULT_SETTINGS[k]; });
      Object.keys(stored).forEach(function (k) { out[k] = stored[k]; });
      applySettings(out);
      return out;
    });
  }
  function getSettings() { return currentSettings; }
  function getPromo() {
    var s = currentSettings || DEFAULT_SETTINGS;
    return { active: String(s.promo_active) === 'true' && String(s.promo_text || '').trim() !== '', text: String(s.promo_text || '').trim() };
  }
  function getWhatsApp() { return { display: BUSINESS.whatsappDisplay, link: BUSINESS.whatsappLink }; }
  function getHoursText() {
    function fmt(blocks) {
      if (!blocks) return 'cerrado';
      return blocks.map(function (b) { return fromMinutes(b[0]) + '–' + fromMinutes(b[1]); }).join(' y ');
    }
    return 'Lun–Vie ' + fmt(HOURS[1]) + ' · Sáb ' + fmt(HOURS[6]) + ' · Dom ' + fmt(HOURS[0]);
  }
  // Avisa cuando cambian settings o precios (Realtime en Supabase;
  // en demo, evento storage entre pestañas del mismo navegador).
  function subscribeSettings(onChange) {
    ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        supabaseClient.channel('settings-live')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, onChange)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'service_prices' }, onChange)
          .subscribe();
        return;
      }
      global.addEventListener('storage', onChange);
    });
    return function () {};
  }

  // Pasos de inicio de cita: 30 min para servicios largos, 15 min para cortos.
  function slotStep(service) {
    return service.duration >= 30 ? 30 : 15;
  }

  // Fecha local (YYYY-MM-DD) sin el desfase UTC de toISOString:
  // en la tarde de Tepic, toISOString() ya es el día siguiente.
  function localDateStr(d) {
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  // ¿Ese día tiene horario (bloques) o está cerrado?
  function dayHasHours(dayStr) {
    var d = new Date(dayStr + 'T12:00:00');
    if (isNaN(d.getTime())) return false;
    return !!HOURS[d.getDay()];
  }

  // Horas de inicio posibles para un servicio en una fecha (YYYY-MM-DD).
  // Si el día es hoy, se filtran las horas ya pasadas (Sesión 27, GPT-8):
  // a las 19:30 ya no se ofrece la cita de las 10:00.
  function availableStartTimes(dayStr, service) {
    var d = new Date(dayStr + 'T12:00:00');
    if (isNaN(d.getTime())) return [];
    var blocks = HOURS[d.getDay()];
    if (!blocks) return [];
    var out = [];
    var step = slotStep(service);
    blocks.forEach(function (b) {
      for (var m = b[0]; m + service.duration <= b[1]; m += step) {
        out.push(fromMinutes(m));
      }
    });
    if (dayStr === localDateStr(new Date())) {
      var now = new Date();
      var nowMin = now.getHours() * 60 + now.getMinutes();
      out = out.filter(function (t) { return toMinutes(t) > nowMin; });
    }
    return out;
  }

  // ¿Se cruza [start, start+duration) con alguna reserva activa ese día?
  // Bloqueo POR BARBERO: solo cuentan las reservas del mismo barberId.
  // Una reserva vieja sin barber_id se trata como bloqueo general (conservador).
  function overlaps(reservations, dayStr, start, duration, barberId) {
    var s = toMinutes(start), e = s + duration;
    return reservations.some(function (r) {
      if (r.day !== dayStr) return false;
      if (r.status && r.status !== 'active') return false;
      if (barberId && r.barber_id && r.barber_id !== barberId) return false;
      var rs = toMinutes(r.time), re = rs + (r.duration_minutes || 60);
      return s < re && rs < e;
    });
  }

  function freeStartTimes(dayStr, service, reservations, barberId) {
    return availableStartTimes(dayStr, service).filter(function (t) {
      return !overlaps(reservations, dayStr, t, service.duration, barberId);
    });
  }

  // ---- Base de datos: Supabase o modo demo local ----
  // La librería de Supabase NO se carga con <script> en el HTML: si el CDN
  // tarda o falla, no debe bloquear la página. Solo se carga bajo demanda
  // cuando hay config puesta (ver initDb). Sin config, modo demo local.
  var DEMO_KEY = 'barber24k_reservations_demo';
  var SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  var supabaseClient = null;
  var mode = 'demo'; // 'supabase' | 'demo'
  var readyDone = false;
  var readyResolve;
  var ready = new Promise(function (res) { readyResolve = res; });
  function finishInit() {
    if (!readyDone) { readyDone = true; readyResolve(mode); }
  }

  function getConfig() {
    var c = global.SUPABASE_CONFIG || {};
    if (c.url && c.anonKey && String(c.url).indexOf('http') === 0) return c;
    return null;
  }

  // Devuelve una promesa que resuelve con el modo ('supabase' | 'demo').
  function initDb() {
    var cfg = getConfig();
    if (!cfg) { mode = 'demo'; finishInit(); return ready; }
    if (global.supabase && global.supabase.createClient) {
      try {
        supabaseClient = global.supabase.createClient(cfg.url, cfg.anonKey);
        mode = 'supabase';
      } catch (e) {
        supabaseClient = null;
        mode = 'demo';
      }
      finishInit();
      return ready;
    }
    if (!global.document || !global.document.createElement) {
      mode = 'demo';
      finishInit();
      return ready;
    }
    var s = global.document.createElement('script');
    s.src = SUPABASE_CDN;
    s.onload = function () {
      try {
        supabaseClient = global.supabase.createClient(cfg.url, cfg.anonKey);
        mode = 'supabase';
      } catch (e) {
        supabaseClient = null;
        mode = 'demo';
      }
      finishInit();
    };
    s.onerror = function () { mode = 'demo'; finishInit(); };
    global.document.head.appendChild(s);
    // Seguridad: si el CDN no responde en 8 s, demo local (sin bloquear).
    setTimeout(function () { if (!readyDone) { mode = 'demo'; finishInit(); } }, 8000);
    return ready;
  }

  function demoLoad() {
    try {
      return JSON.parse(global.localStorage.getItem(DEMO_KEY) || '[]');
    } catch (e) { return []; }
  }
  function demoSave(list) {
    try { global.localStorage.setItem(DEMO_KEY, JSON.stringify(list)); } catch (e) {}
  }

  // ---- Escrituras por RPC (Sesión 27, endurecimiento) ----
  // Desde el 1 dic 2026 el rol anon NO puede leer ni escribir directo en
  // la tabla `reservations`: todo pasa por funciones RPC SECURITY DEFINER
  // con validación en el servidor (ver supabase-schema.sql, sección 8).
  // La página del cliente solo ve huecos ocupados (sin nombres ni
  // teléfonos); el panel lista las reservas por su propia RPC.
  // LÍMITE HONESTO: las RPC las puede llamar cualquiera con la anon key
  // (no hay autenticación todavía); lo que ya NO se puede es leer la
  // tabla entera, reescribir columnas a voluntad, borrar, ni reservar
  // con precio/duración/día inventados. La autenticación del dueño
  // (Supabase Auth) y el CAPTCHA quedan para después.
  function rpc(fn, params) {
    return supabaseClient.rpc(fn, params || {}).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return res.data;
    });
  }

  // Huecos ocupados (barbero, día, hora, duración) de las reservas
  // activas. Es lo único que necesita la página del cliente para
  // marcar "Ocupada" y comprobar solapes: sin nombres ni teléfonos.
  function loadOccupiedSlots() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return rpc('huecos_ocupados', {}).then(function (rows) {
          return (rows || []).map(function (r) {
            return { barber_id: r.barber_id, day: r.day, time: r.time, duration_minutes: r.duration_minutes, status: 'active' };
          });
        });
      }
      return demoLoad();
    });
  }

  // Lista completa de reservas (con nombre y teléfono): SOLO para el
  // panel del dueño. En la nube va por RPC, nunca por SELECT directo.
  function loadReservations() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return rpc('listar_reservas_panel', {}).then(function (rows) {
          return rows || [];
        });
      }
      return demoLoad();
    });
  }

  function loadBarbers() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('barbers').select('*').eq('active', true).order('name')
          .then(function (res) {
            if (res.error || !res.data || !res.data.length) return BARBERS;
            // La foto vive en el paquete (assets/), no en Supabase: se conserva
            // la foto local de cada barbero al mezclar con los datos de la nube.
            return res.data.map(function (b) {
              var local = barberById(b.id) || {};
              return { id: b.id, name: b.name, photo: local.photo || b.photo_url || null, pending: !!local.pending };
            });
          })
          .catch(function () { return BARBERS; });
      }
      return BARBERS;
    });
  }

  function saveReservation(r) {
    return ready.then(function () {
      var rec = {
        barber_id: r.barber_id || null,
        barber_name: r.barber_name || null,
        service: r.service,
        price: r.price,
        duration_minutes: r.duration_minutes,
        day: r.day,
        time: r.time,
        name: r.name,
        phone: r.phone || null,
        status: 'active',
        source: r.source || 'pagina-24k'
      };
      if (mode === 'supabase' && supabaseClient) {
        // La reserva se crea por RPC: el servidor valida barbero,
        // servicio, día, hora y solape, y toma precio y duración de la
        // tabla (nunca los que manda el navegador). Si choca con otra
        // cita, la RPC responde "Esa hora se acaba de ocupar, elige otra".
        return rpc('reservar_cita', {
          p_barber_id: r.barber_id,
          p_service_id: r.service_id || null,
          p_day: r.day,
          p_time: r.time,
          p_name: r.name,
          p_phone: r.phone || null
        }).then(function (data) {
          var id = data;
          if (id && typeof id === 'object') id = id.reservar_cita || id.id || null;
          rec.id = (typeof id === 'string' || typeof id === 'number') ? String(id) : null;
          return rec;
        });
      }
      rec.id = 'demo-' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
      rec.created_at = new Date().toISOString();
      var list = demoLoad();
      list.push(rec);
      demoSave(list);
      return rec;
    });
  }

  function cancelReservation(id) {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        // Cancelar solo cambia status a 'cancelled' (vía RPC): ya no se
        // puede reescribir barbero, día, hora ni reactivar citas.
        // LÍMITE: cualquiera con el id puede cancelar; la autenticación
        // del dueño queda para después. El enlace del panel es privado.
        return rpc('cancelar_cita', { p_id: id }).then(function () {});
      }
      var list = demoLoad().map(function (r) {
        if (String(r.id) === String(id)) r.status = 'cancelled';
        return r;
      });
      demoSave(list);
    });
  }

  // ---- Actividad EN VIVO "Agendando..." (como el "Escribiendo..." de WhatsApp) ----
  // Una fila por cliente que está eligiendo barbero, servicio, día, hora o
  // escribiendo su nombre. NO es una reserva y NO bloquea la hora: solo
  // avisa al dueño. Al confirmar la cita o al salir, se borra.
  // Si el cliente deja de moverle, caduca sola a los 30 s (ACTIVITY_TTL_MS).
  var ACTIVITY_TTL_MS = 30000;
  var ACTIVITY_HEARTBEAT_MS = 5000;
  var DEMO_ACTIVITY_KEY = 'barber24k_activity_demo';
  var ACTIVITY_SESSION_KEY = 'barber24k_activity_session';
  var activitySessionId = null;
  var activityTimer = null;

  function getActivitySessionId() {
    if (activitySessionId) return activitySessionId;
    try {
      activitySessionId = global.sessionStorage.getItem(ACTIVITY_SESSION_KEY);
      if (!activitySessionId) {
        activitySessionId = 'act-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 100000).toString(36);
        global.sessionStorage.setItem(ACTIVITY_SESSION_KEY, activitySessionId);
      }
    } catch (e) {
      activitySessionId = 'act-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 100000).toString(36);
    }
    return activitySessionId;
  }

  function activityHasAny(state) {
    if (!state) return false;
    return !!(state.barber_id || state.service || state.day || state.time || state.client_name);
  }

  function activityRecord(state) {
    return {
      id: getActivitySessionId(),
      barber_id: state.barber_id || null,
      barber_name: state.barber_name || null,
      service: state.service || null,
      day: state.day || null,
      time: state.time || null,
      client_name: state.client_name || null,
      status: 'agendando',
      updated_at: new Date().toISOString()
    };
  }

  function activityIsFresh(a) {
    if (!a || a.status !== 'agendando') return false;
    var t = Date.parse(a.updated_at);
    if (isNaN(t)) return false;
    return (Date.now() - t) <= ACTIVITY_TTL_MS;
  }

  // Crea o actualiza mi actividad. Si el estado está vacío (nada elegido),
  // la borra. Devuelve una promesa; nunca rompe la reserva si falla.
  function updateActivity(state) {
    return ready.then(function () {
      if (!activityHasAny(state)) return stopActivity();
      var rec = activityRecord(state);
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('booking_activity').upsert(rec, { onConflict: 'id' })
          .then(function (res) { if (res.error) throw new Error(res.error.message); })
          .catch(function () { /* sin red no se avisa; la reserva sigue funcionando */ });
      }
      var list = demoActivityLoad().filter(function (a) { return a.id !== rec.id; });
      list.push(rec);
      demoActivitySave(list);
    });
  }
  function startActivity(state) { return updateActivity(state); }

  function stopActivity() {
    return ready.then(function () {
      var id = getActivitySessionId();
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('booking_activity').delete().eq('id', id)
          .then(function () {})
          .catch(function () {});
      }
      demoActivitySave(demoActivityLoad().filter(function (a) { return a.id !== id; }));
    });
  }

  // Latido: mientras el formulario tiene algo elegido, re-publica la
  // actividad cada 5 s para que no caduque. getStateFn devuelve el estado
  // actual del formulario o null. Devuelve una función para pararlo.
  function startActivityHeartbeat(getStateFn) {
    stopActivityHeartbeat();
    activityTimer = setInterval(function () {
      var st = null;
      try { st = getStateFn(); } catch (e) { st = null; }
      if (activityHasAny(st)) updateActivity(st);
    }, ACTIVITY_HEARTBEAT_MS);
    return stopActivityHeartbeat;
  }
  function stopActivityHeartbeat() {
    if (activityTimer) { clearInterval(activityTimer); activityTimer = null; }
  }

  function demoActivityLoad() {
    try {
      var list = JSON.parse(global.localStorage.getItem(DEMO_ACTIVITY_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function demoActivitySave(list) {
    try { global.localStorage.setItem(DEMO_ACTIVITY_KEY, JSON.stringify(list)); } catch (e) {}
  }

  // Actividades frescas (menos de 30 s), ordenadas por la más reciente.
  function loadActivity() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return supabaseClient.from('booking_activity')
          .select('*').eq('status', 'agendando')
          .order('updated_at', { ascending: false })
          .then(function (res) {
            if (res.error) throw new Error(res.error.message);
            return (res.data || []).filter(activityIsFresh);
          });
      }
      return demoActivityLoad().filter(activityIsFresh)
        .sort(function (a, b) { return (b.updated_at || '') < (a.updated_at || '') ? -1 : 1; });
    });
  }

  function subscribeActivity(onChange) {
    ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        supabaseClient.channel('booking-activity-live')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_activity' }, onChange)
          .subscribe();
        return;
      }
      global.addEventListener('storage', onChange);
    });
    return function () {};
  }

  // Realtime: en Supabase, aviso cuando cambia la tabla; en demo, aviso local.
  function subscribeReservations(onChange) {
    ready.then(function () { subscribeNow(onChange); });
    return function () {};
  }
  function subscribeNow(onChange) {
    if (mode === 'supabase' && supabaseClient) {
      var ch = supabaseClient.channel('reservations-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, onChange)
        .subscribe();
      return function () { try { supabaseClient.removeChannel(ch); } catch (e) {} };
    }
    var handler = function () { onChange(); };
    global.addEventListener('storage', handler);
    return function () { global.removeEventListener('storage', handler); };
  }

  // ---- Bot editor por WhatsApp (simulador en el panel del dueño) ----
  // El dueño escribe como por WhatsApp ("Corte $200", "Promo: 2x1...") y
  // el bot responde con la vista previa del cambio; al confirmar, cambia
  // en la página y en la base. ESTO ES UN SIMULADOR dentro del panel:
  // el bot REAL de WhatsApp Business todavía no está conectado (necesita
  // número Business del dueño + verificación de Meta + webhook).
  // El bot REAL de Telegram se está haciendo aparte, en archivos nuevos.
  function normText(s) {
    return String(s || '').toLowerCase()
      .replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i')
      .replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n')
      .replace(/[^a-z0-9$:\.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var SERVICE_ALIASES = [
    { id: 'corte-barba-deluxe', names: ['corte y barba deluxe', 'corte barba deluxe', 'barba deluxe'] },
    { id: 'corte-deluxe', names: ['corte deluxe', 'corte de pelo deluxe', 'deluxe'] },
    { id: 'corte-barba', names: ['corte y barba', 'corte barba'] },
    { id: 'corte-nino', names: ['corte nino', 'corte de nino', 'nino'] },
    { id: 'diseno-greca', names: ['diseno o greca', 'diseno', 'greca'] },
    { id: 'toalla-caliente', names: ['toalla caliente', 'toalla'] },
    { id: 'cejas', names: ['alineado de cejas', 'cejas', 'ceja'] },
    { id: 'pigmento', names: ['aplicacion de pigmento', 'pigmento'] },
    { id: 'corte', names: ['corte de pelo', 'corte'] }
  ];
  function matchService(n) {
    for (var i = 0; i < SERVICE_ALIASES.length; i++) {
      for (var j = 0; j < SERVICE_ALIASES[i].names.length; j++) {
        if (n.indexOf(SERVICE_ALIASES[i].names[j]) !== -1) return serviceById(SERVICE_ALIASES[i].id);
      }
    }
    return null;
  }
  // "hasta las 6" = 18:00, "hasta las 2" = 14:00, "hasta las 12" = 12:00.
  // "abre a las 9" = 09:00. Con am/pm explícito, se respeta.
  function parseHour(token, isClose) {
    var m = String(token || '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (!m) return null;
    var h = parseInt(m[1], 10), min = m[2] ? parseInt(m[2], 10) : 0;
    if (m[3] === 'pm') { if (h < 12) h += 12; }
    else if (m[3] === 'am') { if (h === 12) h = 0; }
    else if (isClose) { if (h >= 1 && h <= 11) h += 12; }
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return (h < 10 ? '0' : '') + h + ':' + (min < 10 ? '0' : '') + min;
  }
  // Entiende el mensaje del dueño y devuelve una acción con su vista previa.
  // No cambia nada: el cambio se aplica solo al confirmar (applyBotAction).
  function parseBotCommand(rawText) {
    var text = String(rawText || '').trim();
    var n = normText(text);
    if (!n) return { type: 'unknown', preview: 'Escribe un cambio, por ejemplo: "Corte $200".' };
    // 1) Quitar promo
    if (n.indexOf('promo') !== -1 && /(quit|desactiv|apag|sin promo|borra)/.test(n)) {
      return { type: 'promo_off', preview: 'Se quita la promo actual. La página ya no va a mostrar promo. ¿Confirmo?' };
    }
    // 2) Poner promo (también "2x1..." sin la palabra promo)
    if (n.indexOf('promo') !== -1 || /2x1|3x2/.test(n)) {
      var ptxt = text.replace(/^\s*(pon|poner|activa|activar|nueva|agrega|agregar)?\s*promo\s*:?\s*/i, '').trim();
      if (!ptxt) return { type: 'unknown', preview: '¿Qué promo pongo? Escríbela completa, por ejemplo: "Promo: 2x1 en corte los martes".' };
      return { type: 'promo_set', text: ptxt, preview: 'Promo nueva: «' + ptxt + '». Se va a ver en el héroe de la página del cliente. ¿La activo?' };
    }
    // 3) Cambiar WhatsApp de citas
    if (n.indexOf('whatsapp') !== -1 || n.indexOf('whats') !== -1) {
      var digits = text.replace(/\D/g, '');
      if (digits.length >= 12) digits = digits.slice(-10);
      if (digits.length === 10) {
        return { type: 'whatsapp', number: digits, preview: 'El WhatsApp de citas cambia de ' + getWhatsApp().display + ' a ' + formatPhoneDisplay(digits) + '. ¿Confirmo?' };
      }
      return { type: 'unknown', preview: '¿A qué número lo cambio? Escríbelo con 10 dígitos, por ejemplo: "WhatsApp 311 123 4567".' };
    }
    // 4) Activar / desactivar un servicio
    var toggleM = n.match(/\b(desactiva|activa|apaga|prende|oculta|muestra)\b/);
    if (toggleM) {
      var tsvc = matchService(n);
      var off = toggleM[1] === 'desactiva' || toggleM[1] === 'apaga' || toggleM[1] === 'oculta';
      if (!tsvc) return { type: 'unknown', preview: '¿Qué servicio ' + (off ? 'desactivo' : 'activo') + '? Por ejemplo: "Desactiva corte niño".' };
      return { type: 'service_toggle', serviceId: tsvc.id, serviceName: tsvc.name, active: !off,
        preview: off
          ? '«' + tsvc.name + '» quedará desactivado: ya no se va a ver en la página ni se podrá reservar. ¿Confirmo?'
          : '«' + tsvc.name + '» vuelve a estar activo: se ve en la página y se puede reservar. ¿Confirmo?' };
    }
    // 5) Horario
    if (n.indexOf('horario') !== -1 || /hasta las|hasta la|cierra|abre|desde las/.test(n)) {
      var dayKey = null, dayLabel = '';
      if (n.indexOf('sabado') !== -1) { dayKey = 'sat'; dayLabel = 'el sábado'; }
      else if (n.indexOf('domingo') !== -1) { dayKey = 'sun'; dayLabel = 'el domingo'; }
      else if (/(lunes a viernes|entre semana|lun a vie|lunes|martes|miercoles|jueves|viernes)/.test(n)) { dayKey = 'weekday'; dayLabel = 'de lunes a viernes'; }
      var isClose = /(hasta las|hasta la|cierra)/.test(n);
      var isOpen = /(abre|desde las)/.test(n);
      var timeM = n.match(/(hasta las|hasta la|cierra a las|abre a las|desde las)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/);
      var time = timeM ? parseHour(timeM[2], isClose && !isOpen) : null;
      if (!dayKey || !time || (!isClose && !isOpen)) {
        return { type: 'unknown', preview: '¿Qué horario cambio? Por ejemplo: "Horario sábado hasta las 6" o "Horario lunes a viernes abre a las 9".' };
      }
      if (dayKey === 'sun' && !HOURS[0]) {
        return { type: 'unknown', preview: 'El domingo está cerrado. Si lo quieres abrir, dime desde qué hora y hasta qué hora, por ejemplo: "Domingo de 10 a 5".' };
      }
      return { type: isClose ? 'hours_close' : 'hours_open', day: dayKey, dayLabel: dayLabel, time: time,
        preview: 'Horario ' + dayLabel + ': ' + (isClose ? 'cierra' : 'abre') + ' a las ' + time + '. ' +
          (isClose ? 'Las citas ya agendadas después de esa hora no se mueven; solo ya no se podrá reservar más tarde. ' : '') + '¿Confirmo?' };
    }
    // 6) Precio de un servicio
    var svc = matchService(n);
    if (svc) {
      var pm = n.match(/\$?\s*(\d{2,4})\s*(pesos|mxn)?\b/);
      if (!pm) return { type: 'unknown', preview: '¿A cuánto pongo «' + svc.name + '»? Por ejemplo: "Corte $200".' };
      var price = parseInt(pm[1], 10);
      if (price < 10 || price > 2000) return { type: 'unknown', preview: 'Ese precio se ve raro ($' + price + '). Los precios van de $10 a $2,000. ¿Cuánto es en realidad?' };
      var old = serviceById(svc.id);
      var oldTxt = old && old.price != null ? formatPrice(old.price) : '$20–$50 (rango)';
      return { type: 'price', serviceId: svc.id, serviceName: svc.name, price: price,
        preview: '«' + svc.name + '»: ' + oldTxt + ' → ' + formatPrice(price) + '. ¿Confirmo el cambio?' };
    }
    return { type: 'unknown', preview: 'No entendí ese cambio. Prueba con: "Corte $200", "Promo: 2x1 en corte los martes", "Horario sábado hasta las 6" o "Desactiva corte niño".' };
  }
  function applyHoursAction(a) {
    var key = a.day === 'sat' ? 'hours_sat' : (a.day === 'sun' ? 'hours_sun' : 'hours_weekday');
    var s = currentSettings || DEFAULT_SETTINGS;
    var blocks = parseHoursBlocks(s[key]);
    if (!blocks) return Promise.resolve('Ese día no tiene horario para cambiar.');
    if (a.type === 'hours_close') {
      var last = blocks[blocks.length - 1];
      if (toMinutes(a.time) <= last[0]) return Promise.resolve('Esa hora de cierre (' + a.time + ') es antes de la apertura (' + fromMinutes(last[0]) + '). Dime otra hora.');
      last[1] = toMinutes(a.time);
    } else {
      var first = blocks[0];
      if (toMinutes(a.time) >= first[1]) return Promise.resolve('Esa hora de apertura (' + a.time + ') es después del cierre (' + fromMinutes(first[1]) + '). Dime otra hora.');
      first[0] = toMinutes(a.time);
    }
    return saveSetting(key, hoursBlocksToValue(blocks)).then(function () {
      return 'Listo, horario ' + a.dayLabel + ' actualizado: ' + getHoursText() + '. Ya se ve así en la página.';
    });
  }
  // Aplica una acción ya confirmada por el dueño. Devuelve el mensaje final.
  function applyBotAction(a) {
    if (!a || a.type === 'unknown') return Promise.resolve(a && a.preview ? a.preview : 'No entendí ese cambio.');
    if (a.type === 'price') {
      return saveServicePrice(a.serviceId, a.price, true).then(function () {
        return 'Listo, «' + a.serviceName + '» ahora cuesta ' + formatPrice(a.price) + '. Ya se ve así en la página del cliente.';
      });
    }
    if (a.type === 'promo_set') {
      return saveSetting('promo_text', a.text).then(function () { return saveSetting('promo_active', 'true'); })
        .then(function () { return 'Listo, promo activa: «' + a.text + '». Ya se ve en el héroe de la página.'; });
    }
    if (a.type === 'promo_off') {
      return saveSetting('promo_active', 'false').then(function () { return 'Listo, promo quitada. La página ya no muestra promo.'; });
    }
    if (a.type === 'service_toggle') {
      return toggleService(a.serviceId, a.active).then(function () {
        return a.active ? ('Listo, «' + a.serviceName + '» está activo otra vez.') : ('Listo, «' + a.serviceName + '» quedó desactivado.');
      });
    }
    if (a.type === 'hours_close' || a.type === 'hours_open') {
      return applyHoursAction(a);
    }
    if (a.type === 'whatsapp') {
      return saveSetting('whatsapp_citas', a.number).then(function () {
        return 'Listo, el WhatsApp de citas ahora es ' + formatPhoneDisplay(a.number) + '. Ya se ve así en la página.';
      });
    }
    return Promise.resolve('No entendí ese cambio.');
  }

  // Banner de estado de la base, para poner en pantalla sin fingir nada.
  function dbStatusText() {
    if (mode === 'supabase') return { mode: 'supabase', text: 'Base en la nube conectada (Supabase) · las reservas se guardan y aparecen en vivo.' };
    return { mode: 'demo', text: 'Base por conectar — modo demo local: las reservas solo se guardan en este navegador, NO están en la nube todavía. Pon las claves de Supabase en supabase-config.js para activar el vivo.' };
  }

  global.Barber24K = {
    BUSINESS: BUSINESS,
    SERVICES: SERVICES,
    BARBERS: BARBERS,
    barberById: barberById,
    loadBarbers: loadBarbers,
    HOURS: HOURS,
    toMinutes: toMinutes,
    fromMinutes: fromMinutes,
    formatPrice: formatPrice,
    serviceById: serviceById,
    availableStartTimes: availableStartTimes,
    dayHasHours: dayHasHours,
    localDateStr: localDateStr,
    overlaps: overlaps,
    freeStartTimes: freeStartTimes,
    initDb: initDb,
    dbMode: function () { return mode; },
    dbStatusText: dbStatusText,
    loadOccupiedSlots: loadOccupiedSlots,
    loadReservations: loadReservations,
    saveReservation: saveReservation,
    cancelReservation: cancelReservation,
    subscribeReservations: subscribeReservations,
    // Servicios y ajustes editables por el dueño (bot editor)
    loadServices: loadServices,
    getServices: getServices,
    saveServicePrice: saveServicePrice,
    toggleService: toggleService,
    loadSettings: loadSettings,
    saveSetting: saveSetting,
    getSettings: getSettings,
    getPromo: getPromo,
    getWhatsApp: getWhatsApp,
    getHoursText: getHoursText,
    subscribeSettings: subscribeSettings,
    parseBotCommand: parseBotCommand,
    applyBotAction: applyBotAction,
    // Actividad "Agendando..." en vivo
    startActivity: startActivity,
    updateActivity: updateActivity,
    stopActivity: stopActivity,
    loadActivity: loadActivity,
    subscribeActivity: subscribeActivity,
    startActivityHeartbeat: startActivityHeartbeat,
    stopActivityHeartbeat: stopActivityHeartbeat,
    ACTIVITY_TTL_MS: ACTIVITY_TTL_MS
  };
})(typeof window !== 'undefined' ? window : globalThis);
