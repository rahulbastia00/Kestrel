"use client";

import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { apiRequest } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import { redirectTo } from "@/lib/browser";
import { parseIntegrationConnection } from "@/lib/integrations/parse";
import {
  INTEGRATION_PROVIDERS,
  type IntegrationConnection,
  type IntegrationProvider,
} from "@/lib/integrations/types";

type ConnectResponse = {
  connection?: unknown;
  redirect_url?: unknown;
  expires_at?: unknown;
};

function safeRedirectUrl(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function connectionState(connection: IntegrationConnection | undefined) {
  const connected = Boolean(
    connection && connection.enabled && connection.connectedAccountId,
  );
  if (!connected) {
    return { connected: false, label: "Not connected", tone: "neutral", action: "Connect" };
  }
  if (connection?.status === "ACTIVE") {
    return { connected: true, label: "Connected", tone: "positive", action: "Reconnect" };
  }
  if (connection?.lastErrorCode === "oauth_pending") {
    return {
      connected: true,
      label: "Authorization pending",
      tone: "warning",
      action: "Finish connection",
    };
  }
  if (connection?.status === "RATE_LIMITED") {
    return {
      connected: true,
      label: "Rate limited",
      tone: "warning",
      action: "Reconnect",
    };
  }
  return {
    connected: true,
    label: "Needs reconnection",
    tone: "danger",
    action: "Reconnect",
  };
}

export function ComposioIntegrations({
  initialConnections = [],
  initialError = "",
  canManage = true,
}: {
  initialConnections?: IntegrationConnection[];
  initialError?: string;
  canManage?: boolean;
}) {
  const [connections, setConnections] =
    useState<IntegrationConnection[]>(initialConnections);
  const [busyProvider, setBusyProvider] = useState<IntegrationProvider | null>(null);
  const [disconnecting, setDisconnecting] = useState<IntegrationConnection | null>(null);
  const [error, setError] = useState(initialError);

  function upsertConnection(next: IntegrationConnection) {
    setConnections((current) => [
      ...current.filter(
        (item) => !(item.provider === next.provider && item.organizationId === next.organizationId),
      ),
      next,
    ]);
  }

  async function handleConnect(provider: IntegrationProvider) {
    if (busyProvider || disconnecting) return;
    setBusyProvider(provider);
    setError("");
    const result = await apiRequest<ConnectResponse>("organizations/integrations/connect", {
      method: "POST",
      body: { provider },
    });
    if (!result.ok) {
      setBusyProvider(null);
      setError(
        apiErrorMessage(
          result.body,
          "We couldn't start the authorization flow. Try again.",
        ),
      );
      return;
    }
    const connection = parseIntegrationConnection(result.data.connection);
    if (connection) upsertConnection(connection);
    const redirectUrl = safeRedirectUrl(result.data.redirect_url);
    if (!redirectUrl) {
      setBusyProvider(null);
      setError("Composio did not return a valid authorization link. Try again.");
      return;
    }
    setBusyProvider(null);
    redirectTo(redirectUrl);
  }

  async function handleDisconnect(connection: IntegrationConnection, label: string) {
    if (busyProvider || disconnecting) return;
    const confirmed = window.confirm(
      `Disconnect ${label}? Existing authorized access will be revoked.`,
    );
    if (!confirmed) return;
    setDisconnecting(connection);
    setError("");
    const result = await apiRequest<undefined>(
      `organizations/integrations/${connection.id}`,
      { method: "DELETE" },
    );
    setDisconnecting(null);
    if (!result.ok) {
      setError(
        apiErrorMessage(result.body, `We couldn't disconnect ${label}. Try again.`),
      );
      return;
    }
    setConnections((current) =>
      current.map((item) =>
        item.id === connection.id
          ? {
              ...item,
              enabled: false,
              status: "NEEDS_REAUTH",
              connectedAccountId: "",
              lastErrorCode: "",
            }
          : item,
      ),
    );
  }

  if (!canManage) {
    return (
      <div className="capability-note" role="note">
        <Icon name="info" size={18} />
        <div>
          <strong>Super admin access required</strong>
          <p>Only an active workspace super admin can connect or disconnect GitHub and Jira.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="composio-integrations">
      <div className="integration-card-grid">
        {INTEGRATION_PROVIDERS.map(({ provider, label, mark, description }) => {
          const connection = connections.find(
            (item) => item.provider === provider && item.enabled,
          );
          const state = connectionState(connection);
          const connecting = busyProvider === provider;
          const disconnectingThis =
            disconnecting !== null &&
            connection !== undefined &&
            disconnecting.id === connection.id;
          return (
            <article
              key={provider}
              className="integration-card"
              aria-labelledby={`integration-${provider.toLowerCase()}-title`}
            >
              <div className="integration-card-top">
                <span className="integration-mark" aria-hidden="true">
                  {mark}
                </span>
                <div className="integration-card-copy">
                  <h3 id={`integration-${provider.toLowerCase()}-title`}>{label}</h3>
                  <p>{description}</p>
                </div>
                <span className={`status-pill integration-status tone-${state.tone}`}>
                  {state.label}
                </span>
              </div>
              <div className="integration-card-actions">
                <button
                  className={
                    state.connected
                      ? "secondary-button integration-connect"
                      : "primary-button integration-connect"
                  }
                  type="button"
                  onClick={() => void handleConnect(provider)}
                  disabled={busyProvider !== null || disconnecting !== null}
                  aria-busy={connecting}
                >
                  <Icon name="external" size={16} />
                  {connecting ? "Opening Composio…" : `${state.action} ${label}`}
                </button>
                {state.connected && connection && (
                  <button
                    className="secondary-button integration-disconnect"
                    type="button"
                    onClick={() => void handleDisconnect(connection, label)}
                    disabled={busyProvider !== null || disconnecting !== null}
                    aria-busy={disconnectingThis}
                  >
                    {disconnectingThis ? "Disconnecting…" : "Disconnect"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="integration-footnote">
        Connections are authorized through Composio OAuth. Kestrel never asks for personal
        access tokens or API keys in the browser.
      </p>
    </div>
  );
}
