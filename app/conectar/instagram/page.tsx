import type { Metadata } from "next";
import { IG_COPY, instagramResult, pickLang } from "../../lib/meta-connect.mjs";
import ConnectButton from "../meta/ConnectButton";
import "../meta/meta-connect.css";

export const metadata: Metadata = { title: "Connect your Instagram account · AxiomAI Brain" };

type Params = { [key: string]: string | string[] | undefined };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// «Connect Instagram» (Business Login for Instagram). En inglés por defecto; ?lang=es para español.
export default async function InstagramConnectionPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  const lang = pickLang(one(q.lang));
  const t = IG_COPY[lang];
  const r = instagramResult({ ig: one(q.ig), username: one(q.username), id: one(q.id), reason: one(q.reason), webhook: one(q.webhook) }, lang);
  return (
    <main className="meta-connect-page" lang={lang}>
      <section className="meta-connect-card" aria-labelledby="ig-connect-title">
        <div className="meta-connect-top">
          <div className="meta-connect-eyebrow">{t.eyebrow}</div>
          <a className="meta-connect-lang" href={lang === "en" ? "/conectar/instagram?lang=es" : "/conectar/instagram"}>{t.language}</a>
        </div>
        <h1 id="ig-connect-title">{t.title}</h1>
        {r.kind !== "none" && (
          <div className={`meta-connect-result is-${r.kind}`} role={r.kind === "error" ? "alert" : "status"}>
            <strong>{r.kind === "connected" ? "✓ " : ""}{r.title}</strong>
            {r.id && <p className="meta-connect-id">{r.idLabel}: <code>{r.id}</code></p>}
            <p>{r.body}</p>
          </div>
        )}
        <p className="meta-connect-lead">{t.lead}</p>
        <ol className="meta-connect-list">
          {t.steps.map(([title, body], i) => (
            <li key={title}><span>{i + 1}</span><p><strong>{title}</strong><br />{body}</p></li>
          ))}
        </ol>
        {r.kind === "connected" ? (
          <div className="meta-connect-actions">
            <a className="meta-connect-button" href="/prospectos/meta-inbox?channel=instagram">{t.inbox}</a>
            <ConnectButton label={t.again} busy={t.opening} lang={lang} start="/api/instagram/oauth" back="/conectar/instagram" secondary />
          </div>
        ) : (
          <ConnectButton label={t.button} busy={t.opening} lang={lang} start="/api/instagram/oauth" back="/conectar/instagram" />
        )}
        <p className="meta-connect-note">{t.note}</p>
        <p className="meta-connect-links"><a href="/privacy">{t.privacy}</a> · <a href="/data-deletion">{t.deletion}</a></p>
      </section>
    </main>
  );
}
