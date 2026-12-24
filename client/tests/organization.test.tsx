import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GroupsManager } from "@/components/app/groups-manager";
import { InvitesManager } from "@/components/app/invites-manager";
import { MembersManager } from "@/components/app/members-manager";
import { InviteAcceptForm } from "@/components/auth/invite-accept-form";
import { safeNextPath } from "@/lib/auth/next-path";

const { push, refresh } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/members",
  useRouter: () => ({ push, refresh }),
}));

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-4222-8222-222222222222";
const MEMBER_ID = "33333333-3333-4333-8333-333333333333";
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const INVITE_ID = "55555555-5555-4555-8555-555555555555";

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

function page<T>(results: T[], extras: Partial<{ count: number; next: string; previous: string }> = {}) {
  return {
    count: extras.count ?? results.length,
    next: extras.next ?? null,
    previous: extras.previous ?? null,
    results,
  };
}

function group(overrides: Record<string, unknown> = {}) {
  return {
    id: GROUP_ID,
    name: "Design",
    status: "ACTIVE",
    created_at: "2026-12-24T00:00:00Z",
    ...overrides,
  };
}

function membership(id: string, email: string, role: "SUPER_ADMIN" | "MEMBER") {
  return {
    id,
    email,
    role,
    status: "ACTIVE",
    group_ids: [GROUP_ID],
    created_at: "2026-12-24T00:00:00Z",
  };
}

function invitation(overrides: Record<string, unknown> = {}) {
  return {
    id: INVITE_ID,
    email: "teammate@example.com",
    status: "PENDING",
    group_id: GROUP_ID,
    expires_at: "2026-12-31T00:00:00Z",
    created_at: "2026-12-24T00:00:00Z",
    delivery_status: "SENT",
    ...overrides,
  };
}

describe("Organization management components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => cleanup());

  it("creates a group as a super admin and reloads the group list", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST") {
        return jsonResponse(
          group({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Sales" }),
          201,
        );
      }
      expect(url).toBe("/api/kestrel/organizations/groups");
      return jsonResponse(page([group()], { count: 1 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<GroupsManager canManage organizationName="Example Org" />);

    expect(await screen.findByText("Design")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Group name"), { target: { value: "  Sales  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create group" }));

    expect(await screen.findByText("Group “Sales” created.")).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(postCall?.[0]).toBe("/api/kestrel/organizations/groups");
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ name: "Sales" });
    await waitFor(() => {
      const getCalls = fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") === "GET");
      expect(getCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("renders a read-only group view for members", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(page([group()], { count: 1 }))),
    );

    render(<GroupsManager canManage={false} organizationName="Example Org" />);

    expect(await screen.findByText("Design")).toBeInTheDocument();
    expect(screen.getByText("Groups are read only for your role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create group" })).not.toBeInTheDocument();
  });

  it("shows a load error, retries, and then renders the empty groups state", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ detail: "You do not have access to that organization." }, 403),
      )
      .mockResolvedValueOnce(jsonResponse(page([], { count: 0 })));
    vi.stubGlobal("fetch", fetchMock);

    render(<GroupsManager canManage organizationName="Example Org" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have access to that organization.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No groups yet")).toBeInTheDocument();
  });

  it("changes a member role and refreshes the session when changing your own role", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        expect(url).toBe(`/api/kestrel/organizations/memberships/${MEMBERSHIP_ID}/role`);
        return jsonResponse({ id: MEMBERSHIP_ID, role: "MEMBER" });
      }
      return jsonResponse(
        page([
          membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN"),
          membership(MEMBER_ID, "member@example.com", "MEMBER"),
        ]),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={MEMBERSHIP_ID} canManage />);

    const makeMember = await screen.findByRole("button", {
      name: "Make member for admin@example.com",
    });
    fireEvent.click(makeMember);

    expect(await screen.findByText("admin@example.com is now member.")).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ role: "MEMBER" });
    expect(refresh).toHaveBeenCalled();
  });

  it("reports the backend denial when demoting the last active super admin", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return jsonResponse(
          { role: ["An organization must retain an active super admin."] },
          400,
        );
      }
      return jsonResponse(page([membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN")]));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={MEMBERSHIP_ID} canManage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Make member for admin@example.com" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An organization must retain an active super admin.",
    );
    expect(screen.queryByText(/is now member/)).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps member roles read-only for non-admin members and paginates", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("?page=2")) {
        return jsonResponse(page([membership(MEMBER_ID, "second@example.com", "MEMBER")], {
          count: 26,
          previous: "http://example.test/page=1",
        }));
      }
      expect(url).toBe("/api/kestrel/organizations/memberships");
      return jsonResponse(page([membership(MEMBERSHIP_ID, "first@example.com", "MEMBER")], {
        count: 26,
        next: "http://example.test/page=2",
      }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={MEMBERSHIP_ID} canManage={false} />);

    expect(await screen.findByText("first@example.com")).toBeInTheDocument();
    expect(screen.getByText(/Only active super admins can change roles/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make (member|super admin)/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("second@example.com")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kestrel/organizations/memberships?page=2",
      expect.any(Object),
    );
  });

  it("sends normalized invitation batches with per-address results", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/kestrel/organizations/groups") {
        return jsonResponse(page([group()]));
      }
      if (url === "/api/kestrel/organizations/invites" && method === "GET") {
        return jsonResponse(page([invitation()]));
      }
      if (url === "/api/kestrel/organizations/invites" && method === "POST") {
        return jsonResponse({
          results: [
            {
              email: "new@example.com",
              status: "QUEUED",
              invitation_id: "66666666-6666-4666-8666-666666666666",
              delivery_status: "PENDING",
            },
            {
              email: "member@example.com",
              status: "ALREADY_INVITED",
              invitation_id: INVITE_ID,
              delivery_status: null,
            },
          ],
        });
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);

    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email addresses"), {
      target: { value: "New@Example.com\nmember@example.com, new@example.com" },
    });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Design" })).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText(/Assign to group/), {
      target: { value: GROUP_ID },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));

    expect(
      await screen.findByText("1 invitation queued · 1 address was already invited"),
    ).toBeInTheDocument();
    expect(screen.getByText("Invite queued")).toBeInTheDocument();
    expect(screen.getByText("Already invited")).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        url === "/api/kestrel/organizations/invites" && init?.method === "POST",
    );
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
      emails: ["new@example.com", "member@example.com"],
      group_id: GROUP_ID,
    });
    expect(screen.getByLabelText("Email addresses")).toHaveValue("");
  });

  it("validates invitation emails before sending and surfaces backend field errors", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([]));
      if (url === "/api/kestrel/organizations/invites" && (init?.method ?? "GET") === "GET") {
        return jsonResponse(page([]));
      }
      if (url === "/api/kestrel/organizations/invites" && init?.method === "POST") {
        return jsonResponse(
          { group_id: ["Group does not exist in this organization."] },
          400,
        );
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);
    expect(await screen.findByText("No invitations yet")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email addresses"), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
    expect(
      await screen.findByText("“not-an-email” isn’t a valid email address."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Email addresses"), {
      target: { value: "teammate@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
    expect(
      await screen.findByText("Group does not exist in this organization."),
    ).toBeInTheDocument();
  });

  it("renders invitations read-only for members", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/kestrel/organizations/groups") {
          return jsonResponse(page([group()]));
        }
        return jsonResponse(page([invitation()]));
      }),
    );

    render(<InvitesManager canManage={false} organizationName="Example Org" />);

    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    expect(screen.getByText("Invitations are read only for your role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send invitations" })).not.toBeInTheDocument();
    expect(screen.getByText("Design")).toBeInTheDocument();
    expect(screen.getByText("Sent")).toBeInTheDocument();
  });
});

describe("Invite acceptance", () => {
  const invitationInput = {
    invitationId: INVITE_ID,
    organizationId: ORG_ID,
    inviteToken: "raw-invite-token",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => cleanup());

  it("accepts the invitation, selects the organization, and routes to the workspace", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/kestrel/invites/accept") {
        return jsonResponse({ organization_id: ORG_ID, membership_id: MEMBERSHIP_ID }, 201);
      }
      if (url === "/api/session/organization") {
        return jsonResponse({ organization_id: ORG_ID });
      }
      throw new Error(`Unexpected request ${url} ${init?.method}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InviteAcceptForm invitation={invitationInput} />);
    expect(screen.queryByText("raw-invite-token")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/workspace"));
    expect(refresh).toHaveBeenCalled();
    const acceptCall = fetchMock.mock.calls.find(
      ([url]) => url === "/api/kestrel/invites/accept",
    );
    expect(JSON.parse(String(acceptCall?.[1]?.body))).toEqual({
      invitation_id: INVITE_ID,
      organization_id: ORG_ID,
      invite_token: "raw-invite-token",
    });
    const switchCall = fetchMock.mock.calls.find(
      ([url]) => url === "/api/session/organization",
    );
    expect(JSON.parse(String(switchCall?.[1]?.body))).toEqual({
      organization_id: ORG_ID,
    });
  });

  it("shows the safe backend error for an invalid or expired invitation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ invitation: ["Invalid or expired invitation."] }, 400),
      ),
    );

    render(<InviteAcceptForm invitation={invitationInput} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid or expired invitation.",
    );
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Accept invitation" })).toBeEnabled();
  });

  it("keeps the accepted state and offers the workspace when switching fails", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/kestrel/invites/accept") {
        return jsonResponse({ organization_id: ORG_ID, membership_id: MEMBERSHIP_ID }, 200);
      }
      return jsonResponse({ detail: "You do not have access to that organization." }, 403);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InviteAcceptForm invitation={invitationInput} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "You do not have access to that organization.",
    );
    expect(screen.getByRole("link", { name: "Open workspace" })).toHaveAttribute(
      "href",
      "/workspace",
    );
    expect(screen.getByRole("button", { name: "Invitation accepted" })).toBeDisabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("only allows safe internal login return paths", () => {
    expect(safeNextPath(`/invite?invitation_id=${INVITE_ID}&token=abc`)).toBe(
      `/invite?invitation_id=${INVITE_ID}&token=abc`,
    );
    expect(safeNextPath("//evil.example/path")).toBeUndefined();
    expect(safeNextPath("https://evil.example")).toBeUndefined();
    expect(safeNextPath("/\\evil.example")).toBeUndefined();
    expect(safeNextPath("/invite\nnext")).toBeUndefined();
    expect(safeNextPath("")).toBeUndefined();
  });
});
