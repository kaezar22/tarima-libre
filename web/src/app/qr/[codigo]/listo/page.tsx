import Image from "next/image";
import { notFound } from "next/navigation";
import * as db from "@/lib/db";
import * as m from "@/lib/modelo";
import { qrDataUrl } from "@/lib/qr";
import { cuentaPago } from "@/lib/pagos";
import { PAGO_VALIDO, QR_PREFIJO } from "@/lib/config";
import { fechaLarga } from "@/lib/fechas";
import { Mensajes, type SP } from "@/components/Mensajes";
import { Copiar } from "@/components/Copiar";
import { SubirComprobante } from "@/components/SubirComprobante";

export const metadata = { title: "Tu entrada" };
export const dynamic = "force-dynamic";

export default async function Listo({ searchParams }: { params: Promise<{ codigo: string }>; searchParams: SP }) {
  const sp = await searchParams;
  const r = await db.obtener("registros", sp.r ?? "", true);
  if (!r) notFound();
  const [e, inv] = await Promise.all([m.evento(r.evento_id), db.obtener("invitaciones", r.codigo)]);
  if (!e) notFound();
  const valido = PAGO_VALIDO.includes(r.estado_pago ?? "");
  const nombre = r.nombre.split(" ")[0];
  const resumen = (
    <div className="w-full rounded-2xl bg-papel p-4 text-left ring-1 ring-linea">
      <b className="text-lg">{e.nombre}</b><br />
      <span className="text-concreto">{fechaLarga(e.fecha)}{e.hora && ` · ${e.hora}`}<br />{e.espacio?.nombre} · {e.espacio?.barrio}</span>
      {inv?.beneficio && <p className="m-0 pt-2 text-[15px]"><b>Tu beneficio:</b> {inv.beneficio}</p>}
    </div>
  );

  if (!valido) {
    const c = cuentaPago();
    const monto = m.num(r.monto);
    return (
      <>
        <Mensajes sp={sp} />
        <section className="flex flex-col gap-4 px-5 pt-6">
          {r.estado_pago === "EN_REVISION" ? (
            <>
              <h1 className="titulo m-0 text-4xl">Estamos revisando tu pago, {nombre}</h1>
              <p className="m-0 text-concreto">Recibimos tu comprobante. Cuando confirmemos el pago te enviaremos el QR de entrada a <b>{r.email}</b>. Normalmente tarda menos de un día.</p>
              <p className="m-0 text-sm text-gris">¿Subiste la imagen equivocada? Puedes reemplazarla:</p>
              <SubirComprobante registroId={r.registro_id} />
            </>
          ) : (
            <>
              <h1 className="titulo m-0 text-4xl">{r.estado_pago === "RECHAZADO" ? "No pudimos confirmar tu pago" : `Aparta tu entrada, ${nombre}`}</h1>
              {r.estado_pago === "RECHAZADO" && <p className="m-0 rounded-xl bg-[#FBE3DC] p-3 text-[#9A2B0C]">{r.motivo_rechazo || "Revisa que el monto y la cuenta sean los correctos."} Puedes subir otro comprobante.</p>}
              <div className="flex flex-col gap-3 rounded-2xl bg-tinta p-5 text-crema">
                <span className="text-sm text-[#D8D3C8]">1. Paga exactamente</span>
                <div className="flex items-center justify-between gap-3">
                  <span className="titulo text-5xl text-naranja">{m.pesos(monto)}</span>
                  <Copiar texto={String(monto)} etiqueta="Copiar" className="btn btn-chico flex-none border-[1.5px] border-crema text-crema" />
                </div>
                <span className="text-sm text-[#D8D3C8]">Los últimos pesos identifican tu pago. No redondees el valor.</span>
                <span className="pt-2 text-sm text-[#D8D3C8]">a la llave {c.medio}</span>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-2xl font-bold">{c.llave}</span>
                  <Copiar texto={c.llave} etiqueta="Copiar" className="btn btn-chico flex-none border-[1.5px] border-crema text-crema" />
                </div>
                {c.titular && <span className="text-sm text-[#D8D3C8]">A nombre de {c.titular}</span>}
              </div>
              <div className="flex flex-col gap-2">
                <span className="font-semibold">2. Envía el comprobante</span>
                <p className="m-0 rounded-xl bg-papel p-3 text-[15px] ring-1 ring-linea">Por correo a <b>{c.correo}</b> con tu identificación <b>{r.identificacion}</b> en el asunto, o súbelo aquí mismo:</p>
                <SubirComprobante registroId={r.registro_id} />
              </div>
              <p className="m-0 text-sm text-gris">3. Cuando confirmemos el pago te llega el QR de entrada a <b>{r.email}</b>. También te enviamos este enlace por correo.</p>
            </>
          )}
          {resumen}
        </section>
      </>
    );
  }

  const qr = await qrDataUrl(QR_PREFIJO + r.registro_id);
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col items-center gap-4 px-5 pt-6 text-center">
        <h1 className="titulo m-0 text-4xl">¡Listo, {nombre}!</h1>
        <p className="m-0 text-concreto">Muestra este código en la puerta. Es personal y sirve para una sola entrada.</p>
        <div className="rounded-3xl bg-papel p-5 ring-1 ring-linea">
          <Image src={qr} alt="Tu código QR de entrada" width={260} height={260} unoptimized />
          <p className="m-0 pt-2 font-mono text-sm tracking-widest text-gris">{r.registro_id.toUpperCase()}</p>
        </div>
        {resumen}
        <a href={qr} download={`mi-qr-${e.nombre.replace(/\W+/g, "-").toLowerCase()}.png`} className="btn btn-primario w-full no-underline">Guardar imagen del QR</a>
        <p className="m-0 text-sm text-gris">
          {r.email_enviado === "SI" ? `También te lo enviamos a ${r.email}.` : "Guarda una captura de pantalla de este código."}
        </p>
      </section>
    </>
  );
}
