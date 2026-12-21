import Link from "next/link";
import { pedirNuevaClave } from "../../acciones/cuenta";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Recuperar contraseña" };

export default async function Recuperar({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-4 px-5 pt-8">
        <h1 className="titulo m-0 text-4xl">Recuperar contraseña</h1>
        <p className="m-0 text-[16px] text-concreto">Escribe el correo de tu cuenta y te enviaremos un enlace para crear una nueva contraseña.</p>
        <form action={pedirNuevaClave} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 font-semibold">Correo
            <input name="email" type="email" required defaultValue={sp.email} autoComplete="email" className="campo font-normal" /></label>
          <BotonEnviar pendiente="Enviando…">{sp.enviado ? "Enviar de nuevo" : "Enviar enlace"}</BotonEnviar>
        </form>
        <p className="m-0 text-sm text-gris"><Link href="/ingresar">Volver a ingresar</Link></p>
      </section>
    </>
  );
}
