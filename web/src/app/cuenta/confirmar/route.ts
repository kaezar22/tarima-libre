// Enlace del correo de confirmación: activa la cuenta e inicia sesión.
import { NextResponse, type NextRequest } from "next/server";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import { avisarAdmins } from "@/lib/correo";

export const dynamic = "force-dynamic";

function ir(req: NextRequest, ruta: string, m: { ok?: string; error?: string }) {
  const u = new URL(ruta, req.nextUrl.origin);
  if (m.ok) u.searchParams.set("ok", m.ok);
  if (m.error) u.searchParams.set("error", m.error);
  return NextResponse.redirect(u, 303);
}

export async function GET(req: NextRequest) {
  const u = await auth.leerEnlace("verificar", req.nextUrl.searchParams.get("t") ?? "");
  if (!u) return ir(req, "/cuenta/correo-enviado", { error: "El enlace no es válido o ya venció. Pide uno nuevo." });
  if (u.estado === "ACTIVO") return ir(req, `/ingresar?email=${encodeURIComponent(u.email)}`, { ok: "Tu correo ya estaba confirmado. Ingresa con tu contraseña." });
  if (u.estado !== "SIN_VERIFICAR") return ir(req, "/ingresar", { error: "Esta cuenta no está activa. Escríbenos a hello@tarimalibre.com." });
  await db.actualizar("usuarios", u.usuario_id, { estado: "ACTIVO", intentos_fallidos: "0", bloqueado_hasta: "" });
  await auth.iniciarSesion(u.usuario_id);
  if (u.rol === "espacio") {
    // Avisar a los administradores: hay que verificar al productor antes de que publique
    const admins = (await db.leer("usuarios", true)).filter((x) => x.rol === "admin" && x.estado === "ACTIVO").map((x) => x.email);
    const esp = (await db.filtrar("espacios", { usuario_id: u.usuario_id }, true))[0];
    await avisarAdmins({
      para: admins, asunto: `Nuevo productor por verificar: ${esp?.nombre ?? u.nombre}`,
      html: `<p><b>${esp?.nombre ?? ""}</b> · ${u.nombre} (${u.email}) confirmó su correo.<br>Cédula del representante: ${esp?.cedula_representante || "—"}</p>
        <p>Verifícalo en <a href="${req.nextUrl.origin}/admin">Administración</a> para que pueda publicar eventos.</p>`,
    }).catch(() => undefined);
  }
  const bienvenida = u.rol === "espacio"
    ? "¡Correo confirmado! Completa los datos de tu cuenta; te avisaremos cuando la verifiquemos para publicar eventos."
    : "¡Correo confirmado! Completa tu perfil y empieza a promocionar eventos.";
  return ir(req, u.rol === "espacio" ? "/mi-espacio?tab=datos" : u.rol === "promotor" ? "/perfil" : auth.inicioDe(u), { ok: bienvenida });
}
