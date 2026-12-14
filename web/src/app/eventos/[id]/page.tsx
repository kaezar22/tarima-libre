import Image from "next/image";
import Link from "next/link";
import { listaFotos, sinOptimizar } from "@/lib/fotos";
import { notFound } from "next/navigation";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { usuarioActual } from "@/lib/auth";
import { DIMENSIONES, ESTADOS_EVENTO, type Fila } from "@/lib/config";
import { fechaCorta, fechaLarga, hoy } from "@/lib/fechas";
import { calificar, cambiarComision, cancelar, inscribirse, realizar, responder } from "../../acciones/eventos";
import { COMISION_PLATAFORMA } from "@/lib/config";
import { Copiar } from "@/components/Copiar";
import { cambiarPrecio } from "../../acciones/pagos";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Demo } from "@/components/Demo";
import { Mensajes, type SP } from "@/components/Mensajes";
import { IcoQr, IcoVolver } from "@/components/Iconos";

export const dynamic = "force-dynamic";

export default async function DetalleEvento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [e, u] = await Promise.all([m.evento(id), usuarioActual()]);
  if (!e) notFound();
  const completo = await m.puedeVerDetalle(u, e);

  // Público: solo nombre y asistentes de eventos realizados
  if (!completo) {
    if (e.estado !== "REALIZADA") notFound();
    return (
      <section className="flex flex-col gap-3 px-4 pt-8">
        <Demo si={e.demo} className="self-start" />
        <h1 className="titulo m-0 text-4xl">{e.nombre}</h1>
        <p className="m-0"><b className="titulo text-5xl text-naranja-osc">{e.asistentes_reales}</b> asistentes verificados</p>
        <p className="m-0 text-gris"><Link href="/ingresar">Ingresa</Link> para ver el detalle completo del evento.</p>
      </section>
    );
  }

  const esEspacio = u?.rol === "espacio" && e.espacio?.usuario_id === u.usuario_id;
  const esAdmin = u?.rol === "admin";
  const yo = u?.rol === "promotor" ? await m.promotorDeUsuario(u.usuario_id) : undefined;
  const miEp = yo ? e.promotores.find((p) => p.promotor_id === yo.promotor_id) : undefined;
  const realizado = e.estado === "REALIZADA";
  const precio = m.num(e.precio);
  const regsEv = await db.filtrar("registros", { evento_id: e.evento_id });
  const pagados = regsEv.filter((r) => r.estado_pago === "APROBADO");
  const ventas = { pagadas: pagados.length, total: pagados.reduce((s, r) => s + m.num(r.monto), 0), pendientes: regsEv.filter((r) => ["PENDIENTE", "EN_REVISION"].includes(r.estado_pago)).length };
  const portada = e.imagen || listaFotos(e.espacio?.fotos ?? "")[0]?.url;
  const publicado = m.esPublicado(e);
  const liq = publicado && (esEspacio || esAdmin || miEp) ? await m.liquidacion(e) : undefined;
  const miLiq = liq && miEp ? liq.porPromotor.find((p) => p.promotor_id === miEp.promotor_id) : undefined;
  const directa = publicado && (esEspacio || esAdmin) ? (await db.filtrar("invitaciones", { evento_id: e.evento_id })).find((i) => !i.promotor_id) : undefined;
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || "https://tarimalibre.com").replace(/\/+$/, "");
  const pctBase = m.num(e.comision_promotor);
  const [bs, cals, qr] = await Promise.all([
    m.beneficiosDe(e.espacio_id),
    db.filtrar("calificaciones", { evento_id: e.evento_id }),
    e.estado === "ACEPTADA" ? m.checkinsPorPromotor(e.evento_id) : Promise.resolve({} as Record<string, number>),
  ]);
  const totalReal = m.num(e.asistentes_reales), totalEsp = m.num(e.asistentes_esperados);
  const pct = totalEsp ? Math.round((totalReal / totalEsp) * 100) : 0;
  const ambos = new Set(cals.map((c) => c.de_tipo)).size >= 2;
  const pubCals = cals.filter(() => ambos || (realizado && (Date.parse(hoy()) - Date.parse(e.fecha)) / 86400000 >= 14));
  const nombreDe = (c: Fila) => c.de_tipo === "espacio" ? e.espacio?.nombre : e.promotores.find((p) => p.promotor_id === c.de_id)?.promotor?.nombre;
  const nombreA = (c: Fila) => c.a_tipo === "espacio" ? e.espacio?.nombre : e.promotores.find((p) => p.promotor_id === c.a_id)?.promotor?.nombre;

  // Qué puede calificar el usuario
  const porCalificar: { aId: string; aTipo: "espacio" | "promotor"; nombre: string }[] = [];
  if (realizado && esEspacio) {
    for (const p of e.promotores) if (!cals.some((c) => c.de_tipo === "espacio" && c.a_id === p.promotor_id)) porCalificar.push({ aId: p.promotor_id, aTipo: "promotor", nombre: p.promotor?.nombre ?? "" });
  }
  if (realizado && miEp && !cals.some((c) => c.de_tipo === "promotor" && c.de_id === miEp.promotor_id)) {
    porCalificar.push({ aId: e.espacio_id, aTipo: "espacio", nombre: e.espacio?.nombre ?? "" });
  }
  const maxProm = Math.max(...e.promotores.map((p) => Math.max(m.num(p.asistentes_reales), m.num(p.asistentes_prometidos))), 1);

  return (
    <>
      <Mensajes sp={sp} />
      <header className="flex items-center gap-2 px-2 pt-3">
        <Link href="/eventos" aria-label="Volver a eventos" className="flex h-11 w-11 items-center justify-center text-tinta"><IcoVolver /></Link>
        <span className="font-semibold">{publicado && e.estado === "ACEPTADA" ? (m.inscripcionAbierta(e) ? "A la venta · inscripciones abiertas" : "A la venta") : ESTADOS_EVENTO[e.estado]}</span>
        <Demo si={e.demo} className="ml-auto mr-3" />
      </header>

      {portada && (
        <div className="px-4 pb-3">
          <Image src={portada} alt={`${e.espacio?.nombre}`} width={1200} height={600} className="h-40 w-full rounded-2xl object-cover" unoptimized={sinOptimizar(portada)} />
        </div>
      )}
      <section className="flex flex-col gap-1.5 px-4 pt-1">
        <span className="text-sm text-gris">{fechaLarga(e.fecha)}{e.hora && ` · ${e.hora}`} · {e.genero}</span>
        <h1 className="titulo m-0 text-4xl">{e.nombre}</h1>
        {e.lugar ? <span className="font-semibold text-naranja-osc">{e.lugar}</span>
          : e.espacio && <Link href={`/espacios/${e.espacio_id}`} className="font-semibold text-naranja-osc">en {e.espacio.nombre} · {e.espacio.barrio}</Link>}
        {publicado && <span className="text-sm text-gris">Organiza {e.espacio?.nombre}{e.tipo_evento && ` · ${e.tipo_evento}`}{m.capacidadDe(e) > 0 && ` · capacidad ${m.capacidadDe(e)}`}</span>}
      </section>

      {e.descripcion && <section className="px-4 pt-4"><p className="m-0 whitespace-pre-line text-[16px] leading-relaxed text-concreto">{e.descripcion}</p></section>}

      {publicado && u?.rol === "promotor" && !miEp && e.estado === "ACEPTADA" && (
        <section className="px-4 pt-5">
          <div className="flex flex-col gap-3 rounded-2xl bg-naranja-suave p-4">
            <h2 className="titulo m-0 text-2xl">Promociona este evento</h2>
            <div className="flex items-end gap-3"><span className="titulo text-5xl leading-none text-naranja-osc">{pctBase}%</span>
              <span className="pb-1 text-[15px]">de comisión por entrada{precio > 0 && <> · <b>{m.pesos((precio * pctBase) / 100)}</b> por cada una</>}</span></div>
            {e.beneficio_promotor && <p className="m-0 text-[15px]"><b>Beneficio para tu público:</b> {e.beneficio_promotor}</p>}
            {m.inscripcionAbierta(e) ? (
              <form action={inscribirse} className="flex flex-col gap-2">
                <input type="hidden" name="evento_id" value={e.evento_id} />
                <BotonEnviar pendiente="Inscribiendo…">Inscribirme y recibir mi código</BotonEnviar>
                <span className="text-sm text-concreto">Inscripciones abiertas hasta el {fechaCorta(m.cierreInscripcion(e))}.</span>
              </form>
            ) : <p className="m-0 text-[15px]">Las inscripciones de promotores cerraron el {fechaCorta(m.cierreInscripcion(e))}.</p>}
          </div>
        </section>
      )}

      {realizado && (
        <section className="px-4 pt-4">
          <div className="tarjeta flex flex-col gap-2 p-4">
            <div className="flex items-end gap-3">
              <span className="titulo text-[64px] leading-[.85] text-naranja-osc">{totalReal}</span>
              <span className="pb-1 text-sm text-concreto">asistentes verificados<br />de {totalEsp} esperados</span>
              <span className={`ml-auto rounded-full px-3 py-1 text-sm font-bold ${pct >= 100 ? "bg-[#E3F2E7] text-ok" : "bg-gris-suave text-concreto"}`}>{pct}%</span>
            </div>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">{publicado ? "Promotores inscritos" : "Promotores"}</h2>
        {publicado && e.promotores.length === 0 && <p className="m-0 text-gris">Aún no se inscribe ningún promotor{m.inscripcionAbierta(e) && ` (inscripciones abiertas hasta el ${fechaCorta(m.cierreInscripcion(e))})`}.</p>}
        {publicado && e.promotores.length > 0 && (
          <div className="tarjeta flex flex-col divide-y divide-linea">
            {e.promotores.map((p) => {
              const l = liq?.porPromotor.find((x) => x.promotor_id === p.promotor_id);
              return (
                <div key={p.ep_id} className="flex flex-col gap-2 p-4">
                  <div className="flex justify-between gap-2 text-[15px]">
                    <Link href={`/promotores/${p.promotor_id}`} className="font-semibold text-tinta">{p.promotor?.nombre}</Link>
                    <span><b>{m.comisionDe(e, p)}%</b>{l && <span className="text-gris"> · {l.entradas} vendidas</span>}{realizado && <span className="text-gris"> · {p.asistentes_reales || 0} ingresaron</span>}</span>
                  </div>
                  {(esEspacio || esAdmin) && e.estado === "ACEPTADA" && (
                    <form action={cambiarComision} className="flex items-center gap-2">
                      <input type="hidden" name="evento_id" value={e.evento_id} />
                      <input type="hidden" name="ep_id" value={p.ep_id} />
                      <span className="text-sm text-gris">Comisión para este promotor</span>
                      <input name="comision" type="number" min={0} max={100 - COMISION_PLATAFORMA} defaultValue={m.comisionDe(e, p)} aria-label={`Comisión de ${p.promotor?.nombre}`} className="campo ml-auto w-20 text-right" />
                      <span className="text-gris">%</span><BotonEnviar className="btn btn-chico btn-borde" pendiente="…">Guardar</BotonEnviar>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!publicado && <div className="tarjeta flex flex-col gap-4 p-4">
          {e.promotores.map((p) => (
            <div key={p.ep_id} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-2 text-[15px]">
                <Link href={`/promotores/${p.promotor_id}`} className="font-semibold text-tinta">{p.promotor?.nombre}{p.rol === "copromotor" && <span className="font-normal text-gris"> · copromotor</span>}</Link>
                <span>{realizado ? <><b>{p.asistentes_reales || 0}</b> <span className="text-gris">/ {p.asistentes_prometidos}</span></> : <span className="text-gris">promete {p.asistentes_prometidos}</span>}</span>
              </div>
              {realizado && <div className="h-2.5 overflow-hidden rounded bg-gris-suave"><div className="h-full rounded bg-naranja" style={{ width: `${(m.num(p.asistentes_reales) / maxProm) * 100}%` }} /></div>}
            </div>
          ))}
          {realizado && <span className="flex items-center gap-1.5 text-xs text-gris"><IcoQr size={14} />Asistentes reales / prometidos por promotor</span>}
        </div>}
      </section>

      {e.artistasLista.length > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Artistas</h2>
          <div className="flex flex-wrap gap-2">{e.artistasLista.map((a) => <span key={a} className="rounded-full bg-papel px-4 py-2 text-[15px] ring-1 ring-linea">{a}</span>)}</div>
        </section>
      )}

      <section className="flex flex-col gap-2 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Entrada</h2>
        <div className="tarjeta flex flex-col gap-2 p-4 text-[15px]">
          <div className="flex items-baseline justify-between"><span className="text-concreto">Precio</span><b className="titulo text-2xl">{precio ? m.pesos(precio) : "Gratis (registro)"}</b></div>
          {precio > 0 && <div className="flex justify-between"><span className="text-concreto">Entradas pagadas</span><b>{ventas.pagadas} · {m.pesos(ventas.total)}</b></div>}
          {precio > 0 && ventas.pendientes > 0 && <div className="flex justify-between"><span className="text-concreto">Pagos por confirmar</span><b>{ventas.pendientes}</b></div>}
          {publicado && !miEp && pctBase > 0 && <div className="flex justify-between"><span className="text-concreto">Comisión base de promotores</span><b>{pctBase}%</b></div>}
          {e.beneficio_promotor && <div className="flex justify-between gap-3"><span className="text-concreto">Beneficio con código</span><b className="text-right">{e.beneficio_promotor}</b></div>}
          {directa && (
            <div className="flex flex-col gap-2 border-t border-linea pt-3">
              <span className="text-sm text-concreto">Enlace de venta directa (sin promotor). Quien llegue por un promotor puede escribir su código ahí mismo.</span>
              <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate">{`${baseUrl}/qr/${directa.codigo}`.replace(/^https?:\/\//, "")}</b><Copiar texto={`${baseUrl}/qr/${directa.codigo}`} className="btn btn-chico btn-borde" /></div>
            </div>
          )}
          {(esEspacio || esAdmin) && ["PENDIENTE", "ACEPTADA"].includes(e.estado) && (
            <form action={cambiarPrecio} className="flex gap-2 border-t border-linea pt-3">
              <input type="hidden" name="evento_id" value={e.evento_id} />
              <label className="flex flex-1 items-center gap-1 rounded-xl border-[1.5px] border-linea bg-papel px-3">
                <span className="text-gris">$</span>
                <input name="precio" inputMode="numeric" defaultValue={precio || ""} placeholder="0 = gratis" aria-label="Precio de la entrada en pesos" className="h-11 w-full bg-transparent outline-none" />
              </label>
              <BotonEnviar className="btn btn-chico btn-oscuro" pendiente="…">Guardar precio</BotonEnviar>
            </form>
          )}
        </div>
      </section>

      {liq && (esEspacio || esAdmin) && precio > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Ventas y reparto</h2>
          <div className="tarjeta flex flex-col gap-2 p-4 text-[15px]">
            <Renglon t={`${liq.entradas} entradas pagadas`} v={m.pesos(liq.bruto)} />
            <Renglon t={`Tarima Libre (${COMISION_PLATAFORMA} %)`} v={`− ${m.pesos(liq.plataforma)}`} />
            <Renglon t="Comisiones de promotores" v={`− ${m.pesos(liq.comisiones)}`} />
            <div className="flex items-baseline justify-between border-t border-linea pt-2"><b>Para ti</b><b className="titulo text-2xl text-naranja-osc">{m.pesos(liq.productor)}</b></div>
            <span className="text-xs text-gris">{e.liquidado ? `Pagado el ${fechaCorta(e.liquidado)}` : `Te transferimos el último día hábil del mes a la llave ${e.llave_pago || e.espacio?.llave_pago || "que registres"}.`}</span>
          </div>
          <h3 className="m-0 pt-2 text-lg font-bold">Compradores por promotor</h3>
          <p className="m-0 text-sm text-gris">En tiempo real. 2 horas antes del evento te enviamos la lista final por correo.</p>
          {[...liq.porPromotor.filter((p) => p.entradas > 0).map((p) => ({ t: p.nombre, c: p.compradores })), ...(liq.directas.entradas ? [{ t: "Venta directa", c: liq.directas.compradores }] : [])].map((g) => (
            <details key={g.t} className="tarjeta p-4">
              <summary className="flex cursor-pointer list-none justify-between font-semibold"><span>{g.t}</span><span>{g.c.length}</span></summary>
              <ol className="m-0 flex flex-col gap-1 pl-5 pt-2 text-[15px]">{g.c.map((r) => <li key={r.registro_id}>{r.nombre}{r.checkin === "SI" && <span className="text-ok"> · ingresó</span>}</li>)}</ol>
            </details>
          ))}
          {liq.entradas === 0 && <p className="m-0 text-gris">Aún no hay entradas pagadas.</p>}
        </section>
      )}

      {miLiq && precio > 0 && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Mis ventas</h2>
          <div className="tarjeta flex flex-col gap-2 p-4 text-[15px]">
            <Renglon t={`${miLiq.entradas} entradas pagadas con tu código`} v={m.pesos(miLiq.ventas)} />
            <div className="flex items-baseline justify-between border-t border-linea pt-2"><b>Tu comisión ({miLiq.pct} %)</b><b className="titulo text-2xl text-naranja-osc">{m.pesos(miLiq.comision)}</b></div>
            {miLiq.compradores.length > 0 && <ol className="m-0 flex flex-col gap-1 pl-5 text-[15px]">{miLiq.compradores.map((r) => <li key={r.registro_id}>{r.nombre}</li>)}</ol>}
            <span className="text-xs text-gris">Te pagamos el último día hábil del mes a tu llave {yo?.llave_pago || "(regístrala en tu perfil)"}.</span>
          </div>
        </section>
      )}

      {!publicado && <section className="flex flex-col gap-2 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Beneficios del espacio</h2>
        <div className="tarjeta flex flex-col gap-2 p-4 text-[15px]">
          {bs.promotor.map((b) => (
            <div key={b.beneficio_id} className="flex justify-between gap-3"><span className="text-concreto">Para promotores</span><b className="text-right">{b.texto}{b.tipo === "pago_por_asistente" && realizado && ` → ${m.pesos(m.num(b.valor) * totalReal)}`}</b></div>
          ))}
          {bs.publico.map((b) => <div key={b.beneficio_id} className="flex justify-between gap-3"><span className="text-concreto">Para el público</span><b className="text-right">{b.texto}</b></div>)}
          {!bs.promotor.length && !bs.publico.length && <span className="text-gris">El espacio no publica beneficios.</span>}
        </div>
      </section>}

      {(e.mensaje || e.respuesta) && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Conversación</h2>
          {e.mensaje && <p className="m-0 rounded-xl bg-papel p-3 text-[15px] ring-1 ring-linea"><span className="text-xs text-gris">Promotor</span><br />{e.mensaje}</p>}
          {e.respuesta && <p className="m-0 rounded-xl bg-naranja-suave p-3 text-[15px]"><span className="text-xs text-gris">Espacio</span><br />{e.respuesta}</p>}
        </section>
      )}

      {/* Acciones */}
      {(esEspacio || esAdmin) && e.estado === "PENDIENTE" && (
        <section className="px-4 pt-6">
          <form action={responder} className="tarjeta flex flex-col gap-3 p-4">
            <h2 className="titulo m-0 text-2xl">Responder propuesta</h2>
            <input type="hidden" name="evento_id" value={e.evento_id} />
            <textarea name="respuesta" rows={2} placeholder="Mensaje para el promotor (opcional)" className="campo" />
            <div className="grid grid-cols-2 gap-2">
              <BotonEnviar name="decision" value="aceptar" className="btn btn-primario">Aceptar</BotonEnviar>
              <BotonEnviar name="decision" value="rechazar" className="btn btn-borde" pendiente="…">Rechazar</BotonEnviar>
            </div>
          </form>
        </section>
      )}

      {(esEspacio || esAdmin) && e.estado === "ACEPTADA" && (
        <section className="px-4 pt-6">
          {e.fecha <= hoy() ? (
            <form action={realizar} className="tarjeta flex flex-col gap-3 p-4">
              <h2 className="titulo m-0 text-2xl">Cerrar evento</h2>
              <p className="m-0 text-sm text-gris">Si usaron QR Eventos, el conteo ya está puesto. Si no, escribe cuántas personas llegaron por cada promotor.</p>
              <input type="hidden" name="evento_id" value={e.evento_id} />
              {e.promotores.map((p) => (
                <label key={p.ep_id} className="flex items-center justify-between gap-3 text-[15px]">
                  <span>{p.promotor?.nombre}{qr[p.promotor_id] != null && <span className="text-xs text-ok"> · {qr[p.promotor_id]} con QR</span>}</span>
                  <input name={`reales_${p.promotor_id}`} type="number" min={0} defaultValue={qr[p.promotor_id] ?? p.asistentes_prometidos} readOnly={qr[p.promotor_id] != null} className="campo w-28 text-right" />
                </label>
              ))}
              <BotonEnviar>Marcar como realizado</BotonEnviar>
            </form>
          ) : (
            <p className="m-0 rounded-xl bg-gris-suave p-4 text-[15px]">Podrás cerrar el evento desde el {fechaCorta(e.fecha)}. Ese día abre <Link href="/puerta">Puerta</Link> para escanear los QR.</p>
          )}
        </section>
      )}

      {miEp && e.estado === "ACEPTADA" && (
        <section className="px-4 pt-6">
          <Link href="/qr" className="btn btn-oscuro w-full"><IcoQr />{publicado ? "Ver mi código para vender" : "Contar mi gente con QR Eventos"}</Link>
        </section>
      )}

      {porCalificar.map((c) => (
        <section key={c.aId} className="px-4 pt-6">
          <form action={calificar} className="tarjeta flex flex-col gap-3 p-4">
            <h2 className="titulo m-0 text-2xl">Califica a {c.nombre}</h2>
            <p className="m-0 text-sm text-gris">Se publica cuando la otra parte también califique o en 14 días. No se muestra tu nombre al público.</p>
            <input type="hidden" name="evento_id" value={e.evento_id} />
            <input type="hidden" name="a_id" value={c.aId} />
            {Object.entries(DIMENSIONES[c.aTipo]).map(([k, t]) => (
              <fieldset key={k} className="m-0 flex flex-col gap-1.5 border-0 p-0">
                <legend className="pb-1 text-[15px] font-semibold">{t}</legend>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-linea bg-crema font-bold has-[:checked]:border-tinta has-[:checked]:bg-naranja">
                      <input type="radio" name={k} value={n} defaultChecked={n === 4} className="sr-only" />{n}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <textarea name="observaciones" rows={3} maxLength={600} placeholder="Observaciones (opcional)" className="campo" />
            <BotonEnviar pendiente="Enviando…">Enviar calificación</BotonEnviar>
          </form>
        </section>
      ))}

      {realizado && (
        <section className="flex flex-col gap-2 px-4 pt-6">
          <h2 className="titulo m-0 text-2xl">Calificaciones</h2>
          {pubCals.length === 0 && <p className="m-0 text-sm text-gris">Aún no hay calificaciones publicadas para este evento.</p>}
          {pubCals.map((c) => (
            <div key={c.calificacion_id} className="tarjeta flex flex-col gap-1 p-4">
              <div className="flex justify-between text-sm"><b>{nombreDe(c)} → {nombreA(c)}</b><span className="text-naranja-osc">★ {c.general}</span></div>
              {c.observaciones && <p className="m-0 text-[15px] text-concreto">“{c.observaciones}”</p>}
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2 px-4 pt-6">
        <h2 className="titulo m-0 text-2xl">Trazabilidad</h2>
        <ol className="m-0 flex list-none flex-col gap-3 p-0 text-[15px]">
          {publicado ? <Paso t="Publicado" d={`por ${e.espacio?.nombre} · ${fechaCorta(e.creado)}`} /> : <>
            <Paso t="Propuesta enviada" d={`${e.promotores.find((p) => p.promotor_id === e.creado_por)?.promotor?.nombre ?? "Promotor"} · ${fechaCorta(e.creado)}`} />
            {e.promotores.filter((p) => p.rol === "copromotor").map((p) => <Paso key={p.ep_id} t="Copromotor" d={p.promotor?.nombre ?? ""} />)}
            {["ACEPTADA", "REALIZADA"].includes(e.estado) && <Paso t="Confirmado" d={`por ${e.espacio?.nombre}`} />}
          </>}
          {publicado && <Paso t="Inscripción de promotores" d={`${e.promotores.length} inscrito(s) · cierra ${fechaCorta(m.cierreInscripcion(e))}`} />}
          {e.estado === "RECHAZADA" && <Paso t="Rechazado" d={`por ${e.espacio?.nombre}`} />}
          {e.estado === "CANCELADA" && <Paso t="Cancelado" d={e.respuesta} />}
          {realizado && <Paso t="Realizado" d={`${totalReal} asistentes · ${fechaCorta(e.fecha)}`} />}
          {realizado && cals.length > 0 && <Paso t="Calificado" d={ambos ? "por ambas partes" : "por una de las partes"} />}
        </ol>
      </section>

      {((esEspacio || esAdmin) || miEp?.rol === "principal") && ["PENDIENTE", "ACEPTADA"].includes(e.estado) && (
        <section className="px-4 pt-8">
          <form action={cancelar}>
            <input type="hidden" name="evento_id" value={e.evento_id} />
            <BotonEnviar className="btn btn-borde w-full" pendiente="Cancelando…">Cancelar evento</BotonEnviar>
          </form>
        </section>
      )}
    </>
  );
}

function Renglon({ t, v }: { t: string; v: string }) {
  return <div className="flex justify-between gap-3"><span className="text-concreto">{t}</span><b>{v}</b></div>;
}

function Paso({ t, d }: { t: string; d: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-naranja" />
      <span><b>{t}</b>{d && <span className="text-concreto"> · {d}</span>}</span>
    </li>
  );
}
