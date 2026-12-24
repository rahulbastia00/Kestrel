import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingForm } from "@/components/app/onboarding-form";
import { OrganizationChooser } from "@/components/app/organization-chooser";
import { LogoutButton } from "@/components/auth/logout-button";
import type { Membership, WorkspaceSession } from "@/lib/workspace/types";

const { push, replace, refresh } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
}));

function membership(overrides: Partial<Membership> = {}): Membership {
  return {
    id: "membership-1",
    organization: { id: "11111111-1111-4111-8111-111111111111", name: "First Org", status: "ACTIVE" },
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    group_ids: [],
    profile: {
      organization_id: "11111111-1111-4111-8111-111111111111",
      name: "Alex Founder",
      company_name: "First Org",
      avatar_url: "",
      status: "COMPLETE",
      organization_email: "alex@example.com",
      organization_email_verified: true,
      terms_accepted_at: "2026-12-24T00:00:00Z",
      created_at: "2026-12-24T00:00:00Z",
      updated_at: "2026-12-24T00:00:00Z",
    },
    created_at: "2026-12-24T00:00:00Z",
    ...overrides,
  };
}

function session(memberships: Membership[]): WorkspaceSession {
  return {
    user: { id: 1, email: "alex@example.com", email_verified_at: "2026-12-24T00:00:00Z" },
    memberships,
    selectedMembership: null,
    hasSelectedOrganizationCookie: false,
  };
}

describe("Workspace foundation components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => cleanup());

  it("routes an incomplete chosen organization to onboarding", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ organization_id: "2222222222-2222-4222-8222-222222222222" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const incomplete = membership({
      id: "membership-2",
      organization: { id: "2222222222-2222-4222-8222-222222222222", name: "Second Org", status: "PENDING" },
      role: "MEMBER",
      profile: null,
    });

    render(<OrganizationChooser session={session([membership(), incomplete])} />);
    fireEvent.click(screen.getByRole("button", { name: /Second Org/ }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/onboarding"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/session/organization",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.organization_id).toBe("2222222222-2222-4222-8222-222222222222");
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a safe error when switching organization is denied", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ detail: "You do not have access to that organization." }),
    }));

    render(<OrganizationChooser session={session([membership(), membership({ id: "membership-2" })])} />);
    fireEvent.click(screen.getAllByRole("button", { name: /First Org/ })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have access to that organization.");
    expect(push).not.toHaveBeenCalled();
  });

  it("validates onboarding fields before saving and saves a complete profile", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "COMPLETE" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OnboardingForm
        organizationName="New Org"
        initialProfile={{
          organization_id: "org-1",
          name: "",
          company_name: "",
          avatar_url: "",
          status: "INCOMPLETE",
          organization_email: "alex@example.com",
          organization_email_verified: true,
          terms_accepted_at: null,
          created_at: "2026-12-24T00:00:00Z",
          updated_at: "2026-12-24T00:00:00Z",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Complete setup" }));
    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your organization name.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Alex Founder" } });
    fireEvent.change(screen.getByLabelText("Company name"), { target: { value: "New Org" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Complete setup" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/workspace"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kestrel/onboarding/profile",
      expect.objectContaining({ method: "PATCH" }),
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({ name: "Alex Founder", company_name: "New Org", terms_accepted: true });
  });

  it("reports a logout failure without leaving the page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    render(<LogoutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't sign you out.");
    expect(replace).not.toHaveBeenCalled();
  });
});
