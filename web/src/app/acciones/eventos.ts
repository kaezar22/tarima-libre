"use server";
import { revalidatePath } from "next/cache";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import {
  COMISION_PLATAFORMA, DIAS_MIN_PUBLICAR, GENEROS, TIPOS_EVENTO, type Fila,
} from "@/lib/config";
import { hoy, sumarDias } from "@/lib/fechas";
import { desdeDataUrl, subirImagen } from "@/lib/fotos";
import { entero, txt, volver } from "./util";

async function cargar(eventoId: string, u: Fila) {
  const e = await m.evento(eventoId);
  if (!e) volver("/eventos", { error: "El evento no existe." });
  const esEspacio = u.rol === "espacio" && e.espacio?.usuario_id === u.usuario_id;
  const prom = u.rol === "promotor" ? await m.promotorDeUsuario(u.usuario_id) : undefined;
  const ep = prom ? e.promotores.find((p) => p.promotor_id === prom.promotor_id) : undefined;
  return { e, esEspacio, prom, ep, esAdmin: u.rol === "admin" };
}

export async function proponer(fd: FormData) {
  const u = await auth.exigir("promotor");
  const prom = await m.promotorDeUsuario(u.usuario_id);
  const espacioId = txt(fd, "espacio_id", 40);
  const volverA = `/eventos/nuevo?espacio=${espacioId}`;
  if (!prom) volver("/perfil", { error: "Completa tu perfil de promotor antes de proponer eventos." });
  const espacio = await db.obtener("espacios", espacioId);
  if (!espacio || espacio.verificado !== "SI") volver("/espacios", { error: "Ese espacio no está disponible." });
  const nombre = txt(fd, "nombre", 120), fecha = txt(fd, "fecha", 10);
  if (nombre.length < 3) volver(volverA, { error: "Ponle un nombre al evento." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy()) volver(volverA, { error: "Elige una fecha de hoy en adelante." });
  const copromotores = fd.getAll("copromotor").map(String).filter((id) => id && id !== prom.promotor_id)
    .map((id) => ({ promotorId: id, prometidos: Math.max(0, entero(fd, `prometidos_${id}`, 0)) }));
  const ev = await m.crearPropuesta({
    espacioId, promotorId: prom.promotor_id, nombre, fecha, hora: txt(fd, "hora", 20),
    genero: GENEROS.includes(txt(fd, "genero")) ? txt(fd, "genero") : "Otro",
    artistas: txt(fd, "artistas", 300), mensaje: txt(fd, "mensaje", 1000),
    prometidos: Math.max(1, entero(fd, "prometidos", 50)), copromotores,
  });
  revalidatePath("/", "layout");
  volver(`/eventos/${ev.evento_id}`, { ok: "Propuesta enviada. Te avisaremos cuando el espacio responda." });
}

export async function responder(fd: FormData) {
  const u = await auth.exigir("espacio", "admin");
  const { e, esEspacio, esAdmin } = await cargar(txt(fd, "evento_id", 40), u);
  if (!(esEspacio || esAdmin) || e.estado !== "PENDIENTE") volver(`/eventos/${e.evento_id}`, { error: "No puedes responder esta propuesta." });
  const acepta = txt(fd, "decision") === "aceptar";
  await db.actualizar("eventos", e.evento_id, { estado: acepta ? "ACEPTADA" : "RECHAZADA", respuesta: txt(fd, "respuesta", 500) });
  revalidatePath("/", "layout");
  volver(`/eventos/${e.evento_id}`, { ok: acepta ? "Evento confirmado." : "Propuesta rechazada." });
}

export async function cancelar(fd: FormData) {
  const u = await auth.exigir();
  const { e, esEspacio, ep, esAdmin } = await cargar(txt(fd, "evento_id", 40), u);
  const puede = esAdmin || esEspacio || ep?.rol === "principal";
  if (!puede || !["PENDIENTE", "ACEPTADA"].includes(e.estado)) volver(`/eventos/${e.evento_id}`, { error: "No puedes cancelar este evento." });
  await db.actualizar("eventos", e.evento_id, { estado: "CANCELADA", respuesta: e.respuesta || `Cancelado por ${u.nombre}` });
  revalidatePath("/", "layout");
  volver(`/eventos/${e.evento_id}`, { ok: "Evento cancelado." });
}

export async function realizar(fd: FormData) {
  const u = await auth.exigir("espacio", "admin");
  const { e, esEspacio, esAdmin } = await cargar(txt(fd, "evento_id", 40), u);
  if (!(esEspacio || esAdmin) || e.estado !== "ACEPTADA") volver(`/eventos/${e.evento_id}`, { error: "No puedes cerrar este evento." });
  if (e.fecha > hoy()) volver(`/eventos/${e.evento_id}`, { error: "Podrás marcarlo como realizado desde el día del evento." });
  const manual: Record<string, number> = {};
  for (const ep of e.promotores) manual[ep.promotor_id] = Math.max(0, entero(fd, `reales_${ep.promotor_id}`, 0));
  await m.marcarRealizado(e.evento_id, manual);
  revalidatePath("/", "layout");
  volver(`/eventos/${e.evento_id}`, { ok: "Evento cerrado. Ya pueden calificarse." });
}

export async function calificar(fd: FormData) {
  const u = await auth.exigir("espacio", "promotor");
  const { e, esEspacio, prom, ep } = await cargar(txt(fd, "evento_id", 40), u);
  const aId = txt(fd, "a_id", 40);
  if (e.estado !== "REALIZADA") volver(`/eventos/${e.evento_id}`, { error: "Solo se califican eventos realizados." });
  let deTipo: string, deId: string, aTipo: string;
  if (esEspacio && e.promotores.some((p) => p.promotor_id === aId)) {
    deTipo = "espacio"; deId = e.espacio_id; aTipo = "promotor";
  } else if (prom && ep && aId === e.espacio_id) {
    deTipo = "promotor"; deId = prom.promotor_id; aTipo = "espacio";
  } else {
    volver(`/eventos/${e.evento_id}`, { error: "No puedes calificar en este evento." });
  }
  if (await m.yaCalifico(e.evento_id, deTipo, deId, aId)) volver(`/eventos/${e.evento_id}`, { error: "Ya calificaste." });
  const p = (k: string) => String(Math.min(5, Math.max(1, entero(fd, k, 4))));
  await db.agregar("calificaciones", {
    evento_id: e.evento_id, de_tipo: deTipo, de_id: deId, a_tipo: aTipo, a_id: aId,
    general: p("general"), cumplimiento: p("cumplimiento"), comunicacion: p("comunicacion"), calidad: p("calidad"),
    observaciones: txt(fd, "observaciones", 600),
  });
  revalidatePath("/", "layout");
  volver(`/eventos/${e.evento_id}`, { ok: "¡Gracias por calificar!" });
}

// ---------------------------------------------------------------------------
// Modelo de la guía
// ---------------------------------------------------------------------------
/** El productor o establecimiento publica su evento (mínimo 15 días antes). */
export async function publicar(fd: FormData) {
  const u = await auth.exigir("espacio");
  const esp = await m.espacioDeUsuario(u.usuario_id);
  const ir = "/eventos/publicar";
  if (!esp) volver("/mi-espacio?tab=datos", { error: "Primero completa los datos de tu cuenta." });
  if (esp.verificado !== "SI") volver(ir, { error: "Tu cuenta aún no está verificada. Te avisaremos cuando puedas publicar." });
  const nombre = txt(fd, "nombre", 120), fecha = txt(fd, "fecha", 10), hora = txt(fd, "hora", 5);
  const descripcion = txt(fd, "descripcion", 1500), lugar = txt(fd, "lugar", 200), llave = txt(fd, "llave_pago", 120);
  const precio = Math.max(0, entero(fd, "precio", 0));
  const comision = Math.max(0, entero(fd, "comision", 0));
  const capacidad = Math.max(0, entero(fd, "capacidad", 0));
  const minimo = sumarDias(hoy(), DIAS_MIN_PUBLICAR);
  if (nombre.length < 3) volver(ir, { error: "Ponle un nombre al evento." });
  if (descripcion.length < 20) volver(ir, { error: "Describe el evento (mínimo 20 caracteres)." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < minimo) volver(ir, { error: DIAS_MIN_PUBLICAR > 0 ? `Los eventos se publican con al menos ${DIAS_MIN_PUBLICAR} días de anticipación (desde el ${minimo}).` : "La fecha del evento no puede ser anterior a hoy." });
  if (!/^\d{2}:\d{2}$/.test(hora)) volver(ir, { error: "Escribe la hora de inicio." });
  if (capacidad < 1) volver(ir, { error: "Escribe la capacidad del lugar." });
  if (comision + COMISION_PLATAFORMA > 100) volver(ir, { error: "La comisión del promotor es demasiado alta." });
  if (precio > 0 && llave.length < 5) volver(ir, { error: "Escribe la llave de pago donde recibirás el dinero de las ventas." });
  if (fd.get("normas") !== "on") volver(ir, { error: "Debes confirmar que el evento cumple la normativa y tiene sus permisos." });
  const buf = desdeDataUrl(txt(fd, "imagen", 4_000_000));
  if (!buf) volver(ir, { error: "Elige la imagen promocional del evento." });
  if (buf.length > 3 * 1024 * 1024) volver(ir, { error: "La imagen pesa demasiado." });
  let imagen = "";
  try {
    imagen = (await subirImagen(buf, `eventos/${esp.espacio_id}`, esp.espacio_id)).url;
  } catch (err) {
    volver(ir, { error: err instanceof Error ? err.message : "No se pudo subir la imagen." });
  }
  const ev = await db.agregar("eventos", {
    espacio_id: esp.espacio_id, nombre, fecha, hora, descripcion, lugar,
    genero: GENEROS.includes(txt(fd, "genero")) ? txt(fd, "genero") : "Otro",
    tipo_evento: TIPOS_EVENTO.includes(txt(fd, "tipo_evento")) ? txt(fd, "tipo_evento") : "Otro",
    artistas: txt(fd, "artistas", 300), capacidad: String(capacidad), imagen,
    precio: String(precio), comision_promotor: String(comision), beneficio_promotor: txt(fd, "beneficio", 200),
    llave_pago: llave, estado: "ACEPTADA", origen: "productor", creado_por: u.usuario_id, asistentes_esperados: "",
  });
  if (llave && !esp.llave_pago) await db.actualizar("espacios", esp.espacio_id, { llave_pago: llave });
  await m.invitacionDirecta({ ...ev, espacio: esp });
  revalidatePath("/", "layout");
  volver(`/eventos/${ev.evento_id}`, { ok: "¡Evento publicado! Los promotores ya pueden inscribirse." });
}

/** El promotor se inscribe a un evento publicado y recibe su código. */
export async function inscribirse(fd: FormData) {
  const u = await auth.exigir("promotor");
  const prom = await m.promotorDeUsuario(u.usuario_id);
  if (!prom) volver("/perfil", { error: "Completa tu perfil de promotor antes de inscribirte." });
  const e = await m.evento(txt(fd, "evento_id", 40));
  if (!e) volver("/promocionar", { error: "El evento no existe." });
  if (e.promotores.some((p) => p.promotor_id === prom.promotor_id)) volver("/qr");
  if (!m.inscripcionAbierta(e)) volver(`/eventos/${e.evento_id}`, { error: "Las inscripciones para este evento ya cerraron." });
  const inv = await m.inscribir(e, prom);
  revalidatePath("/", "layout");
  volver(`/qr?inv=${inv.codigo}`, { ok: "¡Inscrito! Este es tu código: compártelo con tus seguidores." });
}

/** El productor ajusta la comisión que ofrece a un promotor en particular. */
export async function cambiarComision(fd: FormData) {
  const u = await auth.exigir("espacio", "admin");
  const { e, esEspacio, esAdmin } = await cargar(txt(fd, "evento_id", 40), u);
  const ir = `/eventos/${e.evento_id}`;
  if (!(esEspacio || esAdmin) || !m.esPublicado(e)) volver(ir, { error: "No puedes cambiar comisiones en este evento." });
  const pct = entero(fd, "comision", -1);
  if (pct < 0 || pct + COMISION_PLATAFORMA > 100) volver(ir, { error: "Escribe un porcentaje válido." });
  const ep = e.promotores.find((p) => p.ep_id === txt(fd, "ep_id", 40));
  if (!ep) volver(ir, { error: "Ese promotor no está inscrito." });
  await db.actualizar("evento_promotores", ep.ep_id, { comision: String(pct) });
  revalidatePath("/", "layout");
  volver(ir, { ok: `Comisión de ${ep.promotor?.nombre ?? "el promotor"}: ${pct} %.` });
}
