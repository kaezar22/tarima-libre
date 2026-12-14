"use server";
import { revalidatePath } from "next/cache";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { codigoCorto, qrPng } from "@/lib/qr";
import { enlaceRegistro, enviarInstruccionesPago, enviarQr } from "@/lib/correo";
import { cuentaPago, montoUnico, pagosConfigurados, precioDe } from "@/lib/pagos";
import { POLITICA_VERSION, QR_PREFIJO } from "@/lib/config";
import { fechaLarga } from "@/lib/fechas";
import { txt, volver } from "./util";

export async function crearInvitacion(fd: FormData) {
  const u = await auth.exigir("promotor");
  const prom = await m.promotorDeUsuario(u.usuario_id);
  if (!prom) volver("/perfil", { error: "Completa tu perfil de promotor primero." });
  const e = await m.evento(txt(fd, "evento_id", 40));
  if (!e || e.estado !== "ACEPTADA" || !e.promotores.some((p) => p.promotor_id === prom.promotor_id)) {
    volver("/qr", { error: "Solo puedes crear invitaciones para tus eventos confirmados." });
  }
  const existente = (await db.filtrar("invitaciones", { evento_id: e.evento_id, promotor_id: prom.promotor_id }, true))[0];
  if (existente) volver(`/qr?inv=${existente.codigo}`);
  const bs = await m.beneficiosDe(e.espacio_id);
  let codigo = codigoCorto();
  while (await db.obtener("invitaciones", codigo, true)) codigo = codigoCorto();
  await db.agregar("invitaciones", {
    codigo, evento_id: e.evento_id, promotor_id: prom.promotor_id,
    nombre_artista: txt(fd, "nombre_artista", 120) || prom.nombre,
    beneficio: bs.publico.map((b) => b.texto).join(" · "), activa: "SI",
  });
  revalidatePath("/qr");
  volver(`/qr?inv=${codigo}`, { ok: "Invitación creada. Compártela con tus seguidores." });
}

export async function registrarSeguidor(fd: FormData) {
  let codigo = txt(fd, "codigo", 12).toUpperCase();
  let inv = await db.obtener("invitaciones", codigo);
  const base = `/qr/${codigo}`;
  if (!inv || inv.activa !== "SI") volver(base, { error: "Esta invitación no existe o ya no está activa." });
  // En el enlace directo del evento, el comprador puede escribir el código de su promotor
  const codProm = txt(fd, "codigo_promotor", 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!inv.promotor_id && codProm) {
    const invProm = await db.obtener("invitaciones", codProm, true);
    if (!invProm || invProm.evento_id !== inv.evento_id || invProm.activa !== "SI" || !invProm.promotor_id) {
      volver(`${base}?nombre=${encodeURIComponent(txt(fd, "nombre", 120))}&email=${encodeURIComponent(txt(fd, "email", 200))}&celular=${encodeURIComponent(txt(fd, "celular", 30))}&identificacion=${encodeURIComponent(txt(fd, "identificacion", 20))}`,
        { error: "Ese código de promotor no es válido para este evento. Revísalo o déjalo vacío." });
    }
    inv = invProm; codigo = invProm.codigo;
  }
  const e = await m.evento(inv.evento_id);
  if (!e || !["ACEPTADA", "PENDIENTE"].includes(e.estado)) volver(base, { error: "El registro para este evento ya cerró." });
  const nombre = txt(fd, "nombre", 120), email = txt(fd, "email", 200).toLowerCase(), celular = txt(fd, "celular", 30);
  const identificacion = txt(fd, "identificacion", 20).replace(/[^\dA-Za-z]/g, "").toUpperCase();
  const q = `${base}?nombre=${encodeURIComponent(nombre)}&email=${encodeURIComponent(email)}&celular=${encodeURIComponent(celular)}&identificacion=${encodeURIComponent(identificacion)}${codProm ? `&codigo_promotor=${codProm}` : ""}`;
  if (nombre.length < 2) volver(q, { error: "Escribe tu nombre." });
  if (!auth.emailValido(email)) volver(q, { error: "Revisa tu correo." });
  if (celular.replace(/\D/g, "").length < 7) volver(q, { error: "Revisa tu celular." });
  if (identificacion.length < 5) volver(q, { error: "Escribe tu número de identificación." });
  if (fd.get("acepta") !== "on") volver(q, { error: "Debes aceptar la política de datos para registrarte." });
  const previo = (await db.filtrar("registros", { evento_id: e.evento_id }, true)).find((r) => r.email === email);
  if (previo) volver(`${base}/listo?r=${previo.registro_id}`, { ok: "Ya tenías un registro para este evento: aquí está su estado." });

  const precio = precioDe(e);
  let monto = 0;
  if (precio > 0) {
    if (!pagosConfigurados()) volver(q, { error: "La venta de entradas aún no está habilitada. Escríbenos a pagos@tarimalibre.com." });
    try { monto = await montoUnico(precio); } catch (err) { volver(q, { error: err instanceof Error ? err.message : "Intenta de nuevo." }); }
  }
  const reg = await db.agregar("registros", {
    codigo, evento_id: e.evento_id, promotor_id: inv.promotor_id, nombre, email, celular, identificacion,
    acepta_politica: "SI", version_politica: POLITICA_VERSION,
    estado_pago: precio > 0 ? "PENDIENTE" : "GRATIS", monto: monto ? String(monto) : "",
  });
  if (precio > 0) {
    const c = cuentaPago();
    const enviado = await enviarInstruccionesPago({
      para: email, nombre, evento: e.nombre, monto: m.pesos(monto), llave: c.llave, titular: c.titular, identificacion, correoPagos: c.correo,
      enlace: enlaceRegistro(codigo, reg.registro_id),
    });
    await db.actualizar("registros", reg.registro_id, { email_enviado: enviado === "SI" ? "INSTRUCCIONES" : enviado });
    volver(`${base}/listo?r=${reg.registro_id}`);
  }
  const enviado = await enviarQr({
    para: email, nombre, evento: e.nombre, fecha: `${fechaLarga(e.fecha)} ${e.hora}`.trim(),
    lugar: m.lugarDe(e), beneficio: inv.beneficio,
    png: await qrPng(QR_PREFIJO + reg.registro_id), codigo: reg.registro_id.toUpperCase(),
  });
  await db.actualizar("registros", reg.registro_id, { email_enviado: enviado });
  volver(`${base}/listo?r=${reg.registro_id}`);
}
