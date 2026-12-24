import Link from "next/link";

import { AuthFrame } from "@/components/auth/auth-frame";
import { InviteAcceptForm } from "@/components/auth/invite-accept-form";
import { loadWorkspaceSession } from "@/lib/workspace/session";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SearchParams = Record<string, string | string[] | undefined>;

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const invitationId = singleValue(params.invitation_id);
  const organizationId = singleValue(params.organization_id);
  const inviteToken = singleValue(params.token);

  const valid =
    UUID_PATTERN.test(invitationId) &&
    UUID_PATTERN.test(organizationId) &&
    inviteToken.length > 0 &&
    inviteToken.length <= 256;

  if (!valid) {
    return (
      <AuthFrame
        title="Invitation unavailable"
        description="This invitation link is incomplete or invalid."
        footer={
          <>
            Need a new link? Ask an organization administrator to invite you again.{" "}
            <Link href="/login">Go to sign in</Link>
          </>
        }
      >
        <p className="invite-context">
          Invitation links contain the organization reference and token sent to your email. Open
          the most recent invitation link you received.
        </p>
      </AuthFrame>
    );
  }

  const session = await loadWorkspaceSession();

  if (!session) {
    const query = new URLSearchParams({
      invitation_id: invitationId,
      organization_id: organizationId,
      token: inviteToken,
    }).toString();
    const invitationPath = `/invite?${query}`;
    const loginHref = `/login?next=${encodeURIComponent(invitationPath)}`;
    const signupHref = `/signup?${query}`;

    return (
      <AuthFrame
        title="You’re invited"
        description="Sign in with the invited email address or create an account to accept this organization invitation."
        footer={
          <>
            Already accepted? <Link href="/login">Sign in to your workspace</Link>
          </>
        }
      >
        <div className="invite-guest-actions">
          <Link className="primary-button link-button" href={loginHref}>
            Sign in to accept
          </Link>
          <Link className="secondary-button link-button" href={signupHref}>
            Create an account
          </Link>
        </div>
        <p className="invite-guest-note">
          Use the email address that received this invitation. Invitations expire after seven
          days.
        </p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="You’re invited"
      description={`Signed in as ${session.user.email}. Accept this invitation to join the organization.`}
      footer={
        <>
          Not the right account? <Link href="/login">Sign in with another account</Link>
        </>
      }
    >
      <InviteAcceptForm
        invitation={{
          invitationId,
          organizationId,
          inviteToken,
        }}
      />
    </AuthFrame>
  );
}

function singleValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}
