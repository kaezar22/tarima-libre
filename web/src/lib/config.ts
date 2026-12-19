// Configuración central: tablas (= pestañas de Google Sheets = futuras tablas de Supabase)
// y catálogos. Para agregar columnas, ponlas AL FINAL de cada lista.

export const APP_NAME = "Tarima Libre";
export const LEMA = "Red creativa de escena y cultura";
export const TIMEZONE = "America/Bogota";
export const POLITICA_VERSION = "v2-2026-11";

export const TABLAS = {
  usuarios: [
    "usuario_id", "rol", "nombre", "email", "celular", "pin_hash", "pin_salt",
    "intentos_fallidos", "bloqueado_hasta", "estado", "acepta_politica",
    "version_politica", "demo", "creado", "ultimo_ingreso",
  ],
  espacios: [
    "espacio_id", "usuario_id", "nombre", "tipo", "ciudad", "barrio", "direccion",
    "capacidad", "generos", "descripcion", "instagram", "fotos", "verificado",
    "verificado_por", "verificado_fecha", "notas_verificacion", "demo", "creado", "actualizado",
    "representante",        // nombre completo del representante legal
    "cedula_representante",
    "llave_pago",           // dónde recibe el dinero de las ventas
  ],
  promotores: [
    "promotor_id", "usuario_id", "nombre", "tipo", "ciudad", "generos", "descripcion",
    "instagram", "demo", "creado", "actualizado",
    "edad", "redes", "llave_pago", "video", "tipos_evento",
  ],
  beneficios: [
    "beneficio_id", "espacio_id", "para", "tipo", "valor", "condicion", "activo", "creado",
  ],
  eventos: [
    "evento_id", "espacio_id", "nombre", "fecha", "hora", "genero", "artistas", "mensaje",
    "estado", "respuesta", "asistentes_esperados", "asistentes_reales", "creado_por",
    "demo", "creado", "actualizado",
    "precio",              // valor de la entrada en COP; vacío o 0 = registro gratis
    // Modelo de la guía: el productor o establecimiento publica el evento
    "origen",              // "productor" = publicado para que se inscriban promotores; vacío = propuesta de un promotor
    "descripcion", "tipo_evento", "lugar", "capacidad", "imagen",
    "comision_promotor",   // % del precio por entrada vendida con código de promotor (valor por defecto)
    "beneficio_promotor",  // beneficio para quien compra con código de promotor
    "llave_pago",          // dónde recibe el productor el dinero de este evento
    "lista_enviada",       // fecha en que se envió la lista final de compradores
    "liquidado",           // fecha en que Tarima Libre pagó al productor y a los promotores
  ],
  evento_promotores: [
    "ep_id", "evento_id", "promotor_id", "rol", "asistentes_prometidos", "asistentes_reales", "creado",
    "comision",            // % acordado con este promotor (si está vacío, el del evento)
  ],
  calificaciones: [
    "calificacion_id", "evento_id", "de_tipo", "de_id", "a_tipo", "a_id", "general",
    "cumplimiento", "comunicacion", "calidad", "observaciones", "demo", "creado",
  ],
  perfiles_ig: [
    "perfil_id", "usuario_id", "instagram", "fuente", "generos", "tipo_contenido", "publico",
    "tono", "etiquetas", "resumen", "publicaciones_analizadas", "modelo", "creado",
  ],
  invitaciones: [
    "codigo", "evento_id", "promotor_id", "nombre_artista", "beneficio", "activa", "creado",
  ],
  registros: [
    "registro_id", "codigo", "evento_id", "promotor_id", "nombre", "email", "celular",
    "acepta_politica", "version_politica", "checkin", "checkin_hora", "email_enviado", "creado",
    // Pago (solo eventos con precio)
    "monto",               // precio + código único de 3 pesos (p. ej. 30417)
    "estado_pago",         // GRATIS / PENDIENTE / EN_REVISION / APROBADO / RECHAZADO
    "comprobante",         // id del archivo del comprobante
    "lectura_ia",          // JSON con lo que leyó la IA del comprobante
    "alertas_pago",        // avisos para quien revisa (monto distinto, referencia repetida…)
    "referencia_pago",     // referencia o número de la transacción
    "pago_revisado_por",
    "pago_fecha",
    "motivo_rechazo",
    "identificacion",      // número de documento del comprador
    "origen_comprobante",  // web / correo
  ],
  // Correos que llegan a pagos@tarimalibre.com (reenviados a Gmail) ya procesados.
  correos_pago: [
    "correo_id", "recibido", "remitente", "asunto", "registro_id", "estado",
    "comprobante", "lectura_ia", "detalle", "creado",
  ],
} as const;

export type Tabla = keyof typeof TABLAS;
// Fila de una tabla: todos los valores guardados son texto; los objetos enriquecidos agregan campos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Fila = Record<string, any>;

export type Rol = "espacio" | "promotor" | "admin";

export const PRODUCTORA = "Productora (sin local propio)";
export const TIPOS_ESPACIO = [
  "Bar", "Restaurante", "Club / discoteca", "Café", "Teatro / auditorio",
  "Galería / espacio cultural", "Terraza", "Otro", PRODUCTORA,
];

export const GENEROS = [
  "Rock", "Indie", "Metal", "Punk", "Electrónica", "Techno", "House", "Urbano / reggaetón",
  "Hip hop / rap", "Salsa", "Cumbia / tropical", "Vallenato", "Jazz", "Acústico", "Pop",
  "Stand-up / comedia", "Arte / exposiciones", "Otro",
];

export const TIPOS_EVENTO = [
  "Concierto", "Fiesta / DJ set", "Stand-up / comedia", "Teatro", "Festival", "Exposición / arte",
  "Taller", "Otro",
];

export const CIUDADES = ["Bogotá", "Medellín", "Cali", "Barranquilla", "Bucaramanga", "Otra"];

export type Para = "promotor" | "publico";
export type TipoBeneficio = {
  para: Para;
  etiqueta: string;
  corto: string; // para tarjetas: "{v}% de boletería"
  unidad: "%" | "COP" | "uds" | "hora" | "";
};

export const TIPOS_BENEFICIO: Record<string, TipoBeneficio> = {
  comision_boleteria: { para: "promotor", etiqueta: "% de la boletería", corto: "{v}% de boletería", unidad: "%" },
  comision_consumo: { para: "promotor", etiqueta: "% del consumo", corto: "{v}% del consumo", unidad: "%" },
  pago_por_asistente: { para: "promotor", etiqueta: "Pago por asistente", corto: "{v} por asistente", unidad: "COP" },
  pago_fijo: { para: "promotor", etiqueta: "Pago fijo por evento", corto: "{v} fijo", unidad: "COP" },
  entradas_gratis: { para: "promotor", etiqueta: "Entradas gratis", corto: "{v} entradas", unidad: "uds" },
  bebida_gratis: { para: "publico", etiqueta: "Bebida gratis", corto: "{v} bebida(s) gratis c/u", unidad: "uds" },
  descuento_consumo: { para: "publico", etiqueta: "% descuento en consumo", corto: "{v}% en consumo", unidad: "%" },
  descuento_entrada: { para: "publico", etiqueta: "% descuento en la entrada", corto: "{v}% en la entrada", unidad: "%" },
  cover_gratis_hasta: { para: "publico", etiqueta: "Cover gratis antes de", corto: "Cover gratis antes de {v}", unidad: "hora" },
};

export const ESTADOS_EVENTO: Record<string, string> = {
  PENDIENTE: "Propuesta pendiente",
  ACEPTADA: "Confirmado",
  RECHAZADA: "Rechazado",
  REALIZADA: "Realizado",
  CANCELADA: "Cancelado",
};

export const DIMENSIONES: Record<"espacio" | "promotor", Record<string, string>> = {
  espacio: {
    general: "General",
    cumplimiento: "Cumplió lo ofrecido",
    comunicacion: "Trato y comunicación",
    calidad: "Lugar, sonido y logística",
  },
  promotor: {
    general: "General",
    cumplimiento: "Cumplimiento y puntualidad",
    comunicacion: "Trato y comunicación",
    calidad: "Convocatoria",
  },
};

export const DIAS_PUBLICAR_CALIFICACION = 14;
export const PIN_LARGO = 6;            // PIN de las cuentas antiguas (siguen funcionando)
export const CLAVE_MIN = 8;            // contraseña de las cuentas nuevas
// Reglas de la guía
export const COMISION_PLATAFORMA = 10; // % de cada entrada que retiene Tarima Libre
// MODO PRUEBA (2026-12-19): en 0 para poder probar con eventos cercanos.
// Valores de la guía: 15 y 10. Volver a ponerlos antes de abrir al público.
export const DIAS_MIN_PUBLICAR = 0;   // guía: el evento se publica con al menos 15 días de anticipación
export const DIAS_CIERRE_INSCRIPCION = 0; // guía: los promotores se inscriben hasta 10 días antes
export const HORAS_LISTA_FINAL = 2;    // lista final de compradores al productor 2 h antes
export const PIN_MAX_INTENTOS = 5;
export const PIN_BLOQUEO_MINUTOS = 15;
export const MAX_FOTOS_ESPACIO = 6;
export const QR_PREFIJO = "TLQR:";

export const ESTADOS_PAGO: Record<string, string> = {
  GRATIS: "Gratis",
  PENDIENTE: "Esperando pago",
  EN_REVISION: "Comprobante en revisión",
  APROBADO: "Pago aprobado",
  RECHAZADO: "Pago rechazado",
};
/** Estados con los que la entrada es válida en la puerta. */
export const PAGO_VALIDO = ["GRATIS", "APROBADO", ""];
