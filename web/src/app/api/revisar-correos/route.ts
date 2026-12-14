import { NextResponse } from "next/server";
import crypto from "crypto";
import { usuarioActual } from "@/lib/auth";
import { revisarBuzon } from "@/lib/buzon";
import { enviarListasPendientes } from "@/lib/listas";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Para un servicio programado (p. ej. cron-job.org cada 10 minutos):
//   GET https://tarimalibre.com/api/revisar-correos?clave=<CRON_SECRET>
// También funciona con la sesión de un admin. Además envía las listas finales de compradores
// a los productores 2 horas antes de cada evento.
export async function GET(req: Request) {
  const clave = new URL(req.url).searchParams.get("clave") || "";
  const esperada = process.env.CRON_SECRET || "";
  const porClave = esperada.length >= 16 && clave.length === esperada.length &&
    crypto.timingSafeEqual(Buffer.from(clave), Buffer.from(esperada));
  if (!porClave) {
    const u = await usuarioActual();
    if (!u || u.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  let listas: string[] | string = [];
  try { listas = await enviarListasPendientes(); } catch (e) { listas = `Error: ${e instanceof Error ? e.message : e}`; }
  try {
    return NextResponse.json({ ...(await revisarBuzon()), listas });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error", listas }, { status: 500 });
  }
}
