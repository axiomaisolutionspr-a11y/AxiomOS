// "Powered by AxiomAI" — sello al pie de los productos de AxiomAI.
export default function PoweredBy({ className = "" }: { className?: string }) {
  return (
    <footer className={`axiom-powered ${className}`.trim()}>
      <a href="https://axiomaisolutions.org" target="_blank" rel="noopener noreferrer" aria-label="Powered by AxiomAI Solutions">
        <span>Powered By</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/app-icons/powered-by-logo.webp" alt="AxiomAI Solutions" width={80} height={71} loading="lazy" />
      </a>
      <style>{`.axiom-powered{display:flex;justify-content:center;padding:26px 16px calc(30px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#071a3a 0%,#040a1a 100%);border-top:1px solid rgba(80,160,255,.25);color:#e6f1ff}.axiom-powered a{display:flex;flex-direction:column;align-items:center;gap:6px;text-decoration:none;color:inherit;opacity:.85;transition:opacity .2s}.axiom-powered a:hover{opacity:1}.axiom-powered span{font-size:12px;font-weight:700;letter-spacing:.5px}.axiom-powered img{width:80px;height:auto;filter:drop-shadow(0 4px 14px rgba(37,140,255,.35))}`}</style>
    </footer>
  );
}
