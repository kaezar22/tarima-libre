// Pagos de entradas: monto único, comprobantes, lectura con IA, aprobación y conciliación.
// Modelo de la guía: Tarima Libre recauda en su llave y luego liquida a productores y promotores.
import "server-only";
import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { v2 as cloudinary } from "cloudinary";
import * as db from "./db";
import * as m from "./modelo";
import { fotosConfiguradas } from "./fotos";
import { enviarQr, enviarRechazo } from "./correo";
import { qrPng } from "./qr";
import { QR_PREFIJO, type Fila } from "./config";
import { ahora, fechaLarga } from "./fechas";

// ---------------------------------------------------------------------------
// Configuración de la cuenta que recibe (variables de entorno)
// ---------------------------------------------------------------------------
export function cuentaPago() {
  return {
    llave: process.env.PAGO_LLAVE || "",            // llave Bre-B, celular Nequi, etc.
    titular: process.env.PAGO_TITULAR || "",
    medio: process.env.PAGO_MEDIO || "Bre-B / Nequi",
    correo: process.env.PAGO_CORREO || "pagos@tarimalibre.com",
  };
}
export const pagosConfigurados = () => !!process.env.PAGO_LLAVE;

export const precioDe = (e: Fila | undefined) => Math.max(0, Math.round(m.num(e?.precio)));

/** Precio + un código de 1 a 999 pesos que no esté en uso en otro pago abierto. */
export async function montoUnico(precio: number): Promise<number> {
  const abiertos = (await db.leer("registros", true))
    .filter((r) => ["PENDIENTE", "EN_REVISION"].includes(r.estado_pago))
    .map((r) => m.num(r.monto));
  const usados = new Set(abiertos);
  for (let i = 0; i < 2000; i++) {
    const n = precio + 1 + crypto.randomInt(999);
    if (!usados.has(n)) return n;
  }
  throw new Error("No hay montos únicos disponibles: aprueba o rechaza pagos pendientes.");
}

// ---------------------------------------------------------------------------
// Comprobantes (privados: no se publican)
// ---------------------------------------------------------------------------
const DIR_LOCAL = path.join(process.cwd(), ".datos_local", "comprobantes");

export async function guardarComprobante(buf: Buffer, registroId: string): Promise<string> {
  if (buf.length > 8 * 1024 * 1024) throw new Error("El archivo pesa más de 8 MB.");
  if (fotosConfiguradas()) {
    cloudinary.config({ secure: true });
    const r = await new Promise<{ public_id: string }>((ok, mal) => {
      cloudinary.uploader.upload_stream(
        { folder: "tarima_libre/comprobantes", type: "authenticated", resource_type: "image",
          public_id: `${registroId}_${Date.now()}`, transformation: [{ width: 1600, height: 2400, crop: "limit" }] },
        (err, res) => (err || !res ? mal(err ?? new Error("Sin respuesta de Cloudinary")) : ok(res)),
      ).end(buf);
    });
    return `cld:${r.public_id}`;
  }
  if (!db.esLocal()) throw new Error("Falta configurar CLOUDINARY_URL para recibir comprobantes.");
  await fs.mkdir(DIR_LOCAL, { recursive: true });
  const nombre = `${registroId}_${Date.now()}.jpg`;
  await fs.writeFile(path.join(DIR_LOCAL, nombre), buf);
  return `local:${nombre}`;
}

/** URL firmada y temporal para que el admin vea el comprobante. */
export function urlComprobante(ref: string): string | null {
  if (ref.startsWith("cld:")) {
    cloudinary.config({ secure: true });
    return cloudinary.url(ref.slice(4), { type: "authenticated", sign_url: true, secure: true });
  }
  return null;
}
export async function leerComprobanteLocal(ref: string): Promise<Buffer | null> {
  if (!ref.startsWith("local:")) return null;
  try { return await fs.readFile(path.join(DIR_LOCAL, path.basename(ref.slice(6)))); } catch { return null; }
}

// ---------------------------------------------------------------------------
// Lectura del comprobante con DeepSeek (visión). Es una ayuda: quien aprueba es una persona.
// ---------------------------------------------------------------------------
export type Lectura = {
  es_comprobante?: boolean; monto?: number | null; fecha?: string; hora?: string; referencia?: string;
  destinatario?: string; medio?: string; estado?: string; observaciones?: string; error?: string;
};

const PROMPT_COMPROBANTE = `Lees capturas de comprobantes de pago colombianos (Nequi, Daviplata, Bancolombia, Bre-B, PSE, otros bancos).
Responde SOLO un objeto JSON con:
- "es_comprobante": true/false
- "monto": número en pesos sin puntos ni signos (ej. 30417), o null
- "fecha": "YYYY-MM-DD" o ""
- "hora": "HH:MM" o ""
- "referencia": número de referencia, comprobante o aprobación, o ""
- "destinatario": a quién se le pagó (nombre, llave o número), o ""
- "medio": app o banco, o ""
- "estado": "exitoso", "pendiente", "rechazado" o ""
- "observaciones": algo raro que notes (texto desalineado, cifras retocadas, captura incompleta), o ""
No inventes datos que no se vean.`;

/** Saca el primer objeto JSON de un texto (por si el modelo agrega texto o bloques de código). */
function extraerJson(texto: string): Record<string, unknown> | null {
  const t = (texto || "").trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { /* sigue */ }
  const ini = t.indexOf("{"), fin = t.lastIndexOf("}");
  if (ini >= 0 && fin > ini) { try { return JSON.parse(t.slice(ini, fin + 1)); } catch { /* sigue */ } }
  return null;
}

async function llamarVision(clave: string, buf: Buffer, mime: string, modoJson: boolean) {
  const r = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_VISION_MODEL || "deepseek-flash",
      messages: [
        { role: "system", content: PROMPT_COMPROBANTE },
        { role: "user", content: [
          { type: "text", text: "Lee este comprobante y responde solo el JSON." },
          { type: "image_url", image_url: { url: `data:${mime};base64,${buf.toString("base64")}` } },
        ] },
      ],
      ...(modoJson ? { response_format: { type: "json_object" } } : {}),
      temperature: 0,
      max_tokens: 4000, // los modelos que "piensan" gastan tokens antes de responder
    }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!r.ok) return { error: `IA respondió ${r.status}: ${(await r.text()).slice(0, 120)}` };
  const d = await r.json();
  const ch = d.choices?.[0] ?? {};
  const json = extraerJson(ch.message?.content ?? "") ?? extraerJson(ch.message?.reasoning_content ?? "");
  return json ? { json } : { error: `respuesta vacía (fin: ${ch.finish_reason ?? "?"})` };
}

export async function leerConIA(buf: Buffer, mime = "image/jpeg"): Promise<Lectura> {
  const clave = process.env.DEEPSEEK_API_KEY;
  if (!clave) return { error: "IA sin configurar" };
  try {
    let res = await llamarVision(clave, buf, mime, true);
    if (!("json" in res)) res = await llamarVision(clave, buf, mime, false); // segundo intento sin modo JSON
    if (!("json" in res) || !res.json) return { error: res.error };
    const d = res.json as Omit<Lectura, "monto"> & { monto?: unknown };
    const crudo = d.monto == null ? "" : String(d.monto).trim();
    const directo = Number(crudo);
    const monto = !crudo ? null : Number.isFinite(directo) ? Math.round(directo) : (montosEn(crudo)[0] ?? null);
    return { ...d, monto: monto && monto > 0 ? monto : null };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 120) : "No se pudo leer" };
  }
}

/** Vuelve a leer con IA un comprobante ya guardado (para los que fallaron). */
export async function releer(reg: Fila) {
  let buf: Buffer | null = null;
  if (reg.comprobante?.startsWith("cld:")) {
    const url = urlComprobante(reg.comprobante);
    if (url) { const r = await fetch(url); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); }
  } else buf = await leerComprobanteLocal(reg.comprobante ?? "");
  if (!buf) throw new Error("No se encontró el archivo del comprobante.");
  const lectura = await leerConIA(buf, "image/jpeg");
  const alertas = await alertasPara(reg, lectura);
  await db.actualizar("registros", reg.registro_id, {
    lectura_ia: JSON.stringify(lectura), alertas_pago: alertas.join(" | "), referencia_pago: (lectura.referencia || "").trim(),
  });
}

/** Avisos para quien revisa, comparando lo leído con lo esperado. */
export async function alertasPara(reg: Fila, lectura: Lectura): Promise<string[]> {
  const a: string[] = [];
  if (lectura.error) a.push(`La IA no pudo leerlo (${lectura.error}): revisar a mano.`);
  else {
    if (lectura.es_comprobante === false) a.push("La IA dice que no parece un comprobante.");
    if (lectura.monto != null && lectura.monto !== m.num(reg.monto)) a.push(`Monto leído ${m.pesos(lectura.monto)} ≠ esperado ${m.pesos(m.num(reg.monto))}.`);
    if (lectura.monto == null) a.push("No se leyó el monto.");
    if (lectura.estado && lectura.estado !== "exitoso") a.push(`Estado del pago: ${lectura.estado}.`);
    if (lectura.fecha && lectura.fecha < reg.creado.slice(0, 10)) a.push("La fecha del pago es anterior al registro.");
    if (lectura.observaciones) a.push(`Observación IA: ${lectura.observaciones}`);
  }
  const ref = (lectura.referencia || "").trim();
  if (ref) {
    const dup = (await db.leer("registros", true)).find((r) => r.registro_id !== reg.registro_id && r.referencia_pago === ref);
    if (dup) a.push(`Referencia repetida: ya la usó ${dup.nombre} (${dup.email}).`);
  }
  return a;
}

/** Guarda el comprobante de un registro, lo lee con IA y lo deja en revisión. */
export async function procesarComprobante(reg: Fila, buf: Buffer, mime: string, origen: "web" | "correo") {
  const ref = await guardarComprobante(buf, reg.registro_id);
  const lectura = esImagenLegible(mime) ? await leerConIA(buf, mime) : { error: `formato ${mime} sin lectura automática` };
  const alertas = await alertasPara(reg, lectura);
  await db.actualizar("registros", reg.registro_id, {
    comprobante: ref, estado_pago: "EN_REVISION", lectura_ia: JSON.stringify(lectura),
    alertas_pago: alertas.join(" | "), referencia_pago: (lectura.referencia || "").trim(),
    motivo_rechazo: "", origen_comprobante: origen,
  });
  return { ref, lectura, alertas };
}
const esImagenLegible = (mime: string) => /^image\/(jpe?g|png|webp|gif)$/.test(mime);

/** Pagos con comprobante en revisión y sin ningún aviso: listos para aprobar. */
export const listoParaAprobar = (r: Fila) => r.estado_pago === "EN_REVISION" && !String(r.alertas_pago || "").trim();

// ---------------------------------------------------------------------------
// Aprobar / rechazar
// ---------------------------------------------------------------------------
export async function aprobar(registroId: string, quien: string) {
  const r = await db.obtener("registros", registroId, true);
  if (!r || r.estado_pago === "APROBADO") return;
  await db.actualizar("registros", registroId, { estado_pago: "APROBADO", pago_revisado_por: quien, pago_fecha: ahora(), motivo_rechazo: "" });
  const [e, inv] = await Promise.all([m.evento(r.evento_id), db.obtener("invitaciones", r.codigo)]);
  if (!e) return;
  const enviado = await enviarQr({
    para: r.email, nombre: r.nombre, evento: e.nombre, fecha: `${fechaLarga(e.fecha)} ${e.hora}`.trim(),
    lugar: e.espacio ? `${e.espacio.nombre}, ${e.espacio.barrio}` : "", beneficio: inv?.beneficio ?? "",
    png: await qrPng(QR_PREFIJO + r.registro_id), codigo: r.registro_id.toUpperCase(),
  });
  await db.actualizar("registros", registroId, { email_enviado: enviado });
}

export async function rechazar(registroId: string, quien: string, motivo: string, enlace: string) {
  const r = await db.obtener("registros", registroId, true);
  if (!r) return;
  await db.actualizar("registros", registroId, { estado_pago: "RECHAZADO", pago_revisado_por: quien, pago_fecha: ahora(), motivo_rechazo: motivo });
  const e = await db.obtener("eventos", r.evento_id);
  await enviarRechazo({ para: r.email, nombre: r.nombre, evento: e?.nombre ?? "tu evento", motivo, enlace });
}

// ---------------------------------------------------------------------------
// Conciliación con el archivo de movimientos del banco (CSV o texto pegado)
// ---------------------------------------------------------------------------
/** Saca los montos de una línea: "$30.417", "30,417.00", "30417", "-30.417,00". */
export function montosEn(linea: string): number[] {
  const out: number[] = [];
  for (const t of linea.match(/-?\$?\s?\d[\d.,]*/g) ?? []) {
    let s = t.replace(/[-$\s]/g, "");
    const ultimoSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
    if (ultimoSep >= 0) {
      const dec = s.slice(ultimoSep + 1);
      if (dec.length === 2) s = s.slice(0, ultimoSep).replace(/[.,]/g, "") + "." + dec; // decimales
      else s = s.replace(/[.,]/g, "");                                                  // miles
    }
    const n = Math.round(Number(s));
    const pareceAnio = /^\d{4}$/.test(t.replace(/[-$\s]/g, "")) && n >= 1990 && n <= 2100;
    if (Number.isFinite(n) && n >= 1000 && !pareceAnio) out.push(n);
  }
  return out;
}

export async function conciliar(texto: string) {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim());
  const abiertos = (await db.leer("registros", true)).filter((r) => ["PENDIENTE", "EN_REVISION"].includes(r.estado_pago));
  const porMonto = new Map<number, Fila[]>();
  for (const r of abiertos) {
    const k = m.num(r.monto);
    porMonto.set(k, [...(porMonto.get(k) ?? []), r]);
  }
  const coincidencias: { registro_id: string; linea: string }[] = [];
  const usados = new Set<string>();
  for (const l of lineas) {
    for (const n of montosEn(l)) {
      const cands = (porMonto.get(n) ?? []).filter((r) => !usados.has(r.registro_id));
      if (cands.length === 1) {
        usados.add(cands[0].registro_id);
        coincidencias.push({ registro_id: cands[0].registro_id, linea: l.slice(0, 160) });
      }
    }
  }
  return { coincidencias, lineas: lineas.length, abiertos: abiertos.length };
}
