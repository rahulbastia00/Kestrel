import Link from "next/link";
import type { ReactNode } from "react";

type AuthFrameProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  wide?: boolean;
};

export function AuthFrame({ title, description, children, footer, wide = false }: AuthFrameProps) {
  return (
    <main className="auth-page">
      <header className="auth-brand">
        <Link className="wordmark" href="/login" aria-label="Kestrel sign in">
          kestrel<span aria-hidden="true">.</span>
        </Link>
        <span className="brand-note">Organization workspace access</span>
      </header>
      <section className={`auth-panel${wide ? " is-wide" : ""}`} aria-labelledby="auth-title">
        <div className="auth-heading">
          <h1 id="auth-title">{title}</h1>
          <p>{description}</p>
        </div>
        {children}
        <div className="auth-footer">{footer}</div>
      </section>
      <footer className="page-footer">
        <span>© {new Date().getFullYear()} Kestrel</span>
        <span>Secure access for your organization</span>
      </footer>
    </main>
  );
}
