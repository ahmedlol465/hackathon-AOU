import { z } from "zod";

/** Which page to link to a business, after the Facebook round trip has stored it. */
export const connectPageInput = z.object({ businessId: z.string().uuid(), connectionId: z.string().uuid() });
export type ConnectPageInput = z.infer<typeof connectPageInput>;

/** A connected channel, as the settings screen shows it. */
export interface ConnectedChannel { pageName: string; igUsername: string | null; connectedAt: string }

export interface BusinessIntegrations {
  facebook: ConnectedChannel | null;
  instagram: ConnectedChannel | null;
}

/** One page waiting to be linked, from the pages the user administers on Facebook. */
export interface AvailablePage { connectionId: string; pageName: string; igUsername: string | null; businessId: string | null }
