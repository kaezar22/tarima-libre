import { NextResponse } from "next/server";
import crypto from "crypto";
import { usuarioActual } from "@/lib/auth";
import { revisarBuzon } from "@/lib/buzon";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Para un servicio programado (p. ej. cron-job.org cada 10 minutos):
//   GET https://tarimalibre.com/api/revisar-correos?clave=<CRON_SECRET>
// También funciona con la sesión de un admin.
export async function GET(req: Request) {
  const clave = new URL(req.url).searchParams.get("clave") || "";
  const esperada = process.env.CRON_SECRET || "";
  const porClave = esperada.length >= 16 && clave.length === esperada.length &&
    crypto.timingSafeEqual(Buffer.from(clave), Buffer.from(esperada));
  if (!porClave) {
    const u = await usuarioActual();
    if (!u || u.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    return NextResponse.json(await revisarBuzon());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 500 });
  }
}
