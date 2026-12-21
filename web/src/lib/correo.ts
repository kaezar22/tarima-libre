// Correos de la plataforma (SMTP). Si no está configurado, no envía.
import "server-only";
import nodemailer from "nodemailer";

export const correoConfigurado = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const escapar = (s: string) => (s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const base = () => (process.env.NEXT_PUBLIC_BASE_URL || "https://tarimalibre.com").replace(/\/+$/, "");

export async function enviar(para: string, asunto: string, html: string, adjuntos: { filename: string; content: Buffer; cid?: string }[] = []) {
  if (!correoConfigurado()) {
    // Sin SMTP (desarrollo): deja el enlace en la consola para poder probar
    if (process.env.NODE_ENV !== "production") console.log(`[correo sin enviar] ${para} · ${asunto}\n${html.match(/href="([^"]+)"/)?.[1] ?? ""}`);
    return "NO_CONFIGURADO";
  }
  const port = Number(process.env.SMTP_PORT || 465);
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  try {
    await t.sendMail({
      from: process.env.MAIL_FROM || `Tarima Libre <${process.env.SMTP_USER}>`,
      to: para, subject: asunto, attachments: adjuntos,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;color:#141414">${html}
        <p style="color:#666;font-size:12px;margin-top:24px">Tarima Libre · tarimalibre.com</p></div>`,
    });
    return "SI";
  } catch {
    return "ERROR";
  }
}

export async function enviarQr(d: { para: string; nombre: string; evento: string; fecha: string; lugar: string; beneficio: string; png: Buffer; codigo: string }) {
  return enviar(d.para, `Tu QR para ${d.evento}`, `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}, ya estás en la lista</h2>
    <p><b>${escapar(d.evento)}</b><br>${escapar(d.fecha)} · ${escapar(d.lugar)}</p>
    ${d.beneficio ? `<p>Tu beneficio: <b>${escapar(d.beneficio)}</b></p>` : ""}
    <p>Muestra este código en la puerta:</p>
    <img src="cid:qr" width="240" height="240" alt="Tu código QR">
    <p style="color:#666;font-size:13px">Código: ${d.codigo}. Es personal: sirve para una sola entrada.</p>`,
    [{ filename: "qr.png", content: d.png, cid: "qr" }]);
}

export async function enviarInstruccionesPago(d: { para: string; nombre: string; evento: string; monto: string; llave: string; titular: string; enlace: string; identificacion: string; correoPagos: string }) {
  return enviar(d.para, `Completa tu compra: ${d.evento}`, `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}, aparta tu entrada</h2>
    <p>Para <b>${escapar(d.evento)}</b> paga exactamente <b style="font-size:20px">${escapar(d.monto)}</b>
    a la llave <b>${escapar(d.llave)}</b>${d.titular ? ` (${escapar(d.titular)})` : ""}.</p>
    <p>Los últimos pesos identifican tu pago: no redondees el valor.</p>
    <p>Luego envía la foto o captura del comprobante a <b>${escapar(d.correoPagos)}</b>
    con tu número de identificación <b>${escapar(d.identificacion)}</b> en el asunto,
    o súbela aquí:<br><a href="${d.enlace}">${d.enlace}</a></p>
    <p>Cuando confirmemos el pago te enviaremos tu código QR de entrada.</p>`);
}

export async function enviarRechazo(d: { para: string; nombre: string; evento: string; motivo: string; enlace: string }) {
  return enviar(d.para, `Revisamos tu pago para ${d.evento}`, `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}</h2>
    <p>No pudimos confirmar tu pago para <b>${escapar(d.evento)}</b>.</p>
    ${d.motivo ? `<p>Motivo: ${escapar(d.motivo)}</p>` : ""}
    <p>Puedes subir otro comprobante aquí: <a href="${d.enlace}">${d.enlace}</a><br>
    o escribirnos a pagos@tarimalibre.com.</p>`);
}

export const enlaceRegistro = (codigo: string, registroId: string) => `${base()}/qr/${codigo}/listo?r=${registroId}`;

export async function enviarListaFinal(d: { para: string; evento: string; fecha: string; grupos: { titulo: string; nombres: string[] }[]; total: number; pendientes: number }) {
  const bloques = d.grupos.map((g) => `<h3 style="margin:16px 0 4px">${escapar(g.titulo)} (${g.nombres.length})</h3>
    <ol style="margin:0;padding-left:20px">${g.nombres.map((n) => `<li>${escapar(n)}</li>`).join("")}</ol>`).join("");
  return enviar(d.para, `Lista final de compradores: ${d.evento}`, `
    <h2 style="margin:0 0 8px">Lista final · ${escapar(d.evento)}</h2>
    <p>${escapar(d.fecha)}<br><b>${d.total}</b> entradas confirmadas${d.pendientes ? ` · ${d.pendientes} pagos aún por confirmar` : ""}.</p>
    ${bloques || "<p>No hay entradas confirmadas.</p>"}
    <p style="color:#666;font-size:13px">Cada comprador tiene un QR personal: escanéalo en la puerta desde tarimalibre.com/puerta.</p>`);
}

export async function enviarExtracto(d: { para: string; nombre: string; periodo: string; filas: { evento: string; detalle: string; valor: string }[]; total: string; llave: string }) {
  return enviar(d.para, `Extracto Tarima Libre · ${d.periodo}`, `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}, este es tu extracto</h2>
    <p>Periodo: <b>${escapar(d.periodo)}</b></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${d.filas.map((f) => `<tr><td style="padding:6px 0;border-bottom:1px solid #ddd"><b>${escapar(f.evento)}</b><br><span style="color:#666">${escapar(f.detalle)}</span></td><td style="padding:6px 0;border-bottom:1px solid #ddd;text-align:right;white-space:nowrap">${escapar(f.valor)}</td></tr>`).join("")}
      <tr><td style="padding:8px 0"><b>Total a transferir</b></td><td style="padding:8px 0;text-align:right"><b>${escapar(d.total)}</b></td></tr>
    </table>
    <p>Lo transferimos a la llave <b>${escapar(d.llave || "pendiente: regístrala en tu perfil")}</b>.</p>`);
}

const boton = (url: string, texto: string) =>
  `<p style="margin:24px 0"><a href="${url}" style="background:#EC6A24;color:#141414;padding:14px 22px;border-radius:12px;font-weight:bold;text-decoration:none;display:inline-block">${texto}</a></p>
   <p style="color:#666;font-size:12px">Si el botón no funciona, copia este enlace en el navegador:<br>${url}</p>`;

export async function enviarVerificacion(d: { para: string; nombre: string; token: string }) {
  const url = `${base()}/cuenta/confirmar?t=${encodeURIComponent(d.token)}`;
  return enviar(d.para, "Confirma tu correo en Tarima Libre", `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}, bienvenido a Tarima Libre</h2>
    <p>Confirma que este correo es tuyo para activar tu cuenta.</p>
    ${boton(url, "Confirmar mi correo")}
    <p style="color:#666;font-size:13px">El enlace vence en 48 horas. Si no creaste esta cuenta, ignora este mensaje.</p>`);
}

export async function enviarRecuperacion(d: { para: string; nombre: string; token: string }) {
  const url = `${base()}/cuenta/nueva-clave?t=${encodeURIComponent(d.token)}`;
  return enviar(d.para, "Restablece tu contraseña de Tarima Libre", `
    <h2 style="margin:0 0 8px">Hola ${escapar(d.nombre)}</h2>
    <p>Recibimos una solicitud para cambiar la contraseña de tu cuenta.</p>
    ${boton(url, "Crear una nueva contraseña")}
    <p style="color:#666;font-size:13px">El enlace vence en 1 hora y sirve una sola vez. Si no lo pediste, ignora este mensaje: tu contraseña sigue igual.</p>`);
}

export async function avisarAdmins(d: { para: string[]; asunto: string; html: string }) {
  for (const p of d.para) await enviar(p, d.asunto, d.html);
}
