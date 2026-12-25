import Link from "next/link";

import { AuthFrame } from "@/components/auth/auth-frame";
import { GuestJoinForm } from "@/components/meetings/guest-join-form";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function GuestMeetingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const organizationId =
    typeof params.organization_id === "string" ? params.organization_id : "";
  const capabilityId =
    typeof params.capability_id === "string" ? params.capability_id : "";
  const valid = UUID_PATTERN.test(organizationId) && UUID_PATTERN.test(capabilityId);

  return (
    <AuthFrame
      wide
      title="Guest meeting access"
      description="Open the complete guest link you received to join a Kestrel meeting."
      footer={
        <span>
          Have an account? <Link href="/login">Sign in instead</Link>
        </span>
      }
    >
      {valid ? (
        <GuestJoinForm capabilityId={capabilityId} organizationId={organizationId} />
      ) : (
        <section className="panel error-panel" role="alert">
          <div>
            <h2>Guest link is incomplete</h2>
            <p>
              This link is missing a valid organization or guest capability identifier. Ask the
              meeting host for a new guest link.
            </p>
            <Link className="text-link-arrow" href="/login">
              Sign in instead
            </Link>
          </div>
        </section>
      )}
    </AuthFrame>
  );
}
