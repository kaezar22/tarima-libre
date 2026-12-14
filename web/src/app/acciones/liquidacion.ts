"use server";
import { revalidatePath } from "next/cache";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { enviarExtracto } from "@/lib/correo";
import { pendientesDeLiquidar } from "@/lib/liquidar";
import { ahora, fechaCorta, hoy } from "@/lib/fechas";
import { volver } from "./util";

export async function enviarExtractos() {
  await auth.exigir("admin");
  const { beneficiarios } = await pendientesDeLiquidar();
  let ok = 0;
  const sinCorreo: string[] = [];
  for (const b of beneficiarios) {
    if (!b.email) { sinCorreo.push(b.nombre); continue; }
    const r = await enviarExtracto({
      para: b.email, nombre: b.nombre, periodo: `corte al ${fechaCorta(hoy())}`, llave: b.llave,
      filas: b.filas.map((f) => ({ evento: f.evento, detalle: f.detalle, valor: m.pesos(f.valor) })), total: m.pesos(b.total),
    });
    if (r === "SI") ok++; else sinCorreo.push(b.nombre);
  }
  volver("/admin/liquidacion", sinCorreo.length
    ? { error: `Enviados ${ok}. No se pudo enviar a: ${sinCorreo.join(", ")}.` }
    : { ok: `Extractos enviados: ${ok}.` });
}

export async function marcarPagado() {
  const u = await auth.exigir("admin");
  const { eventos } = await pendientesDeLiquidar();
  const fecha = ahora();
  for (const { e } of eventos) await db.actualizar("eventos", e.evento_id, { liquidado: fecha });
  revalidatePath("/", "layout");
  volver("/admin/liquidacion", { ok: `${eventos.length} evento(s) marcados como pagados por ${u.nombre}.` });
}
