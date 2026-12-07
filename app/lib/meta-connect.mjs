// Página «Connect Facebook Page» (/conectar/meta): textos y resultado del inicio de sesión con Meta.
// En inglés por defecto (Meta revisa la app con la interfaz en inglés); ?lang=es la muestra en español.

const FALLBACK = "/conectar/meta";

/** Solo rutas de este mismo sitio: «/algo», nunca «//otro-sitio» ni «/\otro-sitio» (redirección abierta). */
export function safeReturnTo(value) {
  const v = String(value || "");
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || /[\u0000-\u001f]/.test(v)) return FALLBACK;
  return v.slice(0, 300);
}

export function pickLang(value) {
  return value === "es" ? "es" : "en";
}

export const COPY = {
  en: {
    eyebrow: "AxiomAI Brain · Step 1 of 2",
    title: "Connect your Facebook Page",
    lead: "Connect the business's Facebook Page so customer messages from Messenger arrive in the AxiomAI CRM inbox, where the business (and its AI assistant, Axira) can read and answer them.",
    steps: [
      ["Log in with Facebook", "You will see Meta's login window. Choose the business's Facebook Page and approve the permissions."],
      ["We list your Pages (pages_show_list)", "So you can pick the Page to connect. We only keep the Page you choose."],
      ["We subscribe the Page to messages (pages_manage_metadata)", "So Meta notifies the CRM when a customer sends the Page a message."],
      ["Read and reply to customers (pages_messaging)", "Messages appear in the CRM inbox and replies go back to the customer in Messenger, within Meta's 24-hour window. No promotional or unsolicited messages."],
    ],
    button: "Continue with Facebook",
    opening: "Opening Facebook…",
    note: "We only request the permissions needed to receive and answer your Page's messages. Access tokens are stored encrypted on our server and are never shown or shared.",
    inbox: "Step 2: Open the Customer Inbox",
    again: "Connect again",
    privacy: "Privacy Policy",
    deletion: "Data deletion",
    language: "Español",
    connectedTitle: (page) => `Connected: ${page}`,
    connectedBody: "Your Page is connected and subscribed to messages. Send a message to the Page from Messenger and it will appear in the Customer Inbox within seconds.",
    cancelledTitle: "Connection cancelled",
    cancelledBody: "You closed the Facebook window before approving. Nothing was changed. Press “Continue with Facebook” to try again.",
    errorTitle: "We couldn't connect the Page",
    reasons: {
      wrong_page: "The Page you selected is not the Page configured for this business. Log in again and select the business's Page.",
      no_messaging_role: "Your Facebook account needs permission to manage messages for this Page (Admin or Messages access). Ask the Page admin, then try again.",
      state: "The login session expired. Please try again.",
      server_config: "The server is not fully configured yet. Contact AxiomAI support.",
      not_configured: "The server is not fully configured yet. Contact AxiomAI support.",
      network: "We couldn't reach Meta. Check your connection and try again.",
      default: "Meta did not approve the connection. Make sure you approved every permission, then try again.",
    },
  },
  es: {
    eyebrow: "AxiomAI Brain · Paso 1 de 2",
    title: "Conecta tu página de Facebook",
    lead: "Conecta la página de Facebook del negocio para que los mensajes de Messenger lleguen al buzón del CRM de AxiomAI, donde el negocio (y su asistente Axira) los lee y los contesta.",
    steps: [
      ["Inicia sesión con Facebook", "Verás la ventana de Meta. Elige la página del negocio y aprueba los permisos."],
      ["Mostramos tus páginas (pages_show_list)", "Para que elijas cuál conectar. Solo guardamos la que elijas."],
      ["Suscribimos la página a los mensajes (pages_manage_metadata)", "Para que Meta avise al CRM cuando un cliente le escribe a la página."],
      ["Leer y contestar a los clientes (pages_messaging)", "Los mensajes salen en el buzón del CRM y las respuestas llegan al cliente en Messenger, dentro de la ventana de 24 horas de Meta. Nada de promociones ni mensajes no pedidos."],
    ],
    button: "Continuar con Facebook",
    opening: "Abriendo Facebook…",
    note: "Solo pedimos los permisos necesarios para recibir y contestar los mensajes de tu página. Los tokens se guardan cifrados en el servidor y nunca se muestran ni se comparten.",
    inbox: "Paso 2: Abrir el buzón de clientes",
    again: "Conectar otra vez",
    privacy: "Política de privacidad",
    deletion: "Borrar datos",
    language: "English",
    connectedTitle: (page) => `Conectada: ${page}`,
    connectedBody: "Tu página quedó conectada y suscrita a los mensajes. Escríbele a la página por Messenger y el mensaje aparecerá en el buzón de clientes en segundos.",
    cancelledTitle: "Conexión cancelada",
    cancelledBody: "Cerraste la ventana de Facebook antes de aprobar. No se cambió nada. Pulsa «Continuar con Facebook» para intentarlo otra vez.",
    errorTitle: "No pudimos conectar la página",
    reasons: {
      wrong_page: "La página que elegiste no es la página configurada para este negocio. Vuelve a entrar y elige la página del negocio.",
      no_messaging_role: "Tu cuenta de Facebook necesita permiso para manejar los mensajes de la página (administrador o acceso a mensajes). Pídelo al administrador e intenta otra vez.",
      state: "La sesión de inicio expiró. Intenta otra vez.",
      server_config: "El servidor todavía no está configurado. Comunícate con AxiomAI.",
      not_configured: "El servidor todavía no está configurado. Comunícate con AxiomAI.",
      network: "No pudimos comunicarnos con Meta. Revisa la conexión e intenta otra vez.",
      default: "Meta no aprobó la conexión. Asegúrate de aprobar todos los permisos e intenta otra vez.",
    },
  },
};

/**
 * Lo que la página debe mostrar según cómo volvió de Meta (?meta=connected|cancelled|error&reason=&page=).
 * @returns {{ kind: "none" | "connected" | "cancelled" | "error", title: string, body: string }}
 */
export function connectResult(params, lang = "en") {
  const t = COPY[pickLang(lang)];
  const meta = params?.meta;
  if (meta === "connected") {
    const page = String(params?.page || "").replace(/[\u0000-\u001f<>]/g, "").slice(0, 80) || "Facebook Page";
    return { kind: "connected", title: t.connectedTitle(page), body: t.connectedBody };
  }
  if (meta === "cancelled") return { kind: "cancelled", title: t.cancelledTitle, body: t.cancelledBody };
  if (meta === "error") {
    const reason = String(params?.reason || "");
    return { kind: "error", title: t.errorTitle, body: t.reasons[reason] || t.reasons.default };
  }
  return { kind: "none", title: "", body: "" };
}
