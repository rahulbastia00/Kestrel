import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/app/app-shell";
import { breadcrumbsForPath } from "@/components/app/app-header";
import { Avatar } from "@/components/app/avatar";
import { MeetingActivityChart } from "@/components/app/dashboard/meeting-activity-chart";
import { MiniCalendar } from "@/components/app/dashboard/mini-calendar";
import { SetupChecklist } from "@/components/app/dashboard/setup-checklist";
import { ProfileMenu } from "@/components/app/profile-menu";
import { InstantMeetingButton } from "@/components/meetings/instant-meeting-button";
import type { MeetingRecord } from "@/lib/meetings/types";
import type { Membership, WorkspaceSession } from "@/lib/workspace/types";

const { push, refresh } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace",
  useRouter: () => ({ push, refresh }),
}));

function membership(): Membership {
  return {
    id: "membership-1",
    organization: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Example Org",
      status: "ACTIVE",
    },
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    group_ids: [],
    profile: {
      organization_id: "11111111-1111-4111-8111-111111111111",
      name: "Alex Founder",
      company_name: "Example Org",
      avatar_url: "",
      status: "COMPLETE",
      organization_email: "alex@example.com",
      organization_email_verified: true,
      terms_accepted_at: "2026-12-24T00:00:00Z",
      created_at: "2026-12-24T00:00:00Z",
      updated_at: "2026-12-24T00:00:00Z",
    },
    created_at: "2026-12-24T00:00:00Z",
  };
}

function session(): WorkspaceSession {
  return {
    user: { id: 1, email: "alex@example.com", email_verified_at: "2026-12-24T00:00:00Z" },
    memberships: [membership()],
    selectedMembership: membership(),
    hasSelectedOrganizationCookie: true,
  };
}

function meeting(overrides: Partial<MeetingRecord> = {}): MeetingRecord {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    organizationId: "11111111-1111-4111-8111-111111111111",
    createdById: 1,
    meetingType: "SCHEDULED",
    status: "SCHEDULED",
    allowGuests: false,
    startsAt: "2026-12-24T15:00:00.000Z",
    endsAt: "2026-12-24T16:00:00.000Z",
    agenda: "Weekly planning",
    roomName: "kstl-aaaaaaaa",
    participants: [],
    createdAt: "2026-12-24T10:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    ...overrides,
  };
}

describe("Application shell and profile refinements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("derives reusable breadcrumbs for team, calendar, meeting, and profile routes", () => {
    expect(breadcrumbsForPath("/workspace")).toEqual([{ label: "Dashboard" }]);
    expect(breadcrumbsForPath("/team/members")).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Members" },
    ]);
    expect(
      breadcrumbsForPath("/team/members/22222222-2222-4222-8222-222222222222"),
    ).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Members", href: "/team/members" },
      { label: "Member Details" },
    ]);
    expect(breadcrumbsForPath("/team/groups")).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Groups" },
    ]);
    expect(
      breadcrumbsForPath("/team/groups/44444444-4444-4444-8444-444444444444"),
    ).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Groups", href: "/team/groups" },
      { label: "Group Details" },
    ]);
    expect(breadcrumbsForPath("/team/invitations")).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Invitations" },
    ]);
    expect(breadcrumbsForPath("/team/invite")).toEqual([
      { label: "Team Management", href: "/team/members" },
      { label: "Invitations", href: "/team/invitations" },
      { label: "Invite Members" },
    ]);
    expect(breadcrumbsForPath("/calendar")).toEqual([{ label: "Calendar" }]);
    expect(breadcrumbsForPath("/meetings/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).toEqual([
      { label: "Meetings", href: "/meetings" },
      { label: "Meeting Details" },
    ]);
    expect(breadcrumbsForPath("/profile/edit")).toEqual([
      { label: "Profile", href: "/profile" },
      { label: "Edit Profile" },
    ]);
  });

  it("renders the collapsed-by-default sidebar with keyboard pin, profile menu, and logout", () => {
    render(
      <AppShell membership={membership()} session={session()}>
        <p>Page content</p>
      </AppShell>,
    );

    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Team Management" })).toHaveAttribute(
      "href",
      "/team/members",
    );
    expect(screen.getByRole("link", { name: "Workspace settings" })).toHaveAttribute(
      "href",
      "/settings/workspace",
    );
    expect(screen.queryByLabelText("Organization")).not.toBeInTheDocument();
    const sidebar = screen.getByLabelText("Workspace navigation");
    expect(sidebar).toHaveAttribute("data-expanded", "false");
    fireEvent.pointerEnter(sidebar);
    expect(sidebar).toHaveAttribute("data-hovered", "true");
    expect(sidebar).toHaveAttribute("data-expanded", "true");
    fireEvent.pointerLeave(sidebar);
    expect(sidebar).toHaveAttribute("data-expanded", "false");
    fireEvent.pointerEnter(sidebar);
    fireEvent.click(screen.getByRole("link", { name: "Calendar" }));
    fireEvent.pointerLeave(sidebar);
    expect(sidebar).toHaveAttribute("data-expanded", "false");

    const pin = screen.getByRole("button", { name: "Pin navigation open" });
    fireEvent.click(pin);
    expect(screen.getByRole("button", { name: "Collapse navigation" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(sidebar).toHaveAttribute("data-expanded", "true");
    expect(sidebar.parentElement).toHaveClass("is-pinned");
    fireEvent.pointerLeave(sidebar);
    expect(sidebar).toHaveAttribute("data-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Collapse navigation" }));
    expect(sidebar).toHaveAttribute("data-expanded", "false");

    fireEvent.click(screen.getByRole("button", { name: /Alex Founder/ }));
    expect(screen.getByRole("menu", { name: "Account menu" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "View profile" })).toHaveAttribute(
      "href",
      "/profile",
    );
    expect(screen.getByRole("menuitem", { name: "Edit profile" })).toHaveAttribute(
      "href",
      "/profile/edit",
    );
    expect(screen.getByRole("menuitem", { name: "Account settings" })).toHaveAttribute(
      "href",
      "/settings/account",
    );
    expect(screen.getByRole("menuitem", { name: "Change email" })).toHaveAttribute(
      "href",
      "/settings/account/email",
    );
    expect(screen.getByRole("menuitem", { name: "Log out" })).toBeEnabled();
  });

  it("falls back to initials for unsafe avatar URLs and image load failures", () => {
    const { rerender } = render(
      <Avatar email="alex@example.com" name="Alex Founder" src="javascript:alert(1)" />,
    );
    expect(screen.getByText("AF")).toBeInTheDocument();

    rerender(
      <Avatar email="alex@example.com" name="Alex Founder" src="https://images.example/a.jpg" />,
    );
    const image = document.querySelector("img");
    expect(image).not.toBeNull();
    fireEvent.error(image as HTMLImageElement);
    expect(screen.getByText("AF")).toBeInTheDocument();
  });

  it("builds setup checklist from backend state without requiring a profile image", () => {
    const incomplete = membership();
    incomplete.profile = {
      ...incomplete.profile!,
      name: "",
      company_name: "",
      terms_accepted_at: null,
      avatar_url: "",
    };
    render(
      <SetupChecklist
        membership={incomplete}
        user={{ id: 1, email: "alex@example.com", email_verified_at: null }}
      />,
    );
    expect(screen.getByText(/3 of 3 required steps remain/)).toBeInTheDocument();
    expect(screen.getByText(/profile picture is optional/i)).toBeInTheDocument();

    cleanup();
    render(<SetupChecklist membership={membership()} user={session().user} />);
    expect(screen.queryByText("Finish workspace setup")).not.toBeInTheDocument();
  });

  it("starts an instant meeting and opens a fresh-token meeting tab", async () => {
    const replace = vi.fn();
    const close = vi.fn();
    vi.spyOn(window, "open").mockReturnValue({
      location: { replace },
      close,
      opener: null,
    } as unknown as Window);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        organization_id: "11111111-1111-4111-8111-111111111111",
        created_by_id: 1,
        meeting_type: "INSTANT",
        status: "PROVISIONING",
        allow_guests: false,
        starts_at: "2026-12-24T15:00:00.000Z",
        ends_at: "2026-12-24T16:00:00.000Z",
        agenda: "",
        room_name: "kstl-aaaaaaaa",
        participants: [],
        created_at: "2026-12-24T15:00:00.000Z",
        updated_at: "2026-12-24T15:00:00.000Z",
        guest_capabilities: [],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<InstantMeetingButton />);
    fireEvent.click(screen.getByRole("button", { name: "Instant meeting" }));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/meetings/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?join=1",
      ),
    );
    expect(push).not.toHaveBeenCalled();
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("/api/kestrel/organizations/meetings");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toMatchObject({
      meeting_type: "INSTANT",
      allow_guests: false,
    });
  });

  it("aggregates real meeting records in the activity chart and supports custom ranges", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00"));
    render(
      <MeetingActivityChart
        meetings={[
          meeting(),
          meeting({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", createdAt: "2026-12-23T09:00:00" }),
          meeting({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", createdAt: "2026-11-01T09:00:00" }),
        ]}
      />,
    );
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText(/meetings created · Dec 18 – Dec 24/)).toBeInTheDocument();
    expect(screen.getByText("Dec 24: 1 meeting")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-25" } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The start date must be on or before the end date.",
    );
  });

  it("renders a compact meeting calendar with non-color status symbols and full calendar link", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00"));
    render(<MiniCalendar meetings={[meeting(), meeting({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", status: "CANCELED" })]} />);
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Full Calendar" })).toHaveAttribute(
      "href",
      "/calendar",
    );
    expect(screen.getAllByText("○").length).toBeGreaterThan(0);
    expect(screen.getAllByText("×").length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/December 24.*, 2 meetings/)).toBeInTheDocument();
  });
});

describe("Profile menu isolation", () => {
  afterEach(() => cleanup());

  it("closes the account menu with Escape", () => {
    render(<ProfileMenu membership={membership()} session={session()} />);
    fireEvent.click(screen.getByRole("button", { name: /Alex Founder/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
