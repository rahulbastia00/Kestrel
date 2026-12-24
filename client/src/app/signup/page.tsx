import { SignupForm, type SignupInvitation } from "@/components/auth/signup-form";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const invitationId = singleValue(params.invitation_id);
  const organizationId = singleValue(params.organization_id);
  const inviteToken = singleValue(params.token);
  const invitation: SignupInvitation | undefined =
    invitationId && organizationId && inviteToken
      ? { invitationId, organizationId, inviteToken }
      : undefined;
  return <SignupForm invitation={invitation} />;
}

function singleValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}
