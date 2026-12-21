"use server";
// Reenvío de confirmación y recuperación de contraseña por correo.
import { redirect } from "next/navigation";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import { enviarRecuperacion, enviarVerificacion } from "@/lib/correo";
import { txt, volver } from "./util";

/** Respuesta igual exista o no la cuenta, para no revelar qué correos están registrados. */
export async function reenviarVerificacion(fd: FormData) {
  const email = txt(fd, "email", 200);
  const ir = `/cuenta/correo-enviado?email=${encodeURIComponent(email)}`;
  const u = auth.emailValido(email) ? await auth.buscarPorEmail(email) : undefined;
  if (u?.estado === "SIN_VERIFICAR") await enviarVerificacion({ para: u.email, nombre: u.nombre, token: auth.crearEnlace("verificar", u, 48) });
  else if (u?.estado === "ACTIVO") volver(`/ingresar?email=${encodeURIComponent(email)}`, { ok: "Tu correo ya está confirmado. Ingresa con tu contraseña." });
  volver(ir, { ok: "Si hay una cuenta pendiente con ese correo, te enviamos un nuevo enlace. Revisa también la carpeta de spam." });
}

export async function pedirNuevaClave(fd: FormData) {
  const email = txt(fd, "email", 200);
  const u = auth.emailValido(email) ? await auth.buscarPorEmail(email) : undefined;
  if (u && ["ACTIVO", "SIN_VERIFICAR"].includes(u.estado)) {
    await enviarRecuperacion({ para: u.email, nombre: u.nombre, token: auth.crearEnlace("clave", u, 1) });
  }
  volver(`/cuenta/recuperar?enviado=1&email=${encodeURIComponent(email)}`,
    { ok: "Si hay una cuenta con ese correo, te enviamos un enlace para crear una nueva contraseña. Revisa también la carpeta de spam." });
}

export async function guardarNuevaClave(fd: FormData) {
  const token = txt(fd, "t", 400);
  const u = await auth.leerEnlace("clave", token);
  if (!u) volver("/cuenta/recuperar", { error: "El enlace venció o ya se usó. Pide uno nuevo." });
  const clave = txt(fd, "pin", 100), clave2 = txt(fd, "pin2", 100);
  const e = auth.validarClaveNueva(clave, clave2);
  if (e) volver(`/cuenta/nueva-clave?t=${encodeURIComponent(token)}`, { error: e });
  if (!["ACTIVO", "SIN_VERIFICAR"].includes(u.estado)) volver("/ingresar", { error: "Esta cuenta no está activa. Escríbenos a hello@tarimalibre.com." });
  await auth.cambiarPin(u.usuario_id, clave);
  // Abrir el enlace prueba que el correo es suyo: también confirma la cuenta
  if (u.estado === "SIN_VERIFICAR") await db.actualizar("usuarios", u.usuario_id, { estado: "ACTIVO" });
  await auth.iniciarSesion(u.usuario_id);
  redirect(auth.inicioDe(u));
}
