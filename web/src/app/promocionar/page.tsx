import Image from "next/image";
import Link from "next/link";
import * as m from "@/lib/modelo";
import { exigir } from "@/lib/auth";
import { DIAS_CIERRE_INSCRIPCION } from "@/lib/config";
import { fechaCorta, fechaLarga } from "@/lib/fechas";
import { sinOptimizar } from "@/lib/fotos";
import { inscribirse } from "../acciones/eventos";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Demo } from "@/components/Demo";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Eventos para promocionar" };
export const dynamic = "force-dynamic";

export default async function Promocionar({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await exigir("promotor", "admin");
  const yo = u.rol === "promotor" ? await m.promotorDeUsuario(u.usuario_id) : undefined;
  const todos = await m.convocatorias();
  const mios = new Set(yo ? todos.filter((e) => e.promotores.some((p) => p.promotor_id === yo.promotor_id)).map((e) => e.evento_id) : []);
  // Primero los que coinciden con los géneros y tipos de evento del promotor
  const gustos = new Set([...m.lista(yo?.generos ?? ""), ...m.lista(yo?.tipos_evento ?? "")]);
  const afin = (e: m.EventoCompleto) => gustos.has(e.genero) || gustos.has(e.tipo_evento);
  const abiertos = todos.filter((e) => m.inscripcionAbierta(e) && !mios.has(e.evento_id)).sort((a, b) => Number(afin(b)) - Number(afin(a)));
  const inscritos = todos.filter((e) => mios.has(e.evento_id));
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-2 px-4 pt-6">
        <h1 className="titulo m-0 text-4xl">Eventos para promocionar</h1>
        <p className="m-0 text-[15px] text-concreto">Revisa la comisión, inscríbete y recibe tu código. Cada entrada que compren tus seguidores con tu código queda a tu nombre. {DIAS_CIERRE_INSCRIPCION > 0 && `Las inscripciones cierran ${DIAS_CIERRE_INSCRIPCION} días antes de cada evento.`}</p>
        {u.rol === "promotor" && !yo && <p className="m-0 rounded-xl bg-naranja-suave p-4">Antes de inscribirte, <Link href="/perfil">completa tu perfil</Link>.</p>}
      </section>

      {inscritos.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-5">
          <h2 className="titulo m-0 text-2xl">Ya estás inscrito</h2>
          {inscritos.map((e) => (
            <Link key={e.evento_id} href="/qr" className="tarjeta flex items-center justify-between gap-3 p-4 text-tinta no-underline">
              <span><b>{e.nombre}</b><br /><span className="text-sm text-gris">{fechaCorta(e.fecha)} · {m.comisionDe(e, e.promotores.find((p) => p.promotor_id === yo?.promotor_id))}% de comisión</span></span>
              <span className="text-sm font-semibold text-naranja-osc">Mi código →</span>
            </Link>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-4 px-4 pt-5">
        {abiertos.length === 0 && <p className="m-0 rounded-xl bg-gris-suave p-4">No hay eventos con inscripciones abiertas en este momento. Vuelve pronto.</p>}
        {abiertos.map((e) => {
          const precio = m.num(e.precio), pct = m.num(e.comision_promotor);
          return (
            <article key={e.evento_id} className="tarjeta flex flex-col overflow-hidden">
              {e.imagen && <Image src={e.imagen} alt={`Imagen de ${e.nombre}`} width={1200} height={700} className="h-44 w-full object-cover" unoptimized={sinOptimizar(e.imagen)} />}
              <div className="flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2 text-[13px] text-gris"><span>{fechaLarga(e.fecha)}{e.hora && ` · ${e.hora}`}</span>{afin(e) && <span className="rounded-full bg-naranja-suave px-2 py-0.5 font-semibold text-naranja-osc">Afín a ti</span>}<Demo si={e.demo} className="ml-auto" /></div>
                <Link href={`/eventos/${e.evento_id}`} className="text-[19px] font-bold leading-tight text-tinta no-underline">{e.nombre}</Link>
                <span className="text-sm text-concreto">{m.lugarDe(e)} · {e.tipo_evento || e.genero}{m.capacidadDe(e) > 0 && ` · ${m.capacidadDe(e)} personas`}</span>
                {e.descripcion && <p className="m-0 line-clamp-3 text-[15px] text-concreto">{e.descripcion}</p>}
                <div className="grid grid-cols-2 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-naranja-suave p-2"><div className="titulo text-2xl text-naranja-osc">{pct}%</div><div className="text-xs">comisión{precio > 0 && ` · ${m.pesos((precio * pct) / 100)} c/u`}</div></div>
                  <div className="rounded-xl bg-crema p-2"><div className="titulo text-2xl">{precio ? m.pesos(precio) : "Gratis"}</div><div className="text-xs text-gris">entrada</div></div>
                </div>
                {e.beneficio_promotor && <p className="m-0 text-sm"><b>Beneficio para tu público:</b> {e.beneficio_promotor}</p>}
                <span className="text-xs text-gris">Inscripciones hasta el {fechaCorta(m.cierreInscripcion(e))} · {e.promotores.length} promotor(es) inscritos</span>
                {yo && (
                  <form action={inscribirse}>
                    <input type="hidden" name="evento_id" value={e.evento_id} />
                    <BotonEnviar className="btn btn-primario w-full" pendiente="Inscribiendo…">Inscribirme</BotonEnviar>
                  </form>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </>
  );
}
