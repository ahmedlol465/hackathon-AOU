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
  private worker?: Worker;
  constructor(private redisUrl: string) { this.q = new Queue(QUEUE, { connection: connectionFromUrl(redisUrl) }); }
  async enqueue(postId: string) {
    // Rate limits need real seconds: five attempts, 30s doubling, before the job is given up on.
    await this.q.add("generate", { postId }, { jobId: postId, attempts: 5, backoff: { type: "exponential", delay: 30_000 }, removeOnComplete: true, removeOnFail: true });
  }
  startWorker(handler: (postId: string) => Promise<void>) {
    if (this.worker) throw new Error("Post worker already started");
    // One generation at a time: a post costs about eighteen model calls, so two at once is what
    // exhausts a free tier's per-minute limit. Waiting is cheaper than failing, and the queue is
    // the place to wait. Raise this only with a paid tier behind it.
    this.worker = new Worker(QUEUE, async (job) => handler(String(job.data.postId)), { connection: connectionFromUrl(this.redisUrl), concurrency: 1 });
    this.worker.on("error", (e) => console.error("Post worker error", e.message));
    return this.worker;
  }
  async close() {
    await this.worker?.close();
    await this.q.close();
  }
}
