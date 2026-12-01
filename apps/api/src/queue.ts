import { Queue, Worker } from "bullmq";

/** Anything that can run a post job later. */
export interface PostQueue { enqueue(postId: string): Promise<void> }

/** Test queue: remembers jobs, runs them when the test calls drain(). */
export class InlineQueue implements PostQueue {
  jobs: string[] = [];
  private handler: ((postId: string) => Promise<void>) | null = null;
  setHandler(h: (postId: string) => Promise<void>) { this.handler = h; }
  async enqueue(postId: string) { this.jobs.push(postId); }
  async drain() {
    const todo = this.jobs.splice(0);
    for (const id of todo) await this.handler!(id);
  }
}

const QUEUE = "post-generation";

export function connectionFromUrl(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname, port: Number(u.port || 6379),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    maxRetriesPerRequest: null as null,
  };
}

/** BullMQ adapter. Not exercised in tests (no Redis in the build sandbox). */
export class BullPostQueue implements PostQueue {
  private q: Queue;
  constructor(private redisUrl: string) { this.q = new Queue(QUEUE, { connection: connectionFromUrl(redisUrl) }); }
  async enqueue(postId: string) {
    await this.q.add("generate", { postId }, { attempts: 2, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 100, removeOnFail: 500 });
  }
  startWorker(handler: (postId: string) => Promise<void>) {
    return new Worker(QUEUE, async (job) => handler(String(job.data.postId)), { connection: connectionFromUrl(this.redisUrl), concurrency: 2 });
  }
}
