"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IcoCamara, IcoSubir } from "./Iconos";

async function comprimir(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) return f;
  const esc = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((ok) => c.toBlob((b) => ok(b ?? f), "image/jpeg", 0.9));
}

export function SubirComprobante({ registroId }: { registroId: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const archivo = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);

  async function subir(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setError(""); setEstado("Subiendo y leyendo tu comprobante…");
    const fd = new FormData();
    fd.append("r", registroId);
    fd.append("comprobante", await comprimir(f), "comprobante.jpg");
    const r = await fetch("/api/comprobante", { method: "POST", body: fd });
    setEstado("");
    if (archivo.current) archivo.current.value = "";
    if (camara.current) camara.current.value = "";
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? "No se pudo subir. Intenta de nuevo."); return; }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-primario" disabled={!!estado} onClick={() => archivo.current?.click()}><IcoSubir />Subir captura</button>
        <button type="button" className="btn btn-borde" disabled={!!estado} onClick={() => camara.current?.click()}><IcoCamara />Tomar foto</button>
      </div>
      <input ref={archivo} type="file" accept="image/*" hidden onChange={(e) => subir(e.target.files)} />
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => subir(e.target.files)} />
      {estado && <p role="status" className="m-0 text-sm font-semibold">{estado}</p>}
      {error && <p role="alert" className="m-0 text-sm text-[#9A2B0C]">{error}</p>}
    </div>
  );
}
