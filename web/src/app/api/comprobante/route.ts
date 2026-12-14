import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/auth";
import * as db from "@/lib/db";
import { leerComprobanteLocal, procesarComprobante, urlComprobante } from "@/lib/pagos";

// El comprador sube su comprobante. Se identifica con el id del registro (secreto, va en su enlace).
export async function POST(req: Request) {
  const fd = await req.formData();
  const id = String(fd.get("r") ?? "");
  const archivo = fd.get("comprobante");
  const reg = id ? await db.obtener("registros", id, true) : undefined;
  if (!reg) return NextResponse.json({ error: "Registro no encontrado." }, { status: 404 });
  if (!["PENDIENTE", "RECHAZADO", "EN_REVISION"].includes(reg.estado_pago)) {
    return NextResponse.json({ error: "Este registro no necesita comprobante." }, { status: 400 });
  }
  if (!(archivo instanceof File) || !archivo.type.startsWith("image/")) {
    return NextResponse.json({ error: "Sube una imagen (captura o foto del comprobante)." }, { status: 400 });
  }
  try {
    await procesarComprobante(reg, Buffer.from(await archivo.arrayBuffer()), archivo.type || "image/jpeg", "web");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo subir." }, { status: 500 });
  }
}

// Solo admin: ver el comprobante (URL firmada temporal o archivo local).
export async function GET(req: Request) {
  const u = await usuarioActual();
  if (!u || u.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const qs = new URL(req.url).searchParams;
  const fila = qs.get("c") ? await db.obtener("correos_pago", qs.get("c") ?? "", true) : await db.obtener("registros", qs.get("r") ?? "", true);
  const reg = fila;
  if (!reg?.comprobante) return NextResponse.json({ error: "Sin comprobante" }, { status: 404 });
  const url = urlComprobante(reg.comprobante);
  if (url) return NextResponse.redirect(url);
  const buf = await leerComprobanteLocal(reg.comprobante);
  if (!buf) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}
