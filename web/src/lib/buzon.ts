// Lee los comprobantes que llegan por correo a pagos@tarimalibre.com.
// Porkbun reenvía ese correo a un Gmail; la app lo lee por IMAP con la contraseña de aplicación
// (la misma de SMTP) y solo toma los mensajes dirigidos a pagos@.
import "server-only";
import crypto from "crypto";
import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import * as db from "./db";
import * as m from "./modelo";
import { guardarComprobante, leerConIA, procesarComprobante, type Lectura } from "./pagos";
import type { Fila } from "./config";

const DIRECCION = () => (process.env.PAGO_CORREO || "pagos@tarimalibre.com").toLowerCase();
const MAX_POR_RONDA = 6; // para no pasar el tiempo máximo de una función en Vercel

export const buzonConfigurado = () => !!((process.env.IMAP_USER || process.env.SMTP_USER) && (process.env.IMAP_PASS || process.env.SMTP_PASS));

export type ResultadoRevision = { revisados: number; asignados: number; sinCoincidencia: number; sinAdjunto: number; errores: string[] };

/** Número de documento escrito en el asunto o el cuerpo (5 a 12 dígitos, admite puntos). */
export function idEnTexto(texto: string): string[] {
  return Array.from(new Set((texto.match(/\d[\d.\s]{3,16}\d/g) ?? [])
    .map((t) => t.replace(/[.\s]/g, ""))
    .filter((t) => t.length >= 5 && t.length <= 12)));
}

/** Elige el registro abierto al que corresponde un correo. */
export function emparejar(abiertos: Fila[], d: { remitente: string; ids: string[]; monto: number | null }): Fila | undefined {
  const norm = (s: string) => String(s || "").replace(/\D/g, "");
  const porId = abiertos.filter((r) => r.identificacion && d.ids.includes(norm(r.identificacion)));
  const porCorreo = abiertos.filter((r) => r.email.toLowerCase() === d.remitente);
  const porMonto = d.monto ? abiertos.filter((r) => m.num(r.monto) === d.monto) : [];
  for (const grupo of [porId, porCorreo]) {
    if (grupo.length === 1) return grupo[0];
    if (grupo.length > 1 && d.monto) {
      const exacto = grupo.filter((r) => m.num(r.monto) === d.monto);
      if (exacto.length === 1) return exacto[0];
    }
    if (grupo.length > 1) return grupo.sort((a, b) => b.creado.localeCompare(a.creado))[0];
  }
  return porMonto.length === 1 ? porMonto[0] : undefined;
}

function adjuntos(mail: ParsedMail) {
  return (mail.attachments ?? [])
    .filter((a) => a.contentType.startsWith("image/") || a.contentType === "application/pdf")
    .filter((a) => a.size > 8_000) // descarta firmas, logos y emojis pequeños
    .sort((a, b) => (a.contentType.startsWith("image/") ? -1 : 1) - (b.contentType.startsWith("image/") ? -1 : 1) || b.size - a.size);
}

export async function revisarBuzon(): Promise<ResultadoRevision> {
  const res: ResultadoRevision = { revisados: 0, asignados: 0, sinCoincidencia: 0, sinAdjunto: 0, errores: [] };
  if (!buzonConfigurado()) { res.errores.push("Falta configurar el correo (SMTP_USER / SMTP_PASS)."); return res; }
  const procesados = new Set((await db.leer("correos_pago", true)).map((c) => c.correo_id));
  const cliente = new ImapFlow({
    host: process.env.IMAP_HOST || "imap.gmail.com", port: Number(process.env.IMAP_PORT || 993), secure: true,
    auth: { user: process.env.IMAP_USER || process.env.SMTP_USER!, pass: process.env.IMAP_PASS || process.env.SMTP_PASS! },
    logger: false,
  });
  await cliente.connect();
  const candado = await cliente.getMailboxLock("INBOX");
  try {
    const dir = DIRECCION();
    // Gmail permite su buscador propio; en otro servidor se busca por destinatario.
    const uids = (await cliente.search(
      cliente.capabilities.has("X-GM-EXT-1")
        ? { gmraw: `(to:${dir} OR deliveredto:${dir}) newer_than:14d` }
        : { to: dir, since: new Date(Date.now() - 14 * 86400_000) },
      { uid: true },
    )) || [];
    for (const uid of [...uids].reverse()) {
      if (res.revisados >= MAX_POR_RONDA) break;
      const msg = await cliente.fetchOne(String(uid), { source: true, envelope: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const mid = msg.envelope?.messageId || `uid-${uid}`;
      const correoId = crypto.createHash("sha1").update(mid).digest("hex").slice(0, 16);
      if (procesados.has(correoId)) continue;
      res.revisados++;
      try {
        await procesarCorreo(await simpleParser(msg.source), correoId, res);
      } catch (e) {
        res.errores.push(e instanceof Error ? e.message.slice(0, 160) : "Error procesando un correo");
      }
    }
  } finally {
    candado.release();
    await cliente.logout().catch(() => {});
  }
  return res;
}

export async function procesarCorreo(mail: ParsedMail, correoId: string, res: ResultadoRevision) {
  const remitente = (mail.from?.value?.[0]?.address || "").toLowerCase();
  const asunto = mail.subject || "";
  const base = { correo_id: correoId, recibido: (mail.date ?? new Date()).toISOString().slice(0, 16).replace("T", " "), remitente, asunto: asunto.slice(0, 200) };
  const adj = adjuntos(mail)[0];
  if (!adj) {
    res.sinAdjunto++;
    await db.agregar("correos_pago", { ...base, estado: "SIN_ADJUNTO", detalle: "El correo no trae imagen ni PDF del comprobante." });
    return;
  }
  const buf = adj.content as Buffer;
  const esImagen = adj.contentType.startsWith("image/");
  // Primero leemos el monto para poder emparejar por él si hace falta.
  const lectura: Lectura = esImagen ? await leerConIA(buf, adj.contentType) : { error: "PDF sin lectura automática" };
  const abiertos = (await db.leer("registros", true)).filter((r) => ["PENDIENTE", "RECHAZADO", "EN_REVISION"].includes(r.estado_pago));
  const reg = emparejar(abiertos, { remitente, ids: idEnTexto(`${asunto} ${mail.text ?? ""}`), monto: lectura.monto ?? null });
  if (!reg) {
    res.sinCoincidencia++;
    const ref = await guardarComprobante(buf, `correo_${correoId}`);
    await db.agregar("correos_pago", { ...base, estado: "SIN_COINCIDENCIA", comprobante: ref, lectura_ia: JSON.stringify(lectura),
      detalle: "No encontré a qué compra corresponde (identificación, correo o monto)." });
    return;
  }
  const { ref } = await procesarComprobante(reg, buf, adj.contentType, "correo");
  res.asignados++;
  await db.agregar("correos_pago", { ...base, estado: "ASIGNADO", registro_id: reg.registro_id, comprobante: ref,
    lectura_ia: JSON.stringify(lectura), detalle: `Asignado a ${reg.nombre}` });
}

/** El admin asigna a mano un correo sin coincidencia a una compra. */
export async function asignarCorreo(correoId: string, reg: Fila) {
  const c = await db.obtener("correos_pago", correoId, true);
  if (!c?.comprobante) throw new Error("Correo sin comprobante guardado.");
  let lectura: Lectura = {};
  try { lectura = JSON.parse(c.lectura_ia || "{}"); } catch { /* vacío */ }
  const { alertasPara } = await import("./pagos");
  const alertas = await alertasPara(reg, lectura);
  await db.actualizar("registros", reg.registro_id, {
    comprobante: c.comprobante, estado_pago: "EN_REVISION", lectura_ia: c.lectura_ia, alertas_pago: alertas.join(" | "),
    referencia_pago: (lectura.referencia || "").trim(), motivo_rechazo: "", origen_comprobante: "correo",
  });
  await db.actualizar("correos_pago", correoId, { estado: "ASIGNADO", registro_id: reg.registro_id, detalle: `Asignado a mano a ${reg.nombre}` });
}
