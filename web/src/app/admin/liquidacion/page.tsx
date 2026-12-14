import Link from "next/link";
import * as m from "@/lib/modelo";
import * as db from "@/lib/db";
import { exigir } from "@/lib/auth";
import { COMISION_PLATAFORMA } from "@/lib/config";
import { fechaCorta, fechaLarga } from "@/lib/fechas";
import { pendientesDeLiquidar, ultimoDiaHabil } from "@/lib/liquidar";
import { enviarExtractos, marcarPagado } from "../../acciones/liquidacion";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Copiar } from "@/components/Copiar";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Liquidación" };
export const dynamic = "force-dynamic";

export default async function Liquidacion({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await exigir("admin");
  const { eventos, beneficiarios, totales } = await pendientesDeLiquidar();
  const pagados = (await db.leer("eventos")).filter((e) => e.liquidado).sort((a, b) => b.liquidado.localeCompare(a.liquidado)).slice(0, 15);
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-2 px-4 pt-6">
        <Link href="/admin" className="text-sm">← Administración</Link>
        <h1 className="titulo m-0 text-4xl">Liquidación</h1>
        <p className="m-0 text-[15px] text-concreto">Próxima fecha de pago: <b>{fechaLarga(ultimoDiaHabil())}</b> (último día hábil del mes; revisa si cae en festivo). Aquí aparecen los eventos ya realizados con entradas pagadas que aún no se han liquidado.</p>
      </section>

      <section className="grid grid-cols-2 gap-2 px-4 pt-4">
        <Dato t="Ventas" v={m.pesos(totales.bruto)} />
        <Dato t={`Tarima Libre (${COMISION_PLATAFORMA} %)`} v={m.pesos(totales.plataforma)} />
        <Dato t="A promotores" v={m.pesos(totales.comisiones)} />
        <Dato t="A productores" v={m.pesos(totales.productores)} />
      </section>

      <section className="flex flex-col gap-3 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Transferencias ({beneficiarios.length})</h2>
        {beneficiarios.length === 0 && <p className="m-0 text-gris">No hay nada pendiente por liquidar.</p>}
        {beneficiarios.map((b) => (
          <details key={`${b.tipo}${b.id}`} className="tarjeta p-4">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <span className="flex-1"><b>{b.nombre}</b><br /><span className="text-sm text-gris">{b.tipo === "productor" ? "Productor" : "Promotor"} · llave {b.llave || <b className="text-[#B3261E]">sin llave</b>}</span></span>
              <b className="titulo text-2xl">{m.pesos(b.total)}</b>
            </summary>
            <div className="flex flex-col gap-2 pt-3 text-[15px]">
              {b.filas.map((f, i) => <div key={i} className="flex justify-between gap-3"><span><b>{f.evento}</b><br /><span className="text-sm text-gris">{f.detalle}</span></span><span className="whitespace-nowrap">{m.pesos(f.valor)}</span></div>)}
              {b.llave && <Copiar texto={b.llave} etiqueta="Copiar llave" className="btn btn-chico btn-borde self-start" />}
            </div>
          </details>
        ))}
      </section>

      {eventos.length > 0 && (
        <section className="flex flex-col gap-3 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Eventos incluidos</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
            {eventos.map(({ e, liq }) => <li key={e.evento_id}><Link href={`/eventos/${e.evento_id}`}>{e.nombre}</Link> <span className="text-gris">· {fechaCorta(e.fecha)} · {liq.entradas} entradas · {m.pesos(liq.bruto)}</span></li>)}
          </ul>
          <form action={enviarExtractos}><BotonEnviar className="btn btn-oscuro w-full" pendiente="Enviando…">Enviar extractos por correo</BotonEnviar></form>
          <form action={marcarPagado}><BotonEnviar className="btn btn-primario w-full" pendiente="Guardando…">Ya transferí: marcar todo como pagado</BotonEnviar></form>
          <p className="m-0 text-sm text-gris">Primero haz las transferencias desde tu Nequi o banco, luego envía los extractos y marca como pagado.</p>
        </section>
      )}

      {pagados.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-8">
          <h2 className="titulo m-0 text-2xl">Ya liquidados</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
            {pagados.map((e) => <li key={e.evento_id}><Link href={`/eventos/${e.evento_id}`}>{e.nombre}</Link> <span className="text-gris">· pagado el {fechaCorta(e.liquidado)}</span></li>)}
          </ul>
        </section>
      )}
    </>
  );
}

function Dato({ t, v }: { t: string; v: string }) {
  return <div className="tarjeta p-3"><div className="titulo text-2xl">{v}</div><div className="text-xs text-gris">{t}</div></div>;
}
