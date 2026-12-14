/**
 * Website event tracker.
 *
 * - Events are queued and sent in batches (size or time based), so a burst of
 *   clicks becomes one request.
 * - Every event gets a client UUID. Retries resend the same id and the API
 *   drops duplicates, so an event is stored at most once even when a response
 *   is lost.
 * - Failed batches are retried with exponential backoff; events the API
 *   rejects as invalid (4xx) are dropped instead of retried forever.
 * - When the page is hidden or closed, whatever is queued goes out with
 *   navigator.sendBeacon, which survives navigation.
 * - Every event's delivery status is kept in a small log that the on-screen
 *   debugger shows, which is how tracking can be verified by hand.
 */

export const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

export interface TrackerEvent {
  eventId: string;
  name: string;
  occurredAt: string;
  anonymousId: string;
  sessionId: string;
  path?: string;
  referrer?: string;
  properties?: Record<string, unknown>;
}

export type DeliveryStatus = "queued" | "sending" | "sent" | "failed" | "dropped";

export interface LogEntry {
  event: TrackerEvent;
  status: DeliveryStatus;
  attempts: number;
  /** True when the API already had this event (a retry of a stored event). */
  duplicate?: boolean;
  error?: string;
  updatedAt: number;
}

export interface SendResult {
  accepted: number;
  duplicates: number;
}

export class TransportError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
  /** 4xx (except 408/429) means the payload itself is wrong: do not retry. */
  get retryable(): boolean {
    return this.status === undefined || this.status >= 500 || this.status === 408 || this.status === 429;
  }
}

export type Transport = (events: TrackerEvent[]) => Promise<SendResult>;

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface TrackerOptions {
  endpoint?: string;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  maxAttempts?: number;
  /** Idle time after which a new session starts. */
  sessionTimeoutMs?: number;
  logSize?: number;
  transport?: Transport;
  beacon?: (url: string, body: string) => boolean;
  localStore?: KeyValueStore;
  sessionStore?: KeyValueStore;
  getPath?: () => string | undefined;
  now?: () => number;
  uuid?: () => string;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const ANON_KEY = "tf_anonymous_id";
const SESSION_KEY = "tf_session";

const memoryStore = (): KeyValueStore => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

function fetchTransport(endpoint: string): Transport {
  return async (events) => {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events }),
        keepalive: true,
      });
    } catch (err) {
      throw new TransportError(err instanceof Error ? err.message : "Network error");
    }
    if (!res.ok) throw new TransportError(`HTTP ${res.status}`, res.status);
    return (await res.json()) as SendResult;
  };
}

export class Tracker {
  private queue: LogEntry[] = [];
  private log: LogEntry[] = [];
  private listeners = new Set<() => void>();
  private timer: unknown = null;
  private inflight: Promise<void> | null = null;
  private snapshot: LogEntry[] = [];
  private readonly o: Required<TrackerOptions>;

  constructor(options: TrackerOptions = {}) {
    const endpoint = options.endpoint ?? "/api/events";
    const hasWindow = typeof window !== "undefined";
    this.o = {
      endpoint,
      batchSize: 10,
      flushIntervalMs: 2000,
      maxQueueSize: 500,
      maxAttempts: 5,
      sessionTimeoutMs: 30 * 60 * 1000,
      logSize: 100,
      transport: fetchTransport(endpoint),
      beacon: (url, body) =>
        typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
          ? navigator.sendBeacon(url, new Blob([body], { type: "application/json" }))
          : false,
      localStore: hasWindow ? window.localStorage : memoryStore(),
      sessionStore: hasWindow ? window.sessionStorage : memoryStore(),
      getPath: () => (hasWindow ? window.location.pathname : undefined),
      now: () => Date.now(),
      uuid: () => crypto.randomUUID(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      ...options,
    };
  }

  /** Records an event. Returns it, or null when the name is invalid. */
  track(name: string, properties?: Record<string, unknown>): TrackerEvent | null {
    if (!EVENT_NAME_PATTERN.test(name)) {
      console.warn(`[tracker] ignored invalid event name "${name}"`);
      return null;
    }
    const event: TrackerEvent = {
      eventId: this.o.uuid(),
      name,
      occurredAt: new Date(this.o.now()).toISOString(),
      anonymousId: this.anonymousId(),
      sessionId: this.sessionId(),
      path: this.o.getPath(),
      ...(properties && Object.keys(properties).length ? { properties } : {}),
    };
    if (name === "page_view" && typeof document !== "undefined" && document.referrer) {
      event.referrer = document.referrer.slice(0, 2048);
    }

    const entry: LogEntry = { event, status: "queued", attempts: 0, updatedAt: this.o.now() };
    this.queue.push(entry);
    if (this.queue.length > this.o.maxQueueSize) {
      // Offline for a long time: keep the newest events, drop the oldest.
      const dropped = this.queue.shift()!;
      this.update(dropped, { status: "dropped", error: "Queue full" });
    }
    this.log = [entry, ...this.log].slice(0, this.o.logSize);
    this.emit();

    if (this.queue.length >= this.o.batchSize) void this.flush();
    else this.schedule(this.o.flushIntervalMs);
    return event;
  }

  /** Sends queued events, one batch at a time, until the queue is empty. */
  flush(): Promise<void> {
    if (this.inflight) return this.inflight;
    this.cancelTimer();
    this.inflight = this.drain().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  /** For page unload: hands everything queued to the browser in one go. */
  flushWithBeacon(): void {
    this.cancelTimer();
    while (this.queue.length) {
      const batch = this.queue.slice(0, this.o.batchSize);
      const ok = this.o.beacon(this.o.endpoint, JSON.stringify({ events: batch.map((e) => e.event) }));
      if (!ok) return; // Keep them queued; the next page load cannot pick them up, but fetch may.
      this.queue.splice(0, batch.length);
      batch.forEach((e) => this.update(e, { status: "sent", attempts: e.attempts + 1 }));
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Newest first. Stable reference between changes (for useSyncExternalStore). */
  getLog(): LogEntry[] {
    return this.snapshot;
  }

  get pending(): number {
    return this.queue.length;
  }

  anonymousId(): string {
    let id = this.o.localStore.getItem(ANON_KEY);
    if (!id) {
      id = this.o.uuid();
      this.o.localStore.setItem(ANON_KEY, id);
    }
    return id;
  }

  /** A session ends after 30 idle minutes or when the tab closes. */
  sessionId(): string {
    const now = this.o.now();
    let session: { id: string; lastSeen: number } | null = null;
    try {
      session = JSON.parse(this.o.sessionStore.getItem(SESSION_KEY) ?? "null");
    } catch {
      session = null;
    }
    if (!session || now - session.lastSeen > this.o.sessionTimeoutMs) {
      session = { id: this.o.uuid(), lastSeen: now };
    }
    session.lastSeen = now;
    this.o.sessionStore.setItem(SESSION_KEY, JSON.stringify(session));
    return session.id;
  }

  private async drain(): Promise<void> {
    while (this.queue.length) {
      const batch = this.queue.slice(0, this.o.batchSize);
      batch.forEach((e) => this.update(e, { status: "sending", attempts: e.attempts + 1 }));
      try {
        const result = await this.o.transport(batch.map((e) => e.event));
        this.queue.splice(0, batch.length);
        // The API reports how many were duplicates, not which: when every
        // event in the batch was already stored, mark them all.
        const allDuplicates = result.duplicates === batch.length;
        batch.forEach((e) =>
          this.update(e, { status: "sent", duplicate: allDuplicates || undefined, error: undefined }),
        );
      } catch (err) {
        const error = err instanceof TransportError ? err : new TransportError(String(err));
        if (!error.retryable) {
          this.queue.splice(0, batch.length);
          batch.forEach((e) => this.update(e, { status: "dropped", error: error.message }));
          continue;
        }
        const exhausted = batch.filter((e) => e.attempts >= this.o.maxAttempts);
        if (exhausted.length) {
          this.queue = this.queue.filter((e) => !exhausted.includes(e));
          exhausted.forEach((e) => this.update(e, { status: "dropped", error: error.message }));
        }
        batch
          .filter((e) => !exhausted.includes(e))
          .forEach((e) => this.update(e, { status: "failed", error: error.message }));
        if (this.queue.length) {
          const attempts = Math.max(...this.queue.slice(0, this.o.batchSize).map((e) => e.attempts));
          this.schedule(Math.min(30_000, this.o.flushIntervalMs * 2 ** attempts));
        }
        return;
      }
    }
  }

  private update(entry: LogEntry, patch: Partial<LogEntry>): void {
    Object.assign(entry, patch, { updatedAt: this.o.now() });
    this.emit();
  }

  private emit(): void {
    this.snapshot = this.log.map((e) => ({ ...e }));
    this.listeners.forEach((l) => l());
  }

  private schedule(ms: number): void {
    if (this.timer !== null) return;
    this.timer = this.o.setTimer(() => {
      this.timer = null;
      void this.flush();
    }, ms);
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      this.o.clearTimer(this.timer);
      this.timer = null;
    }
  }
}
