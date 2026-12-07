import { createRoot } from "react-dom/client";
import AxiraVoice from "../../../app/components/AxiraVoice";
const W = window as any;
W.__asked = [];
const interpret = async (text: string) => {
  W.__asked.push(text);
  await new Promise((r) => setTimeout(r, W.__delay ?? 3500));
  if (/agenda/.test(text)) return { results: [{ kind: "plan", title: "Plan", steps: [{ label: "Agendar a Luis mañana a las 10", contactsClient: false }], warnings: [] }], picked: [[true]], extra: [[]] } as any;
  return { results: [{ kind: "answer", title: `Respuesta para: ${text}.`, lines: [] }], picked: [[]], extra: [[]] } as any;
};
const execute = async () => { await new Promise((r) => setTimeout(r, 2500)); return [{ ok: true, message: "hecho" }]; };
createRoot(document.getElementById("root")!).render(<AxiraVoice interpret={interpret} execute={execute as any} examples={["a", "b"]} />);
