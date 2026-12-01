# Barberos de 24K Goldn Barber Shop — nombres por confirmar

**Fecha:** 30 nov 2026
**Dato verificado:** tienen CINCO barberos (Miguel, 30 nov 2026, estando en la barbería).
**Nombres: NO confirmados. NO inventar.**

## Lo que sí está verificado

- **Dorado** es uno de los 5. Es el nombre que aparece en el perfil de Instagram
  [@24k_goldn_barber_shop](https://www.instagram.com/24k_goldn_barber_shop/)
  (nombre "Dorado", bio "24K🪙", 11,837 seguidores, 126 publicaciones,
  consultado 30 nov 2026 18:30). Es la cara del negocio en Instagram y el
  maestro del Curso de Barbería Profesional.
- No se encontró ningún otro nombre de barbero verificado:
  - En los 55 posts recientes de Instagram revisados (30 nov 2026) solo hay
    una mención con @: **@johan_barajas_**, etiquetado en un post de un corte
    "Mullet fade" del 16 ago 2025. Eso lo marca como cliente/modelo del corte,
    **NO como barbero del local**. Por eso NO se usa como barbero.
  - En HeyGoldie ([book.heygoldie.com/24K-Goldn-Barber-Shop](https://book.heygoldie.com/24K-Goldn-Barber-Shop),
    consultado 30 nov 2026) no aparecen nombres de barberos, solo servicios.
  - La búsqueda web "24K Goldn Barber Shop barberos Dorado equipo Tepic"
    (30 nov 2026) no devolvió nombres de los otros barberos.

## Nombres recibidos de Miguel en la barbería, 30 nov 19:05-19:06

- **Néstor** — foto `assets/barbero-nestor.jpg` (camiseta blanca, tatuajes en cuello y brazo, cortando a un cliente con capa rosa). Miguel escribió "Nestor dorado".
- **Erick** — foto `assets/barbero-erick.jpg` (sudadera rosa, cortando a un cliente con capa de retratos). Miguel escribió "Erick dorado".
- **Abrahm Martínez** — foto `assets/barbero-abrahm.jpg` (polo negro, tatuaje en el antebrazo, cortando con tijera). Miguel escribió "Abrahm Martínez", así, con h y con apellido Martínez.
- **Dafnne** — foto `assets/barbero-dafnne.jpg` (selfie en espejo, polo negro, cadena con cruz). Miguel escribió "Dafnne", así, con doble f.
- **Jonathan Shavez** — foto `assets/barbero-jonathan.jpg` (blanco y negro, recorte ovalado, cortando a un cliente con capa; cara difuminada). Miguel escribió "Jonathan shavez. El que faltaba", 30 nov 19:50. Así queda escrito: Shavez, no corregido a Chávez sin que él lo pida.
- **Aclarado 30 nov 19:50: LOS 5 ESTÁN COMPLETOS.** Dorado NO es uno de los 5 barberos: es el nombre del perfil @24k_goldn_barber_shop y del dueño / la marca del local. El "dorado" de los dos primeros mensajes era la marca, no el apellido.

## Los 5 barberos — COMPLETOS, sin placeholders

| id | Nombre | Foto |
|---|---|---|
| barbero-1 | Néstor | `assets/barbero-nestor.jpg` |
| barbero-2 | Erick | `assets/barbero-erick.jpg` |
| barbero-3 | Abrahm Martínez | `assets/barbero-abrahm.jpg` |
| barbero-4 | Dafnne | `assets/barbero-dafnne.jpg` |
| barbero-5 | Jonathan Shavez | `assets/barbero-jonathan.jpg` |

## Qué hacer antes de presentar al dueño

1. Preguntar al dueño los 5 nombres reales y cuál de los 5 es Dorado
   (o confirmar en su Instagram / en el local).
2. Reemplazar los 5 nombres en TRES lugares:
   - `db.js` → lista `BARBERS`
   - Supabase → tabla `barbers` (`update barbers set name='...' where id='barbero-N';`)
   - Este archivo → marcar los nombres como verificados, con fuente y fecha.
3. No presentar la página con "Barbero 1–5" como si fueran nombres reales:
   es un placeholder visible, a propósito, para que no se presente inventado.

## Mejor que Goldie, en este punto

Goldie no deja elegir barbero por nombre en la página de 24K (solo servicios).
Aquí el cliente elige barbero ANTES que día y hora, y el bloqueo es POR BARBERO:
si el Barbero 1 está ocupado a las 10:00, el Barbero 2 sigue libre a las 10:00.
En el panel, el dueño filtra por barbero y por día, y cada barbero ve solo sus citas.
