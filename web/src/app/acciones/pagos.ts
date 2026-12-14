"use server";
import { revalidatePath } from "next/cache";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { aprobar, conciliar, listoParaAprobar, rechazar, releer } from "@/lib/pagos";
import { asignarCorreo, revisarBuzon } from "@/lib/buzon";
import { enlaceRegistro } from "@/lib/correo";
import { txt, volver } from "./util";

export async function aprobarPago(fd: FormData) {
  const u = await auth.exigir("admin");
  const ids = fd.getAll("registro_id").map(String).filter(Boolean);
  for (const id of ids) await aprobar(id, u.email);
  revalidatePath("/admin/pagos");
  volver("/admin/pagos", { ok: ids.length === 1 ? "Pago aprobado: el QR va en camino." : `${ids.length} pagos aprobados: los QR van en camino.` });
}

export async function rechazarPago(fd: FormData) {
  const u = await auth.exigir("admin");
  const id = txt(fd, "registro_id", 40);
  const r = await db.obtener("registros", id, true);
  if (!r) volver("/admin/pagos", { error: "Registro no encontrado." });
  await rechazar(id, u.email, txt(fd, "motivo", 300), enlaceRegistro(r.codigo, id));
  revalidatePath("/admin/pagos");
  volver("/admin/pagos", { ok: "Pago rechazado. Le avisamos al comprador para que suba otro comprobante." });
}

export async function conciliarArchivo(fd: FormData) {
  await auth.exigir("admin");
  const f = fd.get("archivo");
  let texto = txt(fd, "texto", 200_000);
  if (f instanceof File && f.size) texto += "\n" + (await f.text()).slice(0, 2_000_000);
  if (!texto.trim()) volver("/admin/pagos", { error: "Sube el archivo de movimientos (CSV) o pega las filas." });
  const r = await conciliar(texto);
  if (!r.coincidencias.length) volver("/admin/pagos", { error: `No encontré pagos pendientes con esos montos (revisé ${r.lineas} filas y ${r.abiertos} pagos abiertos).` });
  const qs = new URLSearchParams({ conciliados: r.coincidencias.map((c) => c.registro_id).join(",") });
  volver(`/admin/pagos?${qs}`, { ok: `Encontré ${r.coincidencias.length} pago(s) que cuadran con el archivo. Revísalos y apruébalos.` });
}

export async function cambiarPrecio(fd: FormData) {
  const u = await auth.exigir("espacio", "admin");
  const e = await m.evento(txt(fd, "evento_id", 40));
  if (!e) volver("/eventos", { error: "Evento no encontrado." });
  if (u.rol === "espacio" && e.espacio?.usuario_id !== u.usuario_id) volver(`/eventos/${e.evento_id}`, { error: "Solo el espacio del evento puede poner el precio." });
  if (!["PENDIENTE", "ACEPTADA"].includes(e.estado)) volver(`/eventos/${e.evento_id}`, { error: "Este evento ya no admite cambios de precio." });
  const precio = Math.max(0, parseInt(txt(fd, "precio", 12).replace(/\D/g, "") || "0", 10));
  await db.actualizar("eventos", e.evento_id, { precio: String(precio) });
  revalidatePath(`/eventos/${e.evento_id}`);
  volver(`/eventos/${e.evento_id}`, { ok: precio ? `Precio de la entrada: ${m.pesos(precio)}.` : "Entrada gratis (solo registro)." });
}

export async function aprobarListos() {
  const u = await auth.exigir("admin");
  const listos = (await db.leer("registros", true)).filter(listoParaAprobar);
  for (const r of listos) await aprobar(r.registro_id, u.email);
  revalidatePath("/admin/pagos");
  volver("/admin/pagos", { ok: listos.length ? `${listos.length} pago(s) aprobados: los QR van en camino.` : "No había pagos listos para aprobar." });
}

export async function revisarCorreos() {
  await auth.exigir("admin");
  let r;
  try { r = await revisarBuzon(); } catch (e) {
    volver("/admin/pagos", { error: `No pude leer el correo: ${e instanceof Error ? e.message : e}. Revisa que IMAP esté activo en Gmail.` });
  }
  revalidatePath("/admin/pagos");
  const partes = [`${r.revisados} correo(s) nuevos`, `${r.asignados} asignados a su compra`];
  if (r.sinCoincidencia) partes.push(`${r.sinCoincidencia} sin coincidencia`);
  if (r.sinAdjunto) partes.push(`${r.sinAdjunto} sin comprobante adjunto`);
  volver("/admin/pagos", r.errores.length ? { error: `${partes.join(", ")}. Errores: ${r.errores.join("; ")}` } : { ok: `${partes.join(", ")}.` });
}

export async function asignarCorreoManual(fd: FormData) {
  await auth.exigir("admin");
  const dato = txt(fd, "dato", 40).replace(/[^\d]/g, "");
  const abiertos = (await db.leer("registros", true)).filter((r) => ["PENDIENTE", "RECHAZADO", "EN_REVISION"].includes(r.estado_pago));
  const cands = abiertos.filter((r) => String(r.monto) === dato || String(r.identificacion).replace(/\D/g, "") === dato);
  if (cands.length !== 1) volver("/admin/pagos", { error: cands.length ? "Hay varias compras con ese dato: usa el monto único." : "No encontré una compra abierta con ese monto o identificación." });
  try { await asignarCorreo(txt(fd, "correo_id", 40), cands[0]); } catch (e) {
    volver("/admin/pagos", { error: e instanceof Error ? e.message : "No se pudo asignar." });
  }
  revalidatePath("/admin/pagos");
  volver("/admin/pagos", { ok: `Comprobante asignado a ${cands[0].nombre}. Ya está en revisión.` });
}

export async function releerComprobante(fd: FormData) {
  await auth.exigir("admin");
  const r = await db.obtener("registros", txt(fd, "registro_id", 40), true);
  if (!r) volver("/admin/pagos", { error: "Registro no encontrado." });
  try { await releer(r); } catch (e) { volver("/admin/pagos", { error: e instanceof Error ? e.message : "No se pudo leer." }); }
  revalidatePath("/admin/pagos");
  volver("/admin/pagos", { ok: `Comprobante de ${r.nombre} leído de nuevo.` });
}
