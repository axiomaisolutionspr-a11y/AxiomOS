"use client";

// Lista de contactos que devuelve Axira: enumerada, agrupada por prioridad y con el motivo
// y la próxima acción de cada uno (como las listas priorizadas de los CRM grandes).
// Tocar un nombre abre el contacto cuando la pantalla lo permite.
import "./axira-contact-list.css";

export type AxiraListContact = {
  n: number; prospectId: string; name: string; stage: string; label: string;
  prioridad: "alta" | "media" | "baja"; evidencia: string; siguiente: string | null; byOwner: boolean;
};

const GROUPS = {
  es: { alta: "Prioridad alta · escribirles hoy", media: "Prioridad media · esta semana", baja: "Prioridad baja", open: "Abrir", next: "Próximo paso", you: "lo indicaste tú" },
  en: { alta: "High priority · reach out today", media: "Medium priority · this week", baja: "Low priority", open: "Open", next: "Next step", you: "you said so" },
};

export default function AxiraContactList({ contacts, onOpen, lang = "es" }: {
  contacts: AxiraListContact[]; onOpen?: (prospectId: string) => void; lang?: "es" | "en";
}) {
  const t = GROUPS[lang];
  return <div className="axl">
    {(["alta", "media", "baja"] as const).map((p) => {
      const items = contacts.filter((c) => c.prioridad === p);
      if (!items.length) return null;
      return <section key={p} className={`axl-group axl-${p}`} aria-label={t[p]}>
        <h4><span className="axl-dot" aria-hidden="true" />{t[p]} <b>{items.length}</b></h4>
        <ol>
          {items.map((c) => <li key={c.prospectId}>
            <span className="axl-n" aria-hidden="true">{c.n}</span>
            <div className="axl-body">
              <div className="axl-head">
                {onOpen ? <button type="button" className="axl-name" onClick={() => onOpen(c.prospectId)} title={t.open}>{c.name}</button>
                  : <strong className="axl-name">{c.name}</strong>}
                {c.stage && <span className="axl-stage">{c.stage}</span>}
              </div>
              {c.evidencia && <p className="axl-why">{c.evidencia}{c.byOwner && <em> · {t.you}</em>}</p>}
              {c.siguiente && <p className="axl-next"><span>{t.next}:</span> {c.siguiente}</p>}
            </div>
            {onOpen && <button type="button" className="axl-open" onClick={() => onOpen(c.prospectId)} aria-label={`${t.open} ${c.name}`}>›</button>}
          </li>)}
        </ol>
      </section>;
    })}
  </div>;
}
