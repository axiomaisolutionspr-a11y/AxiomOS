// Pure helpers for the Meta inbox (Messenger + Instagram) used in /prospectos/meta-inbox.
// No token values are ever returned by these helpers.

export const CHANNELS = ["instagram", "messenger"];
export const MAX_TEXT = 1000;

export function normalizeChannel(value) {
  return CHANNELS.includes(value) ? value : "instagram";
}

export function validateOutgoing({ channel, recipientId, text }) {
  if (!CHANNELS.includes(channel)) return { ok: false, error: "invalid_channel" };
  if (!/^\d{5,40}$/.test(String(recipientId ?? ""))) return { ok: false, error: "invalid_recipient" };
  const body = String(text ?? "").trim();
  if (!body) return { ok: false, error: "empty_message" };
  if (body.length > MAX_TEXT) return { ok: false, error: "message_too_long" };
  return { ok: true, value: { channel, recipientId: String(recipientId), text: body } };
}

const HOUR = 60 * 60 * 1000;
export const STANDARD_WINDOW_MS = 24 * HOUR;
export const HUMAN_AGENT_WINDOW_MS = 7 * 24 * HOUR;

// Meta messaging window for a reply typed by a person in the Customer Inbox.
// "standard": customer wrote < 24 h ago. "human_agent": 24 h – 7 days (HUMAN_AGENT tag).
// "closed": more than 7 days. "unknown": no customer message in the loaded thread (sent untagged; Meta decides).
export function replyWindow(lastCustomerAt, now = Date.now()) {
  const at = Date.parse(String(lastCustomerAt ?? ""));
  if (!Number.isFinite(at)) return "unknown";
  const age = Math.max(0, now - at);
  if (age < STANDARD_WINDOW_MS) return "standard";
  if (age < HUMAN_AGENT_WINDOW_MS) return "human_agent";
  return "closed";
}

// The newest message the customer (not the business) sent in a parsed conversation.
export function lastCustomerMessageAt(messages) {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (!list[i]?.fromBusiness && list[i]?.at) return list[i].at;
  }
  return null;
}

// humanAgent=true only for replies typed by a person in the inbox, 24 h – 7 days after the customer's last message.
// Axira (the AI) never sends through this path.
export function sendRequest({ channel, recipientId, text, pageId, version = {}, humanAgent = false }) {
  const tag = humanAgent ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : null;
  if (channel === "instagram") {
    return {
      url: `https://graph.instagram.com/${version.instagram || "v26.0"}/me/messages`,
      body: { recipient: { id: recipientId }, ...(tag || {}), message: { text } },
    };
  }
  return {
    url: `https://graph.facebook.com/${version.facebook || "v25.0"}/${encodeURIComponent(pageId)}/messages`,
    body: { recipient: { id: recipientId }, ...(tag || { messaging_type: "RESPONSE" }), message: { text } },
  };
}

// Graph returns conversations with participants and nested messages (newest first).
export function parseConversations(payload, ownIds) {
  const own = new Set((ownIds || []).filter(Boolean).map(String));
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  return rows.map((conversation) => {
    const participants = Array.isArray(conversation?.participants?.data) ? conversation.participants.data : [];
    const customer = participants.find((p) => p?.id && !own.has(String(p.id))) || null;
    const messages = (Array.isArray(conversation?.messages?.data) ? conversation.messages.data : [])
      .map((m) => ({
        id: String(m?.id ?? ""),
        text: typeof m?.message === "string" ? m.message : "",
        at: typeof m?.created_time === "string" ? m.created_time : null,
        fromBusiness: own.has(String(m?.from?.id ?? "")),
      }))
      .filter((m) => m.id)
      .reverse();
    return {
      id: String(conversation?.id ?? ""),
      updatedAt: typeof conversation?.updated_time === "string" ? conversation.updated_time : null,
      customerId: customer ? String(customer.id) : null,
      customerName: customer ? String(customer.username || customer.name || "Customer") : "Customer",
      messages,
    };
  }).filter((c) => c.id && c.customerId);
}

export function graphErrorSummary(payload, status) {
  const error = payload?.error ?? {};
  return {
    status,
    code: Number.isInteger(error.code) ? error.code : null,
    subcode: Number.isInteger(error.error_subcode) ? error.error_subcode : null,
  };
}

export function friendlyError(code) {
  switch (code) {
    case "invalid_channel":
    case "invalid_recipient": return "Select a conversation first.";
    case "empty_message": return "Type a message before sending.";
    case "message_too_long": return `Messages can have up to ${MAX_TEXT} characters.`;
    case "window_closed": return "This person last wrote more than 24 hours ago. Meta only allows replies inside the 24-hour window.";
    case "human_agent_closed": return "This person last wrote more than 7 days ago. Meta does not allow a reply until they write again.";
    case "human_agent_rejected": return "Meta did not accept the Human Agent reply. The Human Agent feature may not be approved for this app yet.";
    case "session": return "Your CRM session expired. Sign in again.";
    case "config": return "The Meta connection is not configured on the server.";
    default: return "Meta did not accept the message. Try again in a moment.";
  }
}
