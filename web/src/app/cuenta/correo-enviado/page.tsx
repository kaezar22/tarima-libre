import Link from "next/link";
import { reenviarVerificacion } from "../../acciones/cuenta";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Confirma tu correo" };

export default async function CorreoEnviado({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-4 px-5 pt-8">
        <h1 className="titulo m-0 text-4xl">Revisa tu correo</h1>
        <p className="m-0 text-[16px] text-concreto">
          {sp.email ? <>Enviamos un enlace de confirmación a <b>{sp.email}</b>.</> : "Te enviamos un enlace de confirmación."} Ábrelo para activar tu cuenta. Vence en 48 horas.
        </p>
        <p className="m-0 rounded-xl bg-gris-suave p-4 text-[15px]">¿No te llegó? Espera un par de minutos y revisa la carpeta de spam o promociones. Si sigue sin aparecer, pide uno nuevo:</p>
        <form action={reenviarVerificacion} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 font-semibold">Correo
            <input name="email" type="email" required defaultValue={sp.email} autoComplete="email" className="campo font-normal" /></label>
          <BotonEnviar className="btn btn-borde" pendiente="Enviando…">Reenviar correo</BotonEnviar>
        </form>
        <p className="m-0 text-sm text-gris">¿Ya lo confirmaste? <Link href={`/ingresar${sp.email ? `?email=${encodeURIComponent(sp.email)}` : ""}`}>Ingresa aquí</Link>.</p>
      </section>
    </>
  );
}
