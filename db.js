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

  // ---- Precios y servicios editables por el dueño (editor del panel) ----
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
      if (r.status && r.status !== 'active' && r.status !== 'confirmed') return false;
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

  // Aprobar: una cita pendiente ('active') pasa a 'confirmed'. La hora
  // sigue bloqueada igual que antes (huecos_ocupados cuenta las dos).
  function confirmReservation(id) {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return rpc('confirmar_cita', { p_id: id }).then(function () {});
      }
      var list = demoLoad().map(function (r) {
        if (String(r.id) === String(id) && (!r.status || r.status === 'active')) r.status = 'confirmed';
        return r;
      });
      demoSave(list);
    });
  }

  // Clientes del CRM: una fila por teléfono, con sus citas (sin cancelar).
  // Nombre del último registro, nº de citas, primera y última cita,
  // último servicio y total gastado.
  function loadClients() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return rpc('clientes_crm', {}).then(function (rows) { return rows || []; });
      }
      var byPhone = {};
      demoLoad().filter(function (r) { return r.status !== 'cancelled'; }).forEach(function (r) {
        var phone = String(r.phone || '').replace(/\D/g, '').slice(-10);
        if (!phone) return;
        var c = byPhone[phone] || (byPhone[phone] = { phone: phone, name: r.name, visits: 0, last_day: null, last_service: null, total_spent: 0, first_day: null });
        c.visits += 1;
        c.total_spent += (r.price || 0);
        if (!c.first_day || r.day < c.first_day) c.first_day = r.day;
        if (!c.last_day || r.day >= c.last_day) { c.last_day = r.day; c.last_service = r.service; if (r.name) c.name = r.name; }
      });
      return Object.keys(byPhone).map(function (k) { return byPhone[k]; })
        .sort(function (a, b) { return (b.last_day || '') < (a.last_day || '') ? -1 : 1; });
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

  // Banner de estado de la base, para poner en pantalla sin fingir nada.
  function dbStatusText() {
    if (mode === 'supabase') return { mode: 'supabase', text: 'Base en la nube conectada (Supabase) · las reservas se guardan y aparecen en vivo.' };
    return { mode: 'demo', text: 'Base por conectar — modo demo local: las reservas solo se guardan en este navegador, NO están en la nube todavía. Pon las claves de Supabase en supabase-config.js para activar el vivo.' };
  }

  // ---- PIN del panel del dueño (1 dic 2026) ----
  // El dueño entra con el PIN por defecto 123456 y el panel le pide
  // crear su propio PIN de 6 dígitos en automático. El PIN se guarda
  // como hash SHA-256 (sal 'panel-24k:') en settings.panel_pin_hash y
  // solo se puede cambiar conociendo el PIN actual (RPC cambiar_pin),
  // para que nadie lo sobreescriba a ciegas. La sesión queda guardada
  // en ESTE navegador (localStorage): entrar una vez en la computadora
  // y una vez en el celular basta; cada aparato guarda su sesión.
  // LÍMITE HONESTO: esto es una puerta blanda para el piloto, no un
  // login real. El hash se lee por la misma vía que los ajustes (anon),
  // así que un PIN de 6 dígitos se puede adivinar por fuerza bruta si
  // alguien consigue el enlace. El login con correo y clave (Supabase
  // Auth) es la versión fuerte y queda para después.
  var PIN_SALT = 'panel-24k:';
  var PIN_SESSION_KEY = 'barber24k_panel_session';
  var PIN_DEVICE_KEY = 'barber24k_panel_device';
  var DEFAULT_PIN = '123456';

  function sha256Hex(str) {
    if (global.crypto && global.crypto.subtle && global.crypto.subtle.digest) {
      var data = new TextEncoder().encode(str);
      return global.crypto.subtle.digest('SHA-256', data).then(function (buf) {
        var bytes = new Uint8Array(buf);
        var hex = '';
        for (var i = 0; i < bytes.length; i++) hex += ('0' + bytes[i].toString(16)).slice(-2);
        return hex;
      });
    }
    // Respaldo sin crypto.subtle (contexto no seguro): hash simple,
    // solo para que la puerta no se rompa; no es seguridad real.
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var j = 0; j < str.length; j++) {
      var ch = str.charCodeAt(j);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return Promise.resolve(('00000000' + (h2 >>> 0).toString(16)).slice(-8) + ('00000000' + (h1 >>> 0).toString(16)).slice(-8));
  }

  // Hash del PIN guardado (o null si la base todavía no tiene PIN).
  // En modo demo se siembra el PIN por defecto en este navegador.
  function getPinHash() {
    return ready.then(function () {
      if (mode === 'supabase' && supabaseClient) {
        return loadSettings().then(function (s) { return s.panel_pin_hash || null; });
      }
      var stored = {};
      try { stored = JSON.parse(global.localStorage.getItem(DEMO_SETTINGS_KEY) || '{}') || {}; } catch (e) { stored = {}; }
      if (!stored.panel_pin_hash) {
        return sha256Hex(PIN_SALT + DEFAULT_PIN).then(function (h) {
          stored.panel_pin_hash = h;
          try { global.localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(stored)); } catch (e) {}
          return h;
        });
      }
      return stored.panel_pin_hash;
    });
  }

  // Cambia el PIN: exige el PIN actual (texto) y el nuevo (6 dígitos,
  // distinto del 123456). En la nube lo valida la RPC cambiar_pin.
  function changePin(currentPin, newPin) {
    if (!/^\d{6}$/.test(String(newPin || ''))) return Promise.reject(new Error('El nuevo PIN tiene 6 dígitos.'));
    if (String(newPin) === DEFAULT_PIN) return Promise.reject(new Error('Ese es el PIN por defecto. Elige otro.'));
    return ready.then(function () {
      return sha256Hex(PIN_SALT + String(currentPin)).then(function (curHash) {
        return sha256Hex(PIN_SALT + String(newPin)).then(function (newHash) {
          if (mode === 'supabase' && supabaseClient) {
            return rpc('cambiar_pin', { p_actual_hash: curHash, p_nuevo_hash: newHash }).then(function () { return newHash; });
          }
          var stored = {};
          try { stored = JSON.parse(global.localStorage.getItem(DEMO_SETTINGS_KEY) || '{}') || {}; } catch (e) { stored = {}; }
          if (stored.panel_pin_hash && stored.panel_pin_hash !== curHash) throw new Error('PIN actual incorrecto.');
          stored.panel_pin_hash = newHash;
          try { global.localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(stored)); } catch (e) {}
          return newHash;
        });
      });
    });
  }

  function getPanelDeviceId() {
    var id = null;
    try {
      id = global.localStorage.getItem(PIN_DEVICE_KEY);
      if (!id) {
        id = 'dev-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 100000).toString(36);
        global.localStorage.setItem(PIN_DEVICE_KEY, id);
      }
    } catch (e) {
      id = 'dev-' + Date.now().toString(36);
    }
    return id;
  }
  // Guarda la sesión de ESTE aparato: con el hash del PIN y el id del
  // aparato se genera un token; si el PIN cambia, la sesión caduca.
  function savePanelSession(pinHash) {
    return sha256Hex(pinHash + ':' + getPanelDeviceId()).then(function (tok) {
      try { global.localStorage.setItem(PIN_SESSION_KEY, tok); } catch (e) {}
    });
  }
  function hasPanelSession(pinHash) {
    var saved = null;
    try { saved = global.localStorage.getItem(PIN_SESSION_KEY); } catch (e) {}
    if (!saved) return Promise.resolve(false);
    return sha256Hex(pinHash + ':' + getPanelDeviceId()).then(function (tok) { return tok === saved; });
  }
  function clearPanelSession() {
    try { global.localStorage.removeItem(PIN_SESSION_KEY); } catch (e) {}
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
    confirmReservation: confirmReservation,
    loadClients: loadClients,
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
    // PIN del panel del dueño
    PIN_SALT: PIN_SALT,
    DEFAULT_PIN: DEFAULT_PIN,
    sha256Hex: sha256Hex,
    getPinHash: getPinHash,
    changePin: changePin,
    savePanelSession: savePanelSession,
    hasPanelSession: hasPanelSession,
    clearPanelSession: clearPanelSession,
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
