"use client";

// Lista de contactos que devuelve Axira: enumerada, agrupada por prioridad y con el motivo
// y la próxima acción de cada uno (como las listas priorizadas de los CRM grandes).
// Tocar un nombre abre el contacto cuando la pantalla lo permite.
// Solo usa <div>/<span>/<button> con clases propias para que los estilos generales del CRM no la deformen.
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
  return <div className="acl" data-fx-off="">
    {(["alta", "media", "baja"] as const).map((p) => {
      const items = contacts.filter((c) => c.prioridad === p);
      if (!items.length) return null;
      return <div key={p} className={`acl-group acl-${p}`} role="group" aria-label={t[p]}>
        <div className="acl-title"><span className="acl-dot" aria-hidden="true" />{t[p]}<span className="acl-count">{items.length}</span></div>
        <div className="acl-items" role="list">
          {items.map((c) => <div key={c.prospectId} className="acl-item" role="listitem">
            <span className="acl-n" aria-hidden="true">{c.n}</span>
            <div className="acl-body">
              <div className="acl-head">
                {onOpen ? <button type="button" className="acl-name" onClick={() => onOpen(c.prospectId)}>{c.name}</button>
                  : <strong className="acl-name">{c.name}</strong>}
                {c.stage && <span className="acl-stage">{c.stage}</span>}
              </div>
              {c.evidencia && <span className="acl-why">{c.evidencia}{c.byOwner && <em> · {t.you}</em>}</span>}
              {c.siguiente && <span className="acl-next"><b>{t.next}:</b> {c.siguiente}</span>}
            </div>
            {onOpen && <button type="button" className="acl-open" onClick={() => onOpen(c.prospectId)} aria-label={`${t.open} ${c.name}`}>›</button>}
          </div>)}
        </div>
      </div>;
    })}
  </div>;
}
