"use client";
import { useState } from "react";

export function Copiar({ texto, etiqueta = "Copiar link", className = "btn btn-borde" }: { texto: string; etiqueta?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => { await navigator.clipboard.writeText(texto); setOk(true); setTimeout(() => setOk(false), 2000); }}>
      {ok ? "¡Copiado!" : etiqueta}
    </button>
  );
}
