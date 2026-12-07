import type { BusinessIntegrations, ConnectedChannel } from "@aou/shared";
import { ownedBusiness } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import { createOAuthState, readOAuthState } from "../../lib/oauth-state.js";
import { seal } from "../../lib/secret-box.js";
import type { MetaClient } from "../../providers/meta-graph.js";
import type { MetaRepository } from "./meta.repository.js";

/**
 * In-app Facebook connection: the owner presses a button, approves on Facebook, picks one of
 * their pages, and that page becomes the business's publishing channel. No token is copied by
 * hand into the server's environment.
 */
export function createMetaService(repository: MetaRepository, client: MetaClient | null, options: { secret: string; webBaseUrl: string }) {
  const requireClient = () => {
    if (!client) throw new AppError(503, "meta_not_configured");
    return client;
  };
  const channelOf = (row: { pageName: string; igUsername: string | null; createdAt: string }, igUsername: string | null): ConnectedChannel => ({
    pageName: row.pageName, igUsername, connectedAt: row.createdAt,
  });
  return {
    /** Where to send the browser to start the Facebook approval. */
    async start(userId: string) {
      return { url: requireClient().oauthUrl({ state: createOAuthState(userId, options.secret) }) };
    },
    /**
     * Facebook sends the browser back here. The state names the user, so the pages are stored
     * against the account that started the flow, not against whoever opens the link.
     */
    async callback(code: string, state: string) {
      const graph = requireClient();
      const userId = readOAuthState(state, options.secret);
      if (!userId) throw new AppError(400, "invalid_state");
      if (!code) throw new AppError(400, "invalid_input");
      const shortLived = await graph.exchangeCode(code);
      const userToken = await graph.longLived(shortLived);
      const pages = await graph.listPages(userToken);
      for (const page of pages) {
        await repository.saveMetaConnection({
          userId, pageId: page.id, pageName: page.name,
          igUserId: page.igUserId, igUsername: page.igUsername,
          sealedToken: seal(page.accessToken, options.secret),
        });
      }
      return { pages: pages.length };
    },
    /** The pages this user can link to a business. */
    async pages(userId: string) {
      const rows = await repository.listMetaConnections(userId);
      return rows.map((row) => ({ connectionId: row.id, pageName: row.pageName, igUsername: row.igUsername, businessId: row.businessId }));
    },
    async attach(userId: string, businessId: string, connectionId: string) {
      await ownedBusiness(repository, userId, businessId);
      const row = await repository.getMetaConnection(connectionId);
      if (!row || row.userId !== userId) throw new AppError(404, "not_found");
      await repository.attachMetaConnection(connectionId, businessId);
      return { ...channelOf(row, row.igUsername) };
    },
    /** Unlinks a page from its business. The stored token stays, so relinking needs no new approval. */
    async detach(userId: string, connectionId: string) {
      const row = await repository.getMetaConnection(connectionId);
      if (!row || row.userId !== userId) throw new AppError(404, "not_found");
      await repository.attachMetaConnection(connectionId, null);
      return { detached: true };
    },
    async forBusiness(userId: string, businessId: string): Promise<BusinessIntegrations> {
      await ownedBusiness(repository, userId, businessId);
      const rows = (await repository.listMetaConnections(userId)).filter((row) => row.businessId === businessId);
      const page = rows[0];
      return {
        facebook: page ? channelOf(page, null) : null,
        instagram: page?.igUsername ? channelOf(page, page.igUsername) : null,
      };
    },
    /** Where the browser lands after the Facebook round trip. */
    afterCallback(outcome: "connected" | "denied" | "failed", pages = 0) {
      return `${options.webBaseUrl.replace(/\/+$/, "")}/settings?meta=${outcome}&pages=${pages}`;
    },
  };
}
export type MetaService = ReturnType<typeof createMetaService>;
