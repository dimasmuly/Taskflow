import { describe, expect, it, vi } from "vitest";
import { Tracker, TransportError, type TrackerEvent, type TrackerOptions } from "./tracker";

/** A tracker with fake time, ids, storage and timers, so tests are deterministic. */
function setup(overrides: TrackerOptions = {}) {
  let now = Date.parse("2026-12-14T10:00:00.000Z");
  let seq = 0;
  const timers: { fn: () => void; ms: number }[] = [];
  const sent: TrackerEvent[][] = [];
  const transport = vi.fn(async (events: TrackerEvent[]) => {
    sent.push(events);
    return { accepted: events.length, duplicates: 0 };
  });
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  const tracker = new Tracker({
    transport,
    localStore: store(),
    sessionStore: store(),
    getPath: () => "/tasks",
    now: () => now,
    uuid: () => `id-${++seq}`,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => timers.splice(0),
    ...overrides,
  });
  return {
    tracker,
    transport,
    sent,
    timers,
    advance: (ms: number) => (now += ms),
    runTimers: async () => {
      const due = timers.splice(0);
      due.forEach((t) => t.fn());
      await tracker.flush();
    },
  };
}

describe("Tracker", () => {
  it("builds events with ids, timestamps, path and stable visitor ids", () => {
    const { tracker } = setup();
    const event = tracker.track("task_created", { priority: "high" })!;
    expect(event).toMatchObject({
      name: "task_created",
      occurredAt: "2026-12-14T10:00:00.000Z",
      path: "/tasks",
      properties: { priority: "high" },
    });
    expect(event.eventId).toBeTruthy();
    const second = tracker.track("page_view")!;
    expect(second.anonymousId).toBe(event.anonymousId);
    expect(second.sessionId).toBe(event.sessionId);
    expect(second.eventId).not.toBe(event.eventId);
  });

  it("ignores invalid event names", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tracker } = setup();
    expect(tracker.track("Bad Name")).toBeNull();
    expect(tracker.pending).toBe(0);
    warn.mockRestore();
  });

  it("batches events until the timer fires", async () => {
    const { tracker, transport, timers, runTimers, sent } = setup();
    tracker.track("page_view");
    tracker.track("search_performed");
    expect(transport).not.toHaveBeenCalled();
    expect(timers).toHaveLength(1);

    await runTimers();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(sent[0].map((e) => e.name)).toEqual(["page_view", "search_performed"]);
    expect(tracker.getLog().every((e) => e.status === "sent")).toBe(true);
  });

  it("sends immediately once a batch is full", async () => {
    const { tracker, transport } = setup({ batchSize: 3 });
    tracker.track("page_view");
    tracker.track("page_view");
    tracker.track("page_view");
    await tracker.flush();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(tracker.pending).toBe(0);
  });

  it("retries failed batches with the same event ids, with backoff", async () => {
    const { tracker, transport, timers, runTimers } = setup();
    transport.mockRejectedValueOnce(new TransportError("Network down"));
    const event = tracker.track("comment_added")!;

    await runTimers();
    expect(tracker.getLog()[0]).toMatchObject({ status: "failed", attempts: 1, error: "Network down" });
    expect(timers[0].ms).toBe(4000); // 2s * 2^1

    await runTimers();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport.mock.calls[1][0][0].eventId).toBe(event.eventId);
    expect(tracker.getLog()[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("drops events the API rejects instead of retrying them forever", async () => {
    const { tracker, transport, timers, runTimers } = setup();
    transport.mockRejectedValueOnce(new TransportError("HTTP 400", 400));
    tracker.track("page_view");
    await runTimers();
    expect(tracker.getLog()[0].status).toBe("dropped");
    expect(tracker.pending).toBe(0);
    expect(timers).toHaveLength(0);
  });

  it("gives up after the maximum number of attempts", async () => {
    const { tracker, transport, runTimers } = setup({ maxAttempts: 2 });
    transport.mockRejectedValue(new TransportError("HTTP 503", 503));
    tracker.track("page_view");
    await runTimers();
    await runTimers();
    expect(tracker.getLog()[0]).toMatchObject({ status: "dropped", attempts: 2 });
    expect(tracker.pending).toBe(0);
  });

  it("marks events the server already had as duplicates", async () => {
    const { tracker, transport, runTimers } = setup();
    transport.mockResolvedValueOnce({ accepted: 0, duplicates: 1 });
    tracker.track("page_view");
    await runTimers();
    expect(tracker.getLog()[0]).toMatchObject({ status: "sent", duplicate: true });
  });

  it("hands queued events to sendBeacon when the page is hidden", () => {
    const beacon = vi.fn(() => true);
    const { tracker, transport } = setup({ beacon, batchSize: 2 });
    tracker.track("page_view");
    tracker.track("task_viewed");
    // batchSize reached triggers a fetch flush; queue a third for the beacon.
    transport.mockClear();
    tracker.track("logout");
    tracker.flushWithBeacon();
    expect(beacon).toHaveBeenCalled();
    const lastCall = beacon.mock.calls.at(-1) as unknown as [string, string];
    expect(lastCall[0]).toBe("/api/events");
    expect(JSON.parse(lastCall[1]).events.at(-1).name).toBe("logout");
  });

  it("starts a new session after 30 idle minutes", () => {
    const { tracker, advance } = setup();
    const first = tracker.track("page_view")!.sessionId;
    advance(29 * 60 * 1000);
    expect(tracker.track("page_view")!.sessionId).toBe(first);
    advance(31 * 60 * 1000);
    expect(tracker.track("page_view")!.sessionId).not.toBe(first);
  });

  it("notifies subscribers as delivery status changes", async () => {
    const { tracker, runTimers } = setup();
    const listener = vi.fn();
    const unsubscribe = tracker.subscribe(listener);
    tracker.track("page_view");
    await runTimers();
    // queued -> sending -> sent
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(3);
    unsubscribe();
  });
});
