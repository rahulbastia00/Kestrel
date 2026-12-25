import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ComposioIntegrations } from "@/components/app/composio-integrations";
import type { IntegrationConnection } from "@/lib/integrations/types";

const { redirectTo } = vi.hoisted(() => ({ redirectTo: vi.fn() }));

vi.mock("@/lib/browser", () => ({ redirectTo }));

function connection(
  overrides: Partial<IntegrationConnection> = {},
): IntegrationConnection {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    organizationId: "11111111-1111-4111-8111-111111111111",
    provider: "GITHUB",
    status: "ACTIVE",
    enabled: true,
    connectedAccountId: "ca_github_123",
    lastCheckedAt: "2026-12-25T12:00:00Z",
    lastErrorCode: "",
    createdAt: "2026-12-25T11:00:00Z",
    updatedAt: "2026-12-25T12:00:00Z",
    ...overrides,
  };
}

function connectionPayload(overrides: Partial<IntegrationConnection> = {}) {
  const value = connection(overrides);
  return {
    id: value.id,
    organization_id: value.organizationId,
    provider: value.provider,
    status: value.status,
    enabled: value.enabled,
    composio_connected_account_id: value.connectedAccountId,
    composio_auth_config_id: "ac_github",
    last_checked_at: value.lastCheckedAt,
    last_error_code: value.lastErrorCode,
    created_at: value.createdAt,
    updated_at: value.updatedAt,
  };
}

describe("Composio integrations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows GitHub and Jira OAuth triggers without credential inputs", () => {
    render(<ComposioIntegrations />);

    expect(screen.getByRole("button", { name: "Connect GitHub" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Jira" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/token|api key|password/i)).not.toBeInTheDocument();
  });

  it("requests a server-scoped link and redirects to Composio", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        connection: connectionPayload({
          status: "NEEDS_REAUTH",
          lastErrorCode: "oauth_pending",
          connectedAccountId: "ca_github_new",
        }),
        redirect_url: "https://composio.test/oauth/github",
        expires_at: "2026-12-25T12:30:00Z",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ComposioIntegrations />);
    fireEvent.click(screen.getByRole("button", { name: "Connect GitHub" }));

    await waitFor(() =>
      expect(redirectTo).toHaveBeenCalledWith("https://composio.test/oauth/github"),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kestrel/organizations/integrations/connect",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ provider: "GITHUB" }),
      }),
    );
    expect(await screen.findByText("Authorization pending")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Finish connection GitHub" }),
    ).toBeInTheDocument();
  });

  it("rejects an unsafe authorization redirect", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          connection: connectionPayload({ status: "NEEDS_REAUTH" }),
          redirect_url: "javascript:alert(1)",
        }),
      }),
    );

    render(<ComposioIntegrations />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Jira" }));

    expect(
      await screen.findByText("Composio did not return a valid authorization link. Try again."),
    ).toBeInTheDocument();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it("shows a safe error when the connect endpoint rejects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => ({ detail: "Composio is temporarily unavailable. Try again." }),
      }),
    );

    render(<ComposioIntegrations />);
    fireEvent.click(screen.getByRole("button", { name: "Connect GitHub" }));

    expect(
      await screen.findByText("Composio is temporarily unavailable. Try again."),
    ).toBeInTheDocument();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it("disconnects a connected provider and returns to the connect state", async () => {
    const confirmMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal("confirm", confirmMock);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal("fetch", fetchMock);

    render(<ComposioIntegrations initialConnections={[connection()]} />);
    expect(screen.getByText("Connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/kestrel/organizations/integrations/44444444-4444-4444-8444-444444444444",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    expect(confirmMock).toHaveBeenCalledWith(
      "Disconnect GitHub? Existing authorized access will be revoked.",
    );
    expect(await screen.findByRole("button", { name: "Connect GitHub" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("article", { name: "GitHub" })).getByText("Not connected"),
    ).toBeInTheDocument();
  });

  it("keeps management controls hidden for non-super-admins", () => {
    render(<ComposioIntegrations canManage={false} />);

    expect(screen.getByText("Super admin access required")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
