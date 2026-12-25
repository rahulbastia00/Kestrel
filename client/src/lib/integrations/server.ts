import { apiErrorMessage } from "@/lib/api/types";
import type { IntegrationConnection } from "@/lib/integrations/types";
import { parseIntegrationPage } from "@/lib/integrations/parse";
import { serverApiRequest } from "@/lib/server/api";

export type IntegrationLoadResult =
  | { ok: true; connections: IntegrationConnection[] }
  | { ok: false; message: string };

export async function serverLoadIntegrations(): Promise<IntegrationLoadResult> {
  const result = await serverApiRequest<unknown>("organizations/integrations");
  if (!result.ok) {
    return {
      ok: false,
      message: apiErrorMessage(
        result.body,
        "We couldn't load workspace integrations. Refresh to try again.",
      ),
    };
  }
  const connections = parseIntegrationPage(result.data);
  if (!connections) {
    return {
      ok: false,
      message: "The integrations service returned unreadable data.",
    };
  }
  return { ok: true, connections };
}
