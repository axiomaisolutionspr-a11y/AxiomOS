import Link from "next/link";

export const metadata = {
  title: "Data Deletion Instructions | AxiomAI Solutions",
  description: "How to request deletion of your data from AxiomAI Brain and AxiomOS.",
};

const box = { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(118,190,255,0.25)", borderRadius: 16, padding: "18px 22px", margin: "18px 0" } as const;

// Instrucciones para borrar datos (Meta exige esta URL para apps con inicio de sesión de Facebook).
export default function DataDeletionPage() {
  return (
    <main style={{ minHeight: "100vh", background: "radial-gradient(circle at top, #0a1830 0%, #05070b 45%, #020305 100%)", color: "#fff", padding: "48px 24px 80px", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 860, margin: "0 auto", lineHeight: 1.7 }}>
        <Link href="/" style={{ color: "#70d7ff", textDecoration: "none" }}>← AxiomAI Solutions</Link>
        <h1 style={{ fontSize: "clamp(30px,5vw,44px)", margin: "18px 0 6px" }}>Data Deletion Instructions</h1>
        <p style={{ color: "#bdcde0" }}>AxiomAI Brain (Meta app ID 1110045808187610) and the AxiomOS CRM, operated by AxiomAI Solutions, Puerto Rico.</p>

        <h2>What data we keep</h2>
        <p>When you message a business that uses AxiomAI Brain through Messenger or Instagram, we store the messages of that conversation, your public profile name and the Page- or Instagram-scoped ID Meta gives us, so the business can read and answer you. When a business connects its Facebook Page, we store an encrypted Page access token. We do not sell this data or use it for advertising.</p>

        <h2>How to request deletion</h2>
        <div style={box}>
          <ol style={{ margin: 0, paddingLeft: 22 }}>
            <li>Send an email to <a href="mailto:axiomaisolutionspr@gmail.com?subject=Data%20deletion%20request" style={{ color: "#9cc8ff" }}>axiomaisolutionspr@gmail.com</a> with the subject <strong>“Data deletion request”</strong>.</li>
            <li>Include the name shown on your Facebook or Instagram profile and the Page or account you wrote to, so we can find the conversation.</li>
            <li>We confirm the request and delete your messages, profile name and IDs from our systems within <strong>30 days</strong>, and reply when it is done.</li>
          </ol>
        </div>

        <h2>Businesses that connected a Facebook Page</h2>
        <p>Remove AxiomAI Brain from your Facebook account at <strong>Settings &amp; privacy → Settings → Business integrations</strong> (or <strong>Apps and websites</strong>) and select <strong>Remove</strong>. This revokes our access immediately. Then email us as above and we delete the stored Page token and the Page&apos;s conversations within 30 days.</p>

        <p style={{ color: "#8fa4bd", marginTop: 32 }}>See also our <Link href="/privacy" style={{ color: "#9cc8ff" }}>Privacy Policy</Link>.</p>
      </div>
    </main>
  );
}
