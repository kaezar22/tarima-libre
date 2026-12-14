"use client";
// Elige la imagen promocional del evento, la reduce en el navegador y la manda
// dentro del formulario como data URL (campo oculto "imagen").
import { useState } from "react";
import { IcoSubir } from "./Iconos";

async function reducir(f: File): Promise<string> {
  const bmp = await createImageBitmap(f);
  const esc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

export function ImagenEvento({ requerida = true }: { requerida?: boolean }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold">Imagen promocional</span>
      {url && <img src={url} alt="Vista previa de la imagen del evento" className="max-h-72 w-full rounded-2xl object-cover" />}
      <label className="btn btn-borde cursor-pointer">
        <IcoSubir />{url ? "Cambiar imagen" : "Elegir imagen"}
        <input type="file" accept="image/*" className="sr-only" onChange={async (ev) => {
          const f = ev.target.files?.[0];
          if (!f) return;
          setError("");
          try { setUrl(await reducir(f)); } catch { setError("No pudimos leer esa imagen. Prueba con un JPG o PNG."); }
        }} />
      </label>
      {/* El valor viaja en este campo; el "required" lo valida el navegador antes de enviar */}
      <input type="text" name="imagen" value={url} required={requerida} readOnly tabIndex={-1} aria-hidden="true"
        className="pointer-events-none h-0 w-full opacity-0" />
      {error && <span className="text-sm text-[#B3261E]">{error}</span>}
      <span className="text-sm text-gris">Formato vertical o cuadrado; la usamos en la página de venta y al compartir.</span>
    </div>
  );
}
