// Correos de la plataforma (SMTP). Si no está configurado, no envía.
import "server-only";
import nodemailer from "nodemailer";

export const correoConfigurado = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const escapar = (s: string) => (s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const base = () => (process.env.NEXT_PUBLIC_BASE_URL || "https://tarimalibre.com").replace(/\/+$/, "");

async function enviar(para: string, asunto: string, html: string, adjuntos: { filename: string; content: Buffer; cid?: string }[] = []) {
  if (!correoConfigurado()) return "NO_CONFIGURADO";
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
