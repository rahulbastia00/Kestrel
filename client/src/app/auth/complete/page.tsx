import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";

export default async function AuthCompletePage() {
  const cookieStore = await cookies();
  const hasSession = cookieStore.has("kestrel_access");
  if (!hasSession) redirect("/login");

  return (
    <main className="auth-page">
      <header className="auth-brand">
        <Link className="wordmark" href="/login">kestrel<span aria-hidden="true">.</span></Link>
        <span className="brand-note">Account access</span>
      </header>
      <section className="auth-panel completion-panel" aria-labelledby="complete-title">
        <div className="success-mark" aria-hidden="true" />
        <div className="auth-heading">
          <h1 id="complete-title">You’re signed in</h1>
          <p>Your account has been verified. Workspace setup is the next step.</p>
        </div>
        <p className="completion-note">Organization selection and workspace access will be available in the next Kestrel setup step.</p>
        <div className="auth-footer"><LogoutButton /></div>
      </section>
      <footer className="page-footer">
        <span>© {new Date().getFullYear()} Kestrel</span>
        <span>Secure access for your organization</span>
      </footer>
    </main>
  );
}
