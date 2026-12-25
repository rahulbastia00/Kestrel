import { isRecord } from "@/lib/api/types";
import type {
  IntegrationConnection,
  IntegrationHealth,
  IntegrationProvider,
} from "@/lib/integrations/types";

const PROVIDERS = new Set<IntegrationProvider>(["GITHUB", "JIRA"]);
const HEALTH = new Set<IntegrationHealth>(["ACTIVE", "RATE_LIMITED", "NEEDS_REAUTH"]);

export function parseIntegrationConnection(value: unknown): IntegrationConnection | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.organization_id !== "string" ||
    typeof value.provider !== "string" ||
    !PROVIDERS.has(value.provider as IntegrationProvider) ||
    typeof value.status !== "string" ||
    !HEALTH.has(value.status as IntegrationHealth) ||
    typeof value.enabled !== "boolean"
  ) {
    return null;
  }
  return {
    id: value.id,
    organizationId: value.organization_id,
    provider: value.provider as IntegrationProvider,
    status: value.status as IntegrationHealth,
    enabled: value.enabled,
    connectedAccountId:
      typeof value.composio_connected_account_id === "string"
        ? value.composio_connected_account_id
        : "",
    lastCheckedAt:
      typeof value.last_checked_at === "string" ? value.last_checked_at : null,
    lastErrorCode: typeof value.last_error_code === "string" ? value.last_error_code : "",
    createdAt: typeof value.created_at === "string" ? value.created_at : "",
    updatedAt: typeof value.updated_at === "string" ? value.updated_at : "",
  };
}

export function parseIntegrationPage(value: unknown): IntegrationConnection[] | null {
  if (!isRecord(value) || !Array.isArray(value.results)) return null;
  const connections = value.results.map(parseIntegrationConnection);
  if (connections.some((connection) => connection === null)) return null;
  return connections.filter(
    (connection): connection is IntegrationConnection => connection !== null,
  );
}
