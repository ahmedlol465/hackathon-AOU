import type { AvailablePage, BusinessIntegrations, ConnectedChannel } from "@aou/shared";
import { json } from "../../shared/api/http";

export const settingsApi = {
  setAutoPublish: (businessId: string, enabled: boolean) => json<{ autoPublish: boolean }>("PUT", `/businesses/${businessId}/auto-publish`, { enabled }),
  setCountry: (businessId: string, country: string) => json<{ country: string }>("PUT", `/businesses/${businessId}/country`, { country }),
  integrations: (businessId: string) => json<BusinessIntegrations>("GET", `/businesses/${businessId}/integrations`),
  /** Where to send the browser to approve the app on Facebook. */
  startMeta: () => json<{ url: string }>("GET", "/integrations/meta/start"),
  pages: () => json<AvailablePage[]>("GET", "/integrations/meta/pages"),
  connectPage: (businessId: string, connectionId: string) => json<ConnectedChannel>("POST", "/integrations/meta/connections", { businessId, connectionId }),
  disconnect: (connectionId: string) => json<{ detached: boolean }>("DELETE", `/integrations/meta/connections/${connectionId}`),
};
