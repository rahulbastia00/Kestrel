import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GroupDetail } from "@/components/app/group-detail";
import { GroupsManager } from "@/components/app/groups-manager";
import { InviteMembersForm } from "@/components/app/invite-members-form";
import { InvitesManager } from "@/components/app/invites-manager";
import { MemberDetail } from "@/components/app/member-detail";
import { MembersManager } from "@/components/app/members-manager";
import { TeamTabs } from "@/components/app/team-tabs";
import { InviteAcceptForm } from "@/components/auth/invite-accept-form";
import { safeNextPath } from "@/lib/auth/next-path";
import { parseInviteEmails } from "@/lib/organization/invite-emails";

const { push, refresh, navState } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  navState: { pathname: "/team/members" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navState.pathname,
  useRouter: () => ({ push, refresh }),
}));

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-4222-8222-222222222222";
const MEMBER_ID = "33333333-3333-4333-8333-333333333333";
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const GROUP_ID_2 = "77777777-7777-4777-8777-777777777777";
const INVITE_ID = "55555555-5555-4555-8555-555555555555";
const NEW_GROUP_ID = "99999999-9999-4999-8999-999999999999";
const NEW_INVITE_ID = "66666666-6666-4666-8666-666666666666";

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

function page<T>(
  results: T[],
  extras: Partial<{ count: number; next: string; previous: string }> = {},
) {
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

function membership(
  id: string,
  email: string,
  role: "SUPER_ADMIN" | "MEMBER",
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    email,
    role,
    status: "ACTIVE",
    group_ids: [GROUP_ID],
    created_at: "2026-12-24T00:00:00Z",
    ...overrides,
  };
}

function invitation(overrides: Record<string, unknown> = {}) {
  return {
    id: INVITE_ID,
    email: "teammate@example.com",
    status: "PENDING",
    group_ids: [GROUP_ID],
    group_id: GROUP_ID,
    expires_at: "2026-12-31T00:00:00Z",
    created_at: "2026-12-24T00:00:00Z",
    delivery_status: "SENT",
    delivery_error_code: "",
    ...overrides,
  };
}

function directoryFetch(
  memberships: unknown[],
  groups: unknown[],
  extra?: (url: string, init?: RequestInit) => ReturnType<typeof jsonResponse> | undefined,
) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/kestrel/organizations/memberships") {
      return jsonResponse(page(memberships, { count: memberships.length }));
    }
    if (url === "/api/kestrel/organizations/groups") {
      return jsonResponse(page(groups, { count: groups.length }));
    }
    const handled = extra?.(url, init);
    if (handled) return handled;
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${url}`);
  });
}

describe("Team management directory and members", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    navState.pathname = "/team/members";
  });

  afterEach(() => cleanup());

  it("lists all membership pages, supports search/filtering, and paginates client-side", async () => {
    const memberships = Array.from({ length: 12 }, (_, index) =>
      membership(
        `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        `member-${index + 1}@example.com`,
        index === 0 ? "SUPER_ADMIN" : "MEMBER",
        { group_ids: index % 2 === 0 ? [GROUP_ID] : [] },
      ),
    );
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/kestrel/organizations/memberships") {
        return jsonResponse(
          page(memberships.slice(0, 10), {
            count: 12,
            next: "http://example.test/memberships?page=2",
          }),
        );
      }
      if (url === "/api/kestrel/organizations/memberships?page=2") {
        return jsonResponse(
          page(memberships.slice(10), {
            count: 12,
            previous: "http://example.test/memberships",
          }),
        );
      }
      if (url === "/api/kestrel/organizations/groups") {
        return jsonResponse(page([group()]));
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={memberships[0].id} canManage />);

    expect(await screen.findByText("member-1@example.com")).toBeInTheDocument();
    expect(await screen.findByText("12 total")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kestrel/organizations/memberships?page=2",
      expect.any(Object),
    );

    fireEvent.change(screen.getByLabelText("Search members"), {
      target: { value: "member-12" },
    });
    expect(screen.getByText("member-12@example.com")).toBeInTheDocument();
    expect(screen.queryByText("member-1@example.com")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search members"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "SUPER_ADMIN" } });
    expect(screen.getByText("member-1@example.com")).toBeInTheDocument();
    expect(screen.queryByText("member-2@example.com")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "MEMBER" } });
    fireEvent.change(screen.getByLabelText("Group"), { target: { value: "none" } });
    expect(screen.getByText("member-2@example.com")).toBeInTheDocument();
    expect(screen.queryByText("member-3@example.com")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Group"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Search members"), {
      target: { value: "nobody" },
    });
    expect(screen.getByText("No members match these filters")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search members"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "all" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("member-11@example.com")).toBeInTheDocument();
    expect(screen.queryByText("member-1@example.com")).not.toBeInTheDocument();
  });

  it("changes a member role through the action menu and confirmation, refreshing the session for yourself", async () => {
    const fetchMock = directoryFetch(
      [
        membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN"),
        membership(MEMBER_ID, "member@example.com", "MEMBER"),
      ],
      [group()],
      (url, init) => {
        if (url === `/api/kestrel/organizations/memberships/${MEMBERSHIP_ID}/role`) {
          expect(init?.method).toBe("PATCH");
          return jsonResponse({ id: MEMBERSHIP_ID, role: "MEMBER" });
        }
        return undefined;
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={MEMBERSHIP_ID} canManage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Actions for admin@example.com" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Make member" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make member" }));

    expect(await screen.findByText("admin@example.com is now member.")).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ role: "MEMBER" });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("reports the backend denial when demoting the last active super admin", async () => {
    const fetchMock = directoryFetch(
      [membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN")],
      [group()],
      (url, init) => {
        if (url === `/api/kestrel/organizations/memberships/${MEMBERSHIP_ID}/role`) {
          expect(init?.method).toBe("PATCH");
          return jsonResponse(
            { role: ["An organization must retain an active super admin."] },
            400,
          );
        }
        return undefined;
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<MembersManager currentMembershipId={MEMBERSHIP_ID} canManage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Actions for admin@example.com" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Make member" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make member" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An organization must retain an active super admin.",
    );
    expect(screen.queryByText(/is now member/)).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps member actions read-only for non-super-admins and links to member details", async () => {
    vi.stubGlobal(
      "fetch",
      directoryFetch([membership(MEMBER_ID, "member@example.com", "MEMBER")], [group()]),
    );

    render(<MembersManager currentMembershipId={MEMBER_ID} canManage={false} />);

    expect(await screen.findByText("member@example.com")).toBeInTheDocument();
    expect(
      screen.getByText(/Only active super admins can invite people or change roles/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Invite Members/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for member@example.com" }));
    expect(screen.getByRole("menuitem", { name: "View details" })).toHaveAttribute(
      "href",
      `/team/members/${MEMBER_ID}`,
    );
    expect(screen.queryByRole("menuitem", { name: /Make (member|super admin)/ })).not.toBeInTheDocument();
  });

  it("renders member details, group links, and a confirmed role change", async () => {
    const fetchMock = directoryFetch(
      [
        membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN"),
        membership(MEMBER_ID, "member@example.com", "MEMBER"),
      ],
      [group()],
      (url, init) => {
        if (url === `/api/kestrel/organizations/memberships/${MEMBER_ID}/role`) {
          expect(init?.method).toBe("PATCH");
          return jsonResponse({ id: MEMBER_ID, role: "SUPER_ADMIN" });
        }
        return undefined;
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemberDetail
        canManage
        currentMembershipId={MEMBERSHIP_ID}
        membershipId={MEMBER_ID}
        organizationName="Example Org"
      />,
    );

    expect(await screen.findByRole("heading", { name: "member@example.com" })).toBeInTheDocument();
    expect(screen.getByText(MEMBER_ID)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Design" })).toHaveAttribute(
      "href",
      `/team/groups/${GROUP_ID}`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Make super admin" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make super admin" }));

    expect(await screen.findByText("member@example.com is now super admin.")).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ role: "SUPER_ADMIN" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows a member not found state for memberships outside the directory", async () => {
    vi.stubGlobal("fetch", directoryFetch([], [group()]));

    render(
      <MemberDetail
        canManage
        currentMembershipId={MEMBERSHIP_ID}
        membershipId={MEMBER_ID}
        organizationName="Example Org"
      />,
    );

    expect(await screen.findByText("Member not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to members" })).toHaveAttribute(
      "href",
      "/team/members",
    );
  });

  it("highlights the active Team Management tab including nested invite and detail routes", () => {
    navState.pathname = "/team/invitations";
    const { rerender } = render(<TeamTabs />);
    expect(screen.getByRole("link", { name: "Invitations" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Members" })).not.toHaveAttribute("aria-current");

    navState.pathname = "/team/invite";
    rerender(<TeamTabs />);
    expect(screen.getByRole("link", { name: "Invitations" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    navState.pathname = `/team/members/${MEMBER_ID}`;
    rerender(<TeamTabs />);
    expect(screen.getByRole("link", { name: "Members" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("Team groups", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    navState.pathname = "/team/groups";
  });

  afterEach(() => cleanup());

  it("creates a group as a super admin and reloads the directory", async () => {
    let groupGets = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/kestrel/organizations/memberships") {
        return jsonResponse(page([membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN")]));
      }
      if (url === "/api/kestrel/organizations/groups" && method === "GET") {
        groupGets += 1;
        return jsonResponse(page([group()]));
      }
      if (url === "/api/kestrel/organizations/groups" && method === "POST") {
        return jsonResponse(group({ id: NEW_GROUP_ID, name: "Sales" }), 201);
      }
      throw new Error(`Unexpected request ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<GroupsManager canManage organizationName="Example Org" />);

    expect(await screen.findByRole("link", { name: "Design" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Group name"), { target: { value: "  Sales  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create group" }));

    expect(await screen.findByText("Group “Sales” created.")).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(postCall?.[0]).toBe("/api/kestrel/organizations/groups");
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ name: "Sales" });
    await waitFor(() => expect(groupGets).toBeGreaterThanOrEqual(2));
  });

  it("shows derived member counts, search and status filters, and group detail links", async () => {
    vi.stubGlobal(
      "fetch",
      directoryFetch(
        [
          membership(MEMBER_ID, "member@example.com", "MEMBER"),
          membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN"),
          membership("88888888-8888-4888-8888-888888888888", "sales@example.com", "MEMBER", {
            group_ids: [],
          }),
        ],
        [group(), group({ id: GROUP_ID_2, name: "Sales", status: "ARCHIVED" })],
      ),
    );

    render(<GroupsManager canManage organizationName="Example Org" />);

    const designLink = await screen.findByRole("link", { name: "Design" });
    expect(designLink).toHaveAttribute("href", `/team/groups/${GROUP_ID}`);
    const designRow = designLink.closest("li");
    expect(designRow).not.toBeNull();
    expect(within(designRow as HTMLElement).getByText("2")).toBeInTheDocument();
    expect(
      screen.getByText(/Rename, archive, delete, and member add\/remove controls are unavailable/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Design" }));
    expect(screen.getByRole("menuitem", { name: "View group" })).toHaveAttribute(
      "href",
      `/team/groups/${GROUP_ID}`,
    );

    fireEvent.change(screen.getByLabelText("Search groups"), { target: { value: "sales" } });
    expect(screen.getByRole("link", { name: "Sales" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Design" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "ACTIVE" } });
    expect(screen.getByText("No groups match these filters")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search groups"), { target: { value: "" } });
    expect(screen.getByRole("link", { name: "Design" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sales" })).not.toBeInTheDocument();
  });

  it("renders a read-only group view for members", async () => {
    vi.stubGlobal(
      "fetch",
      directoryFetch([membership(MEMBER_ID, "member@example.com", "MEMBER")], [group()]),
    );

    render(<GroupsManager canManage={false} organizationName="Example Org" />);

    expect(await screen.findByRole("link", { name: "Design" })).toBeInTheDocument();
    expect(screen.getByText("Groups are read only for your role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create group" })).not.toBeInTheDocument();
  });

  it("shows a load error, retries, and then renders the empty groups state", async () => {
    let denied = true;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/kestrel/organizations/memberships") {
        if (denied) {
          return jsonResponse({ detail: "You do not have access to that organization." }, 403);
        }
        return jsonResponse(page([]));
      }
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([]));
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<GroupsManager canManage organizationName="Example Org" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have access to that organization.",
    );
    denied = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No groups yet")).toBeInTheDocument();
  });

  it("renders group details and member assignments derived from the directory", async () => {
    vi.stubGlobal(
      "fetch",
      directoryFetch(
        [
          membership(MEMBER_ID, "member@example.com", "MEMBER"),
          membership(MEMBERSHIP_ID, "admin@example.com", "SUPER_ADMIN"),
        ],
        [group()],
      ),
    );

    render(<GroupDetail groupId={GROUP_ID} organizationName="Example Org" />);

    expect(await screen.findByRole("heading", { name: "Design" })).toBeInTheDocument();
    expect(screen.getByText(/Read-only group record/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "member@example.com" })).toHaveAttribute(
      "href",
      `/team/members/${MEMBER_ID}`,
    );
    expect(screen.queryByRole("button", { name: /Rename|Delete|Remove/ })).not.toBeInTheDocument();
  });

  it("shows a group not found state for unknown groups", async () => {
    vi.stubGlobal("fetch", directoryFetch([], [group()]));

    render(<GroupDetail groupId={GROUP_ID_2} organizationName="Example Org" />);

    expect(await screen.findByText("Group not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to groups" })).toHaveAttribute(
      "href",
      "/team/groups",
    );
  });
});

describe("Invitations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    navState.pathname = "/team/invitations";
  });

  afterEach(() => cleanup());

  it("parses comma/newline separated addresses, trims, lowercases, and deduplicates", () => {
    expect(
      parseInviteEmails(" New@Example.com\nmember@example.com, new@example.com; third@example.com "),
    ).toEqual({
      emails: ["new@example.com", "member@example.com", "third@example.com"],
      error: "",
    });
    expect(parseInviteEmails("   ").error).toBe("Enter at least one email address.");
    expect(parseInviteEmails("not-an-email").error).toBe(
      "“not-an-email” isn’t a valid email address.",
    );
    const tooMany = Array.from({ length: 101 }, (_, index) => `user${index}@example.com`).join(
      ",",
    );
    expect(parseInviteEmails(tooMany).error).toBe(
      "Enter 100 or fewer email addresses at a time.",
    );
  });

  it("sends normalized invitation batches with multi-group assignment and per-address results", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/kestrel/organizations/groups") {
        return jsonResponse(page([
          group(),
          group({ id: GROUP_ID_2, name: "Support" }),
        ]));
      }
      if (url === "/api/kestrel/organizations/invites" && method === "POST") {
        return jsonResponse({
          results: [
            {
              email: "new@example.com",
              status: "QUEUED",
              invitation_id: NEW_INVITE_ID,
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

    render(<InviteMembersForm canManage organizationName="Example Org" />);

    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Design" })).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText("Email addresses"), {
      target: { value: "New@Example.com\nmember@example.com, new@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
    expect(
      await screen.findByText("Select at least one group for these invitations."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(0);

    fireEvent.click(screen.getByRole("checkbox", { name: "Design" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Support" }));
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
      group_ids: [GROUP_ID, GROUP_ID_2],
    });
    expect(screen.getByLabelText("Email addresses")).toHaveValue("");
    expect(screen.getByRole("link", { name: /View invitations/ })).toHaveAttribute(
      "href",
      "/team/invitations",
    );
  });

  it("validates invitation emails before sending and surfaces backend field errors", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
      if (url === "/api/kestrel/organizations/invites" && init?.method === "POST") {
        return jsonResponse({ group_ids: ["Group does not exist in this organization."] }, 400);
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InviteMembersForm canManage organizationName="Example Org" />);
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Design" })).toBeInTheDocument(),
    );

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
    fireEvent.click(screen.getByRole("checkbox", { name: "Design" }));
    fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
    expect(
      await screen.findByText("Group does not exist in this organization."),
    ).toBeInTheDocument();
  });

  it("renders the invite workflow read-only for members", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<InviteMembersForm canManage={false} organizationName="Example Org" />);

    expect(screen.getByText("Invitations are read only for your role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send invitations" })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders invitation columns with row action menu for resend and revoke", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
        if (url === "/api/kestrel/organizations/invites") return jsonResponse(page([invitation()]));
        throw new Error(`Unexpected request ${url}`);
      }),
    );

    render(<InvitesManager canManage organizationName="Example Org" />);

    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    expect(screen.getByText("Example Org")).toBeInTheDocument();
    expect(await screen.findByText("Design")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getAllByText(/Delivery: Sent/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Every invitation requires at least one group/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for teammate@example.com" }));
    expect(screen.getByRole("menuitem", { name: "Resend invitation" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "Revoke invitation" })).toBeEnabled();
    expect(screen.queryByRole("menuitem", { name: /Copy link/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Invite Members/ })).toHaveAttribute(
      "href",
      "/team/invite",
    );
  });

  it("resends an invitation and updates the row from the response", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
      if (url === "/api/kestrel/organizations/invites") return jsonResponse(page([invitation()]));
      if (
        url === `/api/kestrel/organizations/invites/${INVITE_ID}/resend` &&
        init?.method === "POST"
      ) {
        return jsonResponse(
          invitation({ delivery_status: "PENDING", expires_at: "2027-01-01T00:00:00Z" }),
        );
      }
      throw new Error(`Unexpected request ${init?.method ?? "GET"} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);
    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for teammate@example.com" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Resend invitation" }));

    expect(
      await screen.findByText("Invitation resent to teammate@example.com."),
    ).toBeInTheDocument();
    expect(screen.getByText("Delivery: Queued")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/kestrel/organizations/invites/${INVITE_ID}/resend`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("revokes a pending invitation after confirmation and shows revoked state", async () => {
    const confirmMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal("confirm", confirmMock);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
      if (url === "/api/kestrel/organizations/invites") return jsonResponse(page([invitation()]));
      if (
        url === `/api/kestrel/organizations/invites/${INVITE_ID}/revoke` &&
        init?.method === "POST"
      ) {
        return jsonResponse(invitation({ status: "REVOKED" }));
      }
      throw new Error(`Unexpected request ${init?.method ?? "GET"} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);
    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for teammate@example.com" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Revoke invitation" }));

    expect(
      await screen.findByText("Invitation for teammate@example.com revoked."),
    ).toBeInTheDocument();
    expect(confirmMock).toHaveBeenCalledWith(
      "Revoke the invitation for teammate@example.com? The invitation link will stop working.",
    );
    expect(screen.getByText("Revoked")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/kestrel/organizations/invites/${INVITE_ID}/revoke`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows delivery failure telemetry and disables invalid row actions by status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
        if (url === "/api/kestrel/organizations/invites") {
          return jsonResponse(
            page([
              invitation({
                email: "accepted@example.com",
                status: "ACCEPTED",
                delivery_status: "FAILED",
                delivery_error_code: "http_422",
              }),
            ]),
          );
        }
        throw new Error(`Unexpected request ${url}`);
      }),
    );

    render(<InvitesManager canManage organizationName="Example Org" />);
    expect(await screen.findByText("accepted@example.com")).toBeInTheDocument();
    expect(screen.getByText("Failure code: http_422")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actions for accepted@example.com" }));
    expect(screen.getByRole("menuitem", { name: /Resend invitation/ })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: /Revoke invitation/ })).toBeDisabled();
  });

  it("paginates invitations with backend page numbers", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([]));
      if (url === "/api/kestrel/organizations/invites") {
        return jsonResponse(
          page([invitation()], { count: 2, next: "http://example.test/invites?page=2" }),
        );
      }
      if (url === "/api/kestrel/organizations/invites?page=2") {
        return jsonResponse(
          page([
            invitation({
              id: NEW_INVITE_ID,
              email: "second@example.com",
              group_ids: [],
              group_id: null,
            }),
          ], {
            count: 2,
            previous: "http://example.test/invites",
          }),
        );
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);

    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("second@example.com")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kestrel/organizations/invites?page=2",
      expect.any(Object),
    );
  });

  it("renders invitations read-only for members", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([group()]));
        return jsonResponse(page([invitation()]));
      }),
    );

    render(<InvitesManager canManage={false} organizationName="Example Org" />);

    expect(await screen.findByText("teammate@example.com")).toBeInTheDocument();
    expect(screen.getByText("Invitations are read only for your role")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Invite Members/ })).not.toBeInTheDocument();
    expect(await screen.findByText("Design")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
  });

  it("shows a load error, retries, and then renders the empty invitations state", async () => {
    let denied = true;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/kestrel/organizations/groups") return jsonResponse(page([]));
      if (url === "/api/kestrel/organizations/invites") {
        if (denied) return jsonResponse({ detail: "You do not have access." }, 403);
        return jsonResponse(page([]));
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<InvitesManager canManage organizationName="Example Org" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have access.");
    denied = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No invitations yet")).toBeInTheDocument();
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
