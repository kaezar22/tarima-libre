// Lista final de compradores para el productor, HORAS_LISTA_FINAL antes del evento.
// La llama /api/revisar-correos (el mismo cron de cada 10 minutos).
import "server-only";
import * as db from "./db";
import * as m from "./modelo";
import { HORAS_LISTA_FINAL, PAGO_VALIDO } from "./config";
import { ahora, fechaLarga, hoy, sumarDias } from "./fechas";
import { enviarListaFinal } from "./correo";

/** "21:00", "9:00 p.m.", "9 pm", "10pm" → minutos desde la medianoche. Sin hora: 20:00. */
export function minutosDe(hora: string): number {
  const t = (hora || "").toLowerCase().replace(/\./g, "").trim();
  const x = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m)?/.exec(t);
  if (!x) return 20 * 60;
  let h = Number(x[1]);
  const min = Number(x[2] || 0);
  const suf = (x[3] || "").replace(" ", "");
  if (suf === "pm" && h < 12) h += 12;
  if (suf === "am" && h === 12) h = 0;
  return Math.min(23, h) * 60 + Math.min(59, min);
}

/** ¿Ya es momento de enviar la lista de este evento? */
export function tocaLista(fecha: string, hora: string, ahoraBog = ahora()): boolean {
  const [d, hm] = ahoraBog.split(" ");
  const [hh, mm] = hm.split(":").map(Number);
  const minutosAhora = (d === fecha ? 0 : d > fecha ? 24 * 60 : -24 * 60) + hh * 60 + mm;
  return minutosAhora >= minutosDe(hora) - HORAS_LISTA_FINAL * 60;
}

export async function enviarListasPendientes(): Promise<string[]> {
  const h = hoy();
  const candidatos = (await db.leer("eventos", true)).filter((e) =>
    e.estado === "ACEPTADA" && !e.lista_enviada && e.fecha >= sumarDias(h, -1) && e.fecha <= h && tocaLista(e.fecha, e.hora));
  const enviados: string[] = [];
  for (const base of candidatos) {
    const e = await m.evento(base.evento_id);
    if (!e?.espacio) continue;
    const dueno = await db.obtener("usuarios", e.espacio.usuario_id);
    const regs = await db.filtrar("registros", { evento_id: e.evento_id }, true);
    const validos = regs.filter((r) => PAGO_VALIDO.includes(r.estado_pago ?? ""));
    const proms = new Map((await db.leer("promotores")).map((p) => [p.promotor_id, p.nombre]));
    const grupos = new Map<string, string[]>();
    for (const r of validos) {
      const t = r.promotor_id ? proms.get(r.promotor_id) ?? "Promotor" : "Venta directa";
      grupos.set(t, [...(grupos.get(t) ?? []), `${r.nombre}${r.identificacion ? ` · ${r.identificacion}` : ""}`]);
    }
    if (dueno?.email) {
      await enviarListaFinal({
        para: dueno.email, evento: e.nombre, fecha: `${fechaLarga(e.fecha)} ${e.hora}`.trim(),
        grupos: [...grupos.entries()].map(([titulo, nombres]) => ({ titulo, nombres })),
        total: validos.length, pendientes: regs.filter((r) => ["PENDIENTE", "EN_REVISION"].includes(r.estado_pago)).length,
      });
    }
    await db.actualizar("eventos", e.evento_id, { lista_enviada: ahora() });
    enviados.push(e.nombre);
  }
  return enviados;
}
