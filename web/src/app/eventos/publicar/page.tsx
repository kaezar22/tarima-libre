import Link from "next/link";
import * as m from "@/lib/modelo";
import { exigir } from "@/lib/auth";
import { COMISION_PLATAFORMA, DIAS_CIERRE_INSCRIPCION, DIAS_MIN_PUBLICAR, GENEROS, TIPOS_EVENTO } from "@/lib/config";
import { hoy, sumarDias } from "@/lib/fechas";
import { publicar } from "../../acciones/eventos";
import { BotonEnviar } from "@/components/BotonEnviar";
import { ImagenEvento } from "@/components/ImagenEvento";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Publicar evento" };
export const dynamic = "force-dynamic";

const Campo = ({ t, nota, children }: { t: string; nota?: string; children: React.ReactNode }) => (
  <label className="flex flex-col gap-1.5 font-semibold">{t}{nota && <span className="text-sm font-normal text-gris">{nota}</span>}{children}</label>
);

export default async function Publicar({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await exigir("espacio");
  const esp = await m.espacioDeUsuario(u.usuario_id);
  const minimo = sumarDias(hoy(), DIAS_MIN_PUBLICAR);
  if (!esp || esp.verificado !== "SI") {
    return (
      <>
        <Mensajes sp={sp} />
        <section className="flex flex-col gap-3 px-4 pt-8">
          <h1 className="titulo m-0 text-4xl">Publicar evento</h1>
          <p className="m-0 rounded-xl bg-gris-suave p-4">
            {!esp ? <>Primero completa los datos de tu cuenta en <Link href="/mi-espacio?tab=datos">Mi espacio</Link>.</> : "Tu cuenta está pendiente de verificación. Cuando la aprobemos podrás publicar eventos."}
          </p>
        </section>
      </>
    );
  }
  const lugarBase = [esp.nombre, esp.direccion || esp.barrio, esp.ciudad].filter(Boolean).join(", ");
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-2 px-4 pt-6">
        <h1 className="titulo m-0 text-4xl">Publicar evento</h1>
        <p className="m-0 text-[15px] text-concreto">
          {DIAS_MIN_PUBLICAR > 0 && `Publica con al menos ${DIAS_MIN_PUBLICAR} días de anticipación. `}Los promotores podrán inscribirse {DIAS_CIERRE_INSCRIPCION > 0 ? `hasta ${DIAS_CIERRE_INSCRIPCION} días antes del evento` : "hasta el día del evento"} y vender con su código.
        </p>
      </section>
      <form action={publicar} className="flex flex-col gap-4 px-4 pt-4">
        <Campo t="Nombre del evento"><input name="nombre" required minLength={3} maxLength={120} className="campo font-normal" /></Campo>
        <Campo t="Descripción del evento"><textarea name="descripcion" required minLength={20} maxLength={1500} rows={4} placeholder="Line-up, qué va a pasar, a quién va dirigido…" className="campo font-normal" /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo t="Tipo de evento"><select name="tipo_evento" className="campo font-normal">{TIPOS_EVENTO.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          <Campo t="Género"><select name="genero" defaultValue={m.lista(esp.generos)[0]} className="campo font-normal">{GENEROS.map((g) => <option key={g}>{g}</option>)}</select></Campo>
        </div>
        <Campo t="Artistas" nota="Opcional, separados por coma"><input name="artistas" maxLength={300} className="campo font-normal" /></Campo>
        <Campo t="Lugar de realización"><input name="lugar" required maxLength={200} defaultValue={lugarBase} className="campo font-normal" /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo t="Fecha"><input name="fecha" type="date" required min={minimo} defaultValue={sumarDias(hoy(), DIAS_MIN_PUBLICAR + 7)} className="campo font-normal" /></Campo>
          <Campo t="Hora de inicio"><input name="hora" type="time" required defaultValue="21:00" className="campo font-normal" /></Campo>
        </div>
        <Campo t="Capacidad del lugar"><input name="capacidad" type="number" min={1} max={100000} required defaultValue={m.num(esp.capacidad) || 100} className="campo font-normal" /></Campo>
        <ImagenEvento />

        <fieldset className="m-0 flex flex-col gap-4 rounded-2xl bg-naranja-suave p-4">
          <legend className="sr-only">Venta de entradas</legend>
          <h2 className="titulo m-0 text-2xl">Venta de entradas</h2>
          <Campo t="Precio de la entrada">
            <span className="flex items-center gap-1 rounded-xl border-[1.5px] border-linea bg-papel px-3"><span className="text-gris">$</span>
              <input name="precio" type="number" min={0} step={500} required defaultValue={30000} className="h-12 w-full bg-transparent font-normal outline-none" /></span>
          </Campo>
          <Campo t="Comisión para el promotor por entrada vendida" nota="Porcentaje del precio. Puedes ofrecer otra comisión a cada promotor después.">
            <span className="flex items-center gap-1 rounded-xl border-[1.5px] border-linea bg-papel px-3">
              <input name="comision" type="number" min={0} max={100 - COMISION_PLATAFORMA} required defaultValue={10} className="h-12 w-full bg-transparent font-normal outline-none" /><span className="text-gris">%</span></span>
          </Campo>
          <Campo t="Beneficio para quien compre con código de promotor" nota="Opcional. Ej.: una cerveza de bienvenida.">
            <input name="beneficio" maxLength={200} className="campo font-normal" />
          </Campo>
          <Campo t="Llave de pago para recibir el dinero de las ventas" nota="Nequi, Bre-B o cuenta. Te transferimos el último día hábil del mes.">
            <input name="llave_pago" maxLength={120} defaultValue={esp.llave_pago} className="campo font-normal" />
          </Campo>
          <p className="m-0 text-sm text-concreto">Tarima Libre recauda el dinero y retiene el {COMISION_PLATAFORMA} % de cada entrada. De cada entrada vendida con código se descuenta además la comisión del promotor.</p>
        </fieldset>

        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" name="normas" required className="mt-1 h-5 w-5 flex-none accent-[#EC6A24]" />
          <span>Confirmo que el evento cuenta con los permisos y autorizaciones que le corresponden y cumple la normativa vigente para su tipo y lugar.</span>
        </label>
        <BotonEnviar pendiente="Publicando…">Publicar evento</BotonEnviar>
      </form>
    </>
  );
}
