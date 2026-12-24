import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app/app-shell";
import { OrganizationChooser } from "@/components/app/organization-chooser";
import { loadWorkspaceSession } from "@/lib/workspace/session";

export default async function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  if (!session.selectedMembership) return <OrganizationChooser session={session} />;

  return (
    <AppShell session={session} membership={session.selectedMembership}>
      {children}
    </AppShell>
  );
}
