import type { Metadata } from "next";
import { COPY, connectResult, pickLang } from "../../lib/meta-connect.mjs";
import ConnectButton from "./ConnectButton";
import "./meta-connect.css";

export const metadata: Metadata = { title: "Connect your Facebook Page · AxiomAI Brain" };

type Params = { [key: string]: string | string[] | undefined };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Conexión de la página de Facebook. En inglés por defecto (así la revisa Meta); ?lang=es para español.
export default async function MetaConnectionPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  const lang = pickLang(one(q.lang));
  const t = COPY[lang];
  const result = connectResult({ meta: one(q.meta), reason: one(q.reason), page: one(q.page) }, lang);
  const other = lang === "en" ? "es" : "en";
  return (
    <main className="meta-connect-page" lang={lang}>
      <section className="meta-connect-card" aria-labelledby="meta-connect-title">
        <div className="meta-connect-top">
          <div className="meta-connect-eyebrow">{t.eyebrow}</div>
          <a className="meta-connect-lang" href={other === "es" ? "/conectar/meta?lang=es" : "/conectar/meta"}>{t.language}</a>
        </div>
        <h1 id="meta-connect-title">{t.title}</h1>
        {result.kind !== "none" && (
          <div className={`meta-connect-result is-${result.kind}`} role={result.kind === "error" ? "alert" : "status"}>
            <strong>{result.kind === "connected" ? "✓ " : ""}{result.title}</strong>
            <p>{result.body}</p>
          </div>
        )}
        <p className="meta-connect-lead">{t.lead}</p>
        <ol className="meta-connect-list">
          {t.steps.map(([title, body], i) => (
            <li key={title}><span>{i + 1}</span><p><strong>{title}</strong><br />{body}</p></li>
          ))}
        </ol>
        {result.kind === "connected" ? (
          <div className="meta-connect-actions">
            <a className="meta-connect-button" href="/prospectos/meta-inbox?channel=messenger">{t.inbox}</a>
            <ConnectButton label={t.again} busy={t.opening} lang={lang} secondary />
          </div>
        ) : (
          <ConnectButton label={t.button} busy={t.opening} lang={lang} />
        )}
        <p className="meta-connect-note">{t.note}</p>
        <p className="meta-connect-links"><a href="/privacy">{t.privacy}</a> · <a href="/data-deletion">{t.deletion}</a></p>
      </section>
    </main>
  );
}
