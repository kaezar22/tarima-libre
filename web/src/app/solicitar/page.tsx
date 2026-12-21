import Link from "next/link";
import { solicitar } from "../acciones/sesion";
import { Mensajes, type SP } from "@/components/Mensajes";
import { BotonEnviar } from "@/components/BotonEnviar";
import { CLAVE_MIN } from "@/lib/config";

export const metadata = { title: "Crear cuenta" };

export default async function Solicitar({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const rol = sp.rol === "espacio" ? "espacio" : "promotor";
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-4 px-5 pt-8">
        <h1 className="titulo m-0 text-4xl">Crea tu cuenta</h1>
        <nav aria-label="Tipo de cuenta" className="grid grid-cols-2 gap-2">
          {([["promotor", "Promotor o artista"], ["espacio", "Productor o establecimiento"]] as const).map(([v, t]) => (
            <Link key={v} href={`/solicitar?rol=${v}`} aria-current={rol === v ? "page" : undefined}
              className={`flex min-h-12 items-center justify-center rounded-xl border-[1.5px] px-3 text-center text-[15px] font-semibold no-underline ${rol === v ? "border-tinta bg-naranja-suave text-tinta" : "border-linea bg-papel text-concreto"}`}>{t}</Link>
          ))}
        </nav>
        <p className="m-0 text-concreto">{rol === "espacio"
          ? "Publica tus eventos, recibe promotores que los difunden y vende las entradas con Tarima Libre. Al crear la cuenta te enviamos un correo para confirmarla; antes de publicar verificamos tus datos."
          : "Inscríbete a eventos, comparte tu código y gana una comisión por cada entrada vendida. Te enviaremos un correo para confirmar tu cuenta."}</p>
        {!sp.ok && (
          <form action={solicitar} className="flex flex-col gap-4">
            <input type="hidden" name="rol" value={rol} />
            <label className="flex flex-col gap-1.5 font-semibold">Nombre completo
              <input name="nombre" required autoComplete="name" defaultValue={sp.nombre} className="campo font-normal" /></label>
            {rol === "espacio" && (
              <>
                <label className="flex flex-col gap-1.5 font-semibold">Nombre del establecimiento o productora
                  <input name="establecimiento" required defaultValue={sp.establecimiento} className="campo font-normal" /></label>
                <label className="flex flex-col gap-1.5 font-semibold">Cédula del representante legal
                  <input name="cedula" required inputMode="numeric" minLength={5} maxLength={20} defaultValue={sp.cedula} className="campo font-normal" /></label>
                <label className="flex items-center gap-3 text-[15px]">
                  <input type="checkbox" name="sin_local" defaultChecked={sp.sin_local === "on"} className="h-5 w-5 accent-[#EC6A24]" />Soy productor de eventos y no tengo local propio</label>
              </>
            )}
            <label className="flex flex-col gap-1.5 font-semibold">Correo
              <input name="email" type="email" required autoComplete="email" defaultValue={sp.email} className="campo font-normal" /></label>
            <label className="flex flex-col gap-1.5 font-semibold">Celular
              <input name="celular" type="tel" autoComplete="tel" defaultValue={sp.celular} className="campo font-normal" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 font-semibold">Contraseña
                <input name="pin" type="password" minLength={CLAVE_MIN} maxLength={100} autoComplete="new-password" required className="campo font-normal" /></label>
              <label className="flex flex-col gap-1.5 font-semibold">Repítela
                <input name="pin2" type="password" minLength={CLAVE_MIN} maxLength={100} autoComplete="new-password" required className="campo font-normal" /></label>
            </div>
            <p className="-mt-2 m-0 text-sm text-gris">Mínimo {CLAVE_MIN} caracteres. Mezcla letras y números.</p>
            {rol === "espacio" && <p className="m-0 text-sm text-gris">Después de confirmar tu correo completas las fotos del lugar, la descripción y tu llave de pago.</p>}
            <label className="flex items-start gap-3 text-[15px]">
              <input type="checkbox" name="acepta" required className="mt-1 h-5 w-5 accent-[#EC6A24]" />
              <span>Acepto la <Link href="/privacidad" target="_blank">política de tratamiento de datos personales</Link>.</span>
            </label>
            <BotonEnviar pendiente="Enviando…">Crear cuenta</BotonEnviar>
          </form>
        )}
        {sp.ok && <Link href="/" className="btn btn-borde self-start">Volver al inicio</Link>}
      </section>
    </>
  );
}
