"use server";
import { redirect } from "next/navigation";
import * as auth from "@/lib/auth";
import * as db from "@/lib/db";
import { cargarDemo } from "@/lib/demo";
import { PIN_BLOQUEO_MINUTOS, POLITICA_VERSION, PRODUCTORA } from "@/lib/config";
import { txt, volver } from "./util";

export async function ingresar(fd: FormData) {
  const email = txt(fd, "email", 200), pin = txt(fd, "pin", 100);
  const destino = txt(fd, "destino", 200);
  const { estado, u } = await auth.verificar(email, pin);
  const q = `/ingresar?email=${encodeURIComponent(email)}`;
  if (estado === "OK" && u) {
    await auth.iniciarSesion(u.usuario_id);
    const inicio = u.rol === "espacio" ? "/mi-espacio" : u.rol === "admin" ? "/admin" : "/promocionar";
    redirect(destino.startsWith("/") && !destino.startsWith("//") ? destino : inicio);
  }
  if (estado === "BLOQUEADO") volver(q, { error: `Demasiados intentos. La cuenta quedó bloqueada ${PIN_BLOQUEO_MINUTOS} minutos.` });
  if (estado === "PENDIENTE") volver(q, { error: "Tu solicitud aún no ha sido aprobada. Te avisaremos cuando esté activa." });
  if (estado === "INACTIVO") volver(q, { error: "Esta cuenta está desactivada. Escríbenos a hello@tarimalibre.com." });
  volver(q, { error: "Correo o contraseña incorrectos." });
}

export async function salir() {
  await auth.cerrarSesion();
  redirect("/");
}

export async function solicitar(fd: FormData) {
  const rol = txt(fd, "rol") === "espacio" ? "espacio" : "promotor";
  const nombre = txt(fd, "nombre", 120), email = txt(fd, "email", 200), celular = txt(fd, "celular", 30);
  const establecimiento = txt(fd, "establecimiento", 120), cedula = txt(fd, "cedula", 20).replace(/[^\dA-Za-z]/g, "");
  const sinLocal = fd.get("sin_local") === "on";
  const pin = txt(fd, "pin", 100), pin2 = txt(fd, "pin2", 100);
  const q = `/solicitar?rol=${rol}&nombre=${encodeURIComponent(nombre)}&email=${encodeURIComponent(email)}&celular=${encodeURIComponent(celular)}` +
    (rol === "espacio" ? `&establecimiento=${encodeURIComponent(establecimiento)}&cedula=${encodeURIComponent(cedula)}${sinLocal ? "&sin_local=on" : ""}` : "");
  if (nombre.length < 2) volver(q, { error: "Escribe tu nombre completo." });
  if (rol === "espacio" && establecimiento.length < 2) volver(q, { error: "Escribe el nombre del establecimiento o productora." });
  if (rol === "espacio" && cedula.length < 5) volver(q, { error: "Escribe la cédula del representante legal." });
  if (!auth.emailValido(email)) volver(q, { error: "Revisa el correo." });
  const e = auth.validarClaveNueva(pin, pin2);
  if (e) volver(q, { error: e });
  if (fd.get("acepta") !== "on") volver(q, { error: "Debes aceptar la política de datos." });
  if (await auth.buscarPorEmail(email)) volver(q, { error: "Ya existe una cuenta con ese correo." });
  const u = await auth.crearUsuario({ rol, nombre, email, pin, celular, estado: "PENDIENTE", acepta_politica: "SI", version_politica: POLITICA_VERSION });
  if (rol === "espacio") {
    await db.agregar("espacios", {
      usuario_id: u.usuario_id, nombre: establecimiento, representante: nombre, cedula_representante: cedula,
      tipo: sinLocal ? PRODUCTORA : "", ciudad: "Bogotá", verificado: "NO", fotos: "",
    });
  }
  volver(`/solicitar?rol=${rol}`, { ok: "¡Listo! Recibimos tu solicitud. Cuando la aprobemos podrás ingresar con tu correo y contraseña." });
}

export async function configurar(fd: FormData) {
  if ((await db.leer("usuarios", true)).length) redirect("/ingresar");
  const nombre = txt(fd, "nombre", 120), email = txt(fd, "email", 200);
  const pin = txt(fd, "pin", 100), pin2 = txt(fd, "pin2", 100);
  if (nombre.length < 2 || !auth.emailValido(email)) volver("/configurar", { error: "Revisa el nombre y el correo." });
  const e = auth.validarClaveNueva(pin, pin2);
  if (e) volver("/configurar", { error: e });
  await db.prepararTablas();
  const u = await auth.crearUsuario({ rol: "admin", nombre, email, pin, acepta_politica: "SI", version_politica: POLITICA_VERSION });
  if (fd.get("demo") === "on") await cargarDemo();
  await auth.iniciarSesion(u.usuario_id);
  volver("/admin", { ok: fd.get("demo") === "on" ? "Administrador creado y datos de prueba cargados." : "Administrador creado." });
}
