import Link from "next/link";
import * as auth from "@/lib/auth";
import { CLAVE_MIN } from "@/lib/config";
import { guardarNuevaClave } from "../../acciones/cuenta";
import { BotonEnviar } from "@/components/BotonEnviar";
import { Mensajes, type SP } from "@/components/Mensajes";

export const metadata = { title: "Nueva contraseña" };
export const dynamic = "force-dynamic";

export default async function NuevaClave({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const t = sp.t ?? "";
  const u = await auth.leerEnlace("clave", t);
  return (
    <>
      <Mensajes sp={sp} />
      <section className="flex flex-col gap-4 px-5 pt-8">
        <h1 className="titulo m-0 text-4xl">Nueva contraseña</h1>
        {!u ? (
          <p className="m-0 rounded-xl bg-gris-suave p-4">Este enlace venció o ya se usó. <Link href="/cuenta/recuperar">Pide uno nuevo</Link>.</p>
        ) : (
          <form action={guardarNuevaClave} className="flex flex-col gap-4">
            <input type="hidden" name="t" value={t} />
            <p className="m-0 text-concreto">Cuenta: <b>{u.email}</b></p>
            <label className="flex flex-col gap-1.5 font-semibold">Nueva contraseña
              <input name="pin" type="password" minLength={CLAVE_MIN} maxLength={100} autoComplete="new-password" required className="campo font-normal" /></label>
            <label className="flex flex-col gap-1.5 font-semibold">Repítela
              <input name="pin2" type="password" minLength={CLAVE_MIN} maxLength={100} autoComplete="new-password" required className="campo font-normal" /></label>
            <p className="-mt-2 m-0 text-sm text-gris">Mínimo {CLAVE_MIN} caracteres. Mezcla letras y números.</p>
            <BotonEnviar pendiente="Guardando…">Guardar y entrar</BotonEnviar>
          </form>
        )}
      </section>
    </>
  );
}
