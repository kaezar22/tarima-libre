// Liquidación mensual: lo que Tarima Libre debe transferir a productores y promotores.
import "server-only";
import * as db from "./db";
import * as m from "./modelo";
import { hoy } from "./fechas";

export type Beneficiario = {
  tipo: "productor" | "promotor"; id: string; nombre: string; email: string; llave: string; total: number;
  filas: { evento: string; detalle: string; valor: number }[];
};

/** Último día hábil (lunes a viernes) del mes de la fecha dada. No descuenta festivos. */
export function ultimoDiaHabil(iso = hoy()): string {
  const [y, mes] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, mes, 0)); // último día del mes
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Eventos con venta de entradas ya realizados (fecha pasada) y sin liquidar. */
export async function pendientesDeLiquidar() {
  const h = hoy();
  const base = (await db.leer("eventos", true)).filter((e) =>
    m.esPublicado(e) && m.num(e.precio) > 0 && !e.liquidado && e.fecha < h && ["ACEPTADA", "REALIZADA"].includes(e.estado));
  const eventos = [];
  for (const b of base) {
    const e = await m.evento(b.evento_id);
    if (!e) continue;
    const liq = await m.liquidacion(e, true);
    if (liq.entradas > 0) eventos.push({ e, liq });
  }
  const usuarios = new Map((await db.leer("usuarios")).map((u) => [u.usuario_id, u]));
  const proms = new Map((await db.leer("promotores")).map((p) => [p.promotor_id, p]));
  const benef = new Map<string, Beneficiario>();
  const sumar = (k: string, b: Omit<Beneficiario, "total" | "filas">, fila: Beneficiario["filas"][number]) => {
    const x = benef.get(k) ?? { ...b, total: 0, filas: [] };
    x.total += fila.valor; x.filas.push(fila); benef.set(k, x);
  };
  for (const { e, liq } of eventos) {
    sumar(`productor:${e.espacio_id}`, {
      tipo: "productor", id: e.espacio_id, nombre: e.espacio?.nombre ?? "Productor",
      email: usuarios.get(e.espacio?.usuario_id ?? "")?.email ?? "", llave: e.llave_pago || e.espacio?.llave_pago || "",
    }, { evento: e.nombre, detalle: `${liq.entradas} entradas · ${m.pesos(liq.bruto)} − Tarima Libre ${m.pesos(liq.plataforma)} − promotores ${m.pesos(liq.comisiones)}`, valor: liq.productor });
    for (const p of liq.porPromotor.filter((x) => x.comision > 0)) {
      const pr = proms.get(p.promotor_id);
      sumar(`promotor:${p.promotor_id}`, {
        tipo: "promotor", id: p.promotor_id, nombre: p.nombre, email: usuarios.get(pr?.usuario_id ?? "")?.email ?? "", llave: p.llave,
      }, { evento: e.nombre, detalle: `${p.entradas} entradas con tu código × ${m.pesos(liq.precio)} × ${p.pct} %`, valor: p.comision });
    }
  }
  const totales = eventos.reduce((s, { liq }) => ({
    bruto: s.bruto + liq.bruto, plataforma: s.plataforma + liq.plataforma, comisiones: s.comisiones + liq.comisiones, productores: s.productores + liq.productor,
  }), { bruto: 0, plataforma: 0, comisiones: 0, productores: 0 });
  return { eventos, beneficiarios: [...benef.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || b.total - a.total), totales };
}
