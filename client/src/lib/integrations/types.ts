export type IntegrationProvider = "GITHUB" | "JIRA";

export type IntegrationHealth = "ACTIVE" | "RATE_LIMITED" | "NEEDS_REAUTH";

export type IntegrationConnection = {
  id: string;
  organizationId: string;
  provider: IntegrationProvider;
  status: IntegrationHealth;
  enabled: boolean;
  connectedAccountId: string;
  lastCheckedAt: string | null;
  lastErrorCode: string;
  createdAt: string;
  updatedAt: string;
};

export const INTEGRATION_PROVIDERS: Array<{
  provider: IntegrationProvider;
  label: string;
  mark: string;
  description: string;
}> = [
  {
    provider: "GITHUB",
    label: "GitHub",
    mark: "GH",
    description: "Connect repositories and pull request activity through Composio OAuth.",
  },
  {
    provider: "JIRA",
    label: "Jira",
    mark: "JR",
    description: "Connect Atlassian Jira projects and issues through Composio OAuth.",
  },
];
