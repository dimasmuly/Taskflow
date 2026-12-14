import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, type HydratedDocument } from 'mongoose';

/** Raw events are kept for 180 days, then MongoDB removes them (TTL index). */
export const EVENT_RETENTION_SECONDS = 180 * 24 * 60 * 60;

/**
 * One website interaction. Events are append-only, schemaless in their
 * `properties`, high-volume and read mostly in aggregate, which is why they
 * live in MongoDB rather than next to the relational task data.
 */
@Schema({ collection: 'events', versionKey: false, minimize: false })
export class TrackedEvent {
  /** Client-generated UUID: makes retries idempotent (unique index). */
  @Prop({ type: String, required: true })
  eventId: string;

  /** snake_case name, e.g. page_view, task_created. */
  @Prop({ type: String, required: true })
  name: string;

  /** Taken from the verified session on the server, never from the payload. */
  @Prop({ type: String, default: null })
  userId: string | null;

  /** Stable per browser (localStorage). */
  @Prop({ type: String, required: true })
  anonymousId: string;

  /** Per tab session (sessionStorage). */
  @Prop({ type: String, required: true })
  sessionId: string;

  @Prop({ type: String, default: null })
  path: string | null;

  @Prop({ type: String, default: null })
  referrer: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  properties: Record<string, unknown>;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  /** When it happened in the browser. */
  @Prop({ type: Date, required: true })
  occurredAt: Date;

  /** When the API stored it. */
  @Prop({ type: Date, required: true })
  receivedAt: Date;
}

export type TrackedEventDocument = HydratedDocument<TrackedEvent>;
export const TrackedEventSchema = SchemaFactory.createForClass(TrackedEvent);

TrackedEventSchema.index({ eventId: 1 }, { unique: true });
TrackedEventSchema.index({ occurredAt: -1 });
TrackedEventSchema.index({ name: 1, occurredAt: -1 });
TrackedEventSchema.index({ userId: 1, occurredAt: -1 });
TrackedEventSchema.index({ sessionId: 1, occurredAt: -1 });
TrackedEventSchema.index(
  { receivedAt: 1 },
  { expireAfterSeconds: EVENT_RETENTION_SECONDS },
);
