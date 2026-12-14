import Link from "next/link";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { exigir } from "@/lib/auth";
import { cuentaPago, listoParaAprobar, pagosConfigurados, type Lectura } from "@/lib/pagos";
import { buzonConfigurado } from "@/lib/buzon";
import { ESTADOS_PAGO, type Fila } from "@/lib/config";
import { fechaCorta } from "@/lib/fechas";
import { aprobarListos, aprobarPago, asignarCorreoManual, conciliarArchivo, rechazarPago, releerComprobante, revisarCorreos } from "../../acciones/pagos";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Pagos" };
export const dynamic = "force-dynamic";

export default async function Pagos({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await exigir("admin");
  const snap = await db.snapshot(true);
  const eventos = new Map(snap.eventos.map((e) => [e.evento_id, e]));
  const proms = new Map(snap.promotores.map((p) => [p.promotor_id, p.nombre]));
  const pagos = snap.registros.filter((r) => r.estado_pago && r.estado_pago !== "GRATIS");
  const revision = pagos.filter((r) => r.estado_pago === "EN_REVISION").sort((a, b) => a.creado.localeCompare(b.creado));
  const pendientes = pagos.filter((r) => r.estado_pago === "PENDIENTE").sort((a, b) => b.creado.localeCompare(a.creado));
  const cerrados = pagos.filter((r) => ["APROBADO", "RECHAZADO"].includes(r.estado_pago)).sort((a, b) => b.pago_fecha.localeCompare(a.pago_fecha)).slice(0, 15);
  const conciliados = (sp.conciliados ?? "").split(",").filter(Boolean)
    .map((id) => snap.registros.find((r) => r.registro_id === id)).filter(Boolean) as Fila[];
  const listos = revision.filter(listoParaAprobar);
  const sinCoincidencia = snap.correos_pago.filter((x) => x.estado === "SIN_COINCIDENCIA").sort((a, b) => b.recibido.localeCompare(a.recibido));
  const sinAdjunto = snap.correos_pago.filter((x) => x.estado === "SIN_ADJUNTO").slice(-5);
  const recaudado = pagos.filter((r) => r.estado_pago === "APROBADO").reduce((s, r) => s + m.num(r.monto), 0);
  const c = cuentaPago();
  const info = (r: Fila) => {
    const e = eventos.get(r.evento_id);
    return `${e?.nombre ?? "?"} · ${fechaCorta(e?.fecha ?? "")} · promotor: ${proms.get(r.promotor_id) ?? "—"}`;
  };

  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-3 px-4 pt-6">
        <Link href="/admin" className="text-sm">← Administración</Link>
        <h1 className="titulo m-0 text-4xl">Pagos de entradas</h1>
        {!pagosConfigurados()
          ? <p className="m-0 rounded-xl bg-[#FBE3DC] p-3 text-[#9A2B0C]">Falta configurar <b>PAGO_LLAVE</b> (y PAGO_TITULAR) en las variables de Vercel. Sin eso no se pueden vender entradas.</p>
          : <p className="m-0 text-sm text-gris">Cuenta que recibe: <b>{c.llave}</b>{c.titular && ` · ${c.titular}`} · {c.medio}</p>}
        <div className="grid grid-cols-2 gap-2">
          <form action={revisarCorreos}><BotonEnviar className="btn btn-oscuro w-full" pendiente="Leyendo correos…" disabled={!buzonConfigurado()}>Revisar correos ahora</BotonEnviar></form>
          <form action={aprobarListos}><BotonEnviar className="btn btn-primario w-full" pendiente="Aprobando…" disabled={!listos.length}>Aprobar {listos.length} listo(s)</BotonEnviar></form>
        </div>
        <p className="m-0 text-xs text-gris">“Listos” = comprobantes donde la IA no encontró ningún aviso (monto exacto, referencia nueva, fecha válida). Aprobar envía el QR.</p>
        <div className="grid grid-cols-3 gap-2">
          <Dato n={revision.length} t="por revisar" fuerte={revision.length > 0} />
          <Dato n={pendientes.length} t="sin comprobante" />
          <Dato n={m.pesos(recaudado)} t="aprobado en total" />
        </div>
      </section>

      {conciliados.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Coinciden con el archivo del banco</h2>
          <form action={aprobarPago} className="tarjeta flex flex-col gap-2 p-4">
            {conciliados.map((r) => (
              <label key={r.registro_id} className="flex items-start gap-3 border-b border-linea pb-2 text-[15px] last:border-0">
                <input type="checkbox" name="registro_id" value={r.registro_id} defaultChecked className="mt-1 h-5 w-5 accent-[#EC6A24]" />
                <span><b>{m.pesos(m.num(r.monto))}</b> · {r.nombre} · {ESTADOS_PAGO[r.estado_pago]}<br /><span className="text-sm text-gris">{info(r)}</span></span>
              </label>
            ))}
            <BotonEnviar pendiente="Aprobando…">Aprobar seleccionados y enviar QR</BotonEnviar>
          </form>
        </section>
      )}

      <section className="flex flex-col gap-2 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Conciliar con el banco</h2>
        <p className="m-0 text-sm text-gris">Sube el archivo de movimientos (CSV) o pega las filas. Busco los montos exactos de los pagos abiertos; como cada compra tiene un monto único, no se confunden.</p>
        <form action={conciliarArchivo} className="tarjeta flex flex-col gap-2 p-4">
          <input type="file" name="archivo" accept=".csv,.txt,text/csv,text/plain" aria-label="Archivo de movimientos" className="text-sm" />
          <textarea name="texto" rows={3} placeholder="…o pega aquí las filas del extracto" className="campo text-sm" />
          <BotonEnviar className="btn btn-oscuro" pendiente="Buscando…">Buscar coincidencias</BotonEnviar>
        </form>
      </section>

      <section className="flex flex-col gap-3 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Comprobantes por revisar ({revision.length})</h2>
        {revision.length === 0 && <p className="m-0 text-gris">No hay comprobantes pendientes.</p>}
        {revision.map((r) => {
          let l: Lectura = {};
          try { l = JSON.parse(r.lectura_ia || "{}"); } catch { l = {}; }
          const alertas: string[] = String(r.alertas_pago || "").split(" | ").filter(Boolean);
          return (
            <article key={r.registro_id} className="tarjeta flex flex-col gap-3 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="titulo text-3xl">{m.pesos(m.num(r.monto))}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${alertas.length ? "bg-[#FBE3DC] text-[#9A2B0C]" : "bg-[#E3F2E7] text-ok"}`}>{alertas.length ? `${alertas.length} aviso(s)` : "Listo para aprobar"}</span>
              </div>
              <span className="text-[15px]"><b>{r.nombre}</b> · ID {r.identificacion || "—"} · {r.email} · {r.celular}<br /><span className="text-sm text-gris">Comprobante por {r.origen_comprobante === "correo" ? "correo" : "la página"}</span><br /><span className="text-sm text-gris">{info(r)}</span></span>
              <a href={`/api/comprobante?r=${r.registro_id}`} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl ring-1 ring-linea">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/comprobante?r=${r.registro_id}`} alt={`Comprobante de ${r.nombre}`} className="max-h-96 w-full bg-gris-suave object-contain" />
              </a>
              <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-gris">Monto leído</dt><dd className="m-0 font-semibold">{l.monto != null ? m.pesos(l.monto) : "—"}</dd>
                <dt className="text-gris">Fecha</dt><dd className="m-0">{[l.fecha, l.hora].filter(Boolean).join(" ") || "—"}</dd>
                <dt className="text-gris">Referencia</dt><dd className="m-0 break-all">{l.referencia || "—"}</dd>
                <dt className="text-gris">Destinatario</dt><dd className="m-0">{l.destinatario || "—"}</dd>
                <dt className="text-gris">Medio</dt><dd className="m-0">{l.medio || "—"}</dd>
              </dl>
              {alertas.length > 0 && <ul className="m-0 flex flex-col gap-1 rounded-xl bg-[#FBE3DC] p-3 pl-7 text-sm text-[#9A2B0C]">{alertas.map((a) => <li key={a}>{a}</li>)}</ul>}
              {l.error && <form action={releerComprobante}><input type="hidden" name="registro_id" value={r.registro_id} /><BotonEnviar className="btn btn-chico btn-borde w-full" pendiente="Leyendo…">Volver a leer con IA</BotonEnviar></form>}
              <p className="m-0 text-xs text-gris">La IA solo ayuda a leer. Antes de aprobar, confirma que el dinero llegó a la cuenta.</p>
              <form action={aprobarPago}><input type="hidden" name="registro_id" value={r.registro_id} /><BotonEnviar pendiente="Aprobando…">Aprobar y enviar QR</BotonEnviar></form>
              <form action={rechazarPago} className="flex gap-2">
                <input type="hidden" name="registro_id" value={r.registro_id} />
                <input name="motivo" placeholder="Motivo del rechazo" aria-label="Motivo del rechazo" className="campo flex-1 text-sm" />
                <BotonEnviar className="btn btn-chico btn-borde" pendiente="…">Rechazar</BotonEnviar>
              </form>
            </article>
          );
        })}
      </section>

      {sinCoincidencia.length > 0 && (
        <section className="flex flex-col gap-3 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Correos sin compra asociada ({sinCoincidencia.length})</h2>
          <p className="m-0 text-sm text-gris">No traían una identificación ni un monto que coincida. Escribe el monto único o la identificación de la compra para asignarlos.</p>
          {sinCoincidencia.map((x) => {
            let l: Lectura = {};
            try { l = JSON.parse(x.lectura_ia || "{}"); } catch { l = {}; }
            return (
              <article key={x.correo_id} className="tarjeta flex flex-col gap-2 p-4 text-sm">
                <span><b>{x.remitente}</b> · {x.recibido}<br /><span className="text-gris">Asunto: {x.asunto || "(sin asunto)"}</span></span>
                <a href={`/api/comprobante?c=${x.correo_id}`} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl ring-1 ring-linea">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/comprobante?c=${x.correo_id}`} alt={`Comprobante enviado por ${x.remitente}`} className="max-h-72 w-full bg-gris-suave object-contain" />
                </a>
                <span>Monto leído: <b>{l.monto != null ? m.pesos(l.monto) : "—"}</b> · Referencia: {l.referencia || "—"}</span>
                <form action={asignarCorreoManual} className="flex gap-2">
                  <input type="hidden" name="correo_id" value={x.correo_id} />
                  <input name="dato" required placeholder="Monto único o identificación" aria-label="Monto único o identificación de la compra" className="campo flex-1" />
                  <BotonEnviar className="btn btn-chico btn-oscuro" pendiente="…">Asignar</BotonEnviar>
                </form>
              </article>
            );
          })}
        </section>
      )}

      {sinAdjunto.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Correos sin comprobante</h2>
          <p className="m-0 text-sm text-gris">Llegaron a pagos@ sin imagen ni PDF. Puede que haya que responderles.</p>
          <div className="tarjeta divide-y divide-linea text-sm">{sinAdjunto.map((x) => <div key={x.correo_id} className="px-3 py-2">{x.remitente} · {x.recibido}<br /><span className="text-gris">{x.asunto}</span></div>)}</div>
        </section>
      )}

      <section className="flex flex-col gap-2 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Esperando pago ({pendientes.length})</h2>
        <p className="m-0 text-sm text-gris">Se registraron pero no han subido comprobante. Si el pago aparece en la cuenta, puedes aprobarlo igual.</p>
        {pendientes.map((r) => (
          <form key={r.registro_id} action={aprobarPago} className="tarjeta flex items-center gap-3 p-3 text-sm">
            <input type="hidden" name="registro_id" value={r.registro_id} />
            <span className="flex-1"><b>{m.pesos(m.num(r.monto))}</b> · {r.nombre} · ID {r.identificacion || "—"}<br /><span className="text-gris">{info(r)} · {r.creado.slice(0, 16)}</span></span>
            <BotonEnviar className="btn btn-chico btn-borde" pendiente="…">Aprobar</BotonEnviar>
          </form>
        ))}
      </section>

      {cerrados.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Últimos revisados</h2>
          <div className="tarjeta divide-y divide-linea text-sm">
            {cerrados.map((r) => (
              <div key={r.registro_id} className="flex justify-between gap-3 px-3 py-2">
                <span>{r.nombre} · {m.pesos(m.num(r.monto))}<br /><span className="text-gris">{info(r)}</span></span>
                <span className={r.estado_pago === "APROBADO" ? "font-semibold text-ok" : "font-semibold text-[#9A2B0C]"}>{ESTADOS_PAGO[r.estado_pago]}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Dato({ n, t, fuerte = false }: { n: number | string; t: string; fuerte?: boolean }) {
  return <div className={`rounded-xl p-3 ring-1 ring-linea ${fuerte ? "bg-naranja" : "bg-papel"}`}><div className="titulo text-2xl">{n}</div><div className="text-xs">{t}</div></div>;
}
