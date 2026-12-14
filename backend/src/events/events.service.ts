import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { paginate } from '../common/dto/pagination.dto.js';
import type {
  EventRangeQueryDto,
  ListEventsQueryDto,
  TrackEventDto,
  TrackEventsResponseDto,
} from './dto/event.dto.js';
import { TrackedEvent } from './schemas/tracked-event.schema.js';

const DUPLICATE_KEY = 11000;
/** Browser clocks drift; anything further in the future is pinned to now. */
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface IngestContext {
  userId: string | null;
  userAgent: string | null;
}

export interface EventStats {
  range: { from: Date; to: Date };
  total: number;
  uniqueSessions: number;
  uniqueUsers: number;
  byName: { name: string; count: number }[];
  byDay: { date: string; count: number }[];
  topPages: { path: string; count: number }[];
}

@Injectable()
export class EventsService {
  constructor(
    @InjectModel(TrackedEvent.name)
    private readonly events: Model<TrackedEvent>,
  ) {}

  async ingest(
    batch: TrackEventDto[],
    ctx: IngestContext,
  ): Promise<TrackEventsResponseDto> {
    const receivedAt = new Date();
    const docs = batch.map((e) => {
      const occurredAt = new Date(e.occurredAt);
      return {
        eventId: e.eventId,
        name: e.name,
        userId: ctx.userId,
        anonymousId: e.anonymousId,
        sessionId: e.sessionId,
        path: e.path ?? null,
        referrer: e.referrer ?? null,
        properties: e.properties ?? {},
        userAgent: ctx.userAgent?.slice(0, 512) ?? null,
        occurredAt:
          occurredAt.getTime() - receivedAt.getTime() > MAX_CLOCK_SKEW_MS
            ? receivedAt
            : occurredAt,
        receivedAt,
      };
    });

    try {
      // Unordered: one duplicate does not stop the rest of the batch.
      const inserted = await this.events.insertMany(docs, {
        ordered: false,
        rawResult: true,
      });
      return { accepted: inserted.insertedCount, duplicates: 0 };
    } catch (err) {
      const e = err as {
        code?: number;
        writeErrors?: { code?: number; err?: { code?: number } }[];
        insertedDocs?: unknown[];
        result?: { insertedCount?: number };
      };
      const writeErrors = e.writeErrors ?? [];
      const onlyDuplicates =
        (e.code === DUPLICATE_KEY || writeErrors.length > 0) &&
        writeErrors.every((w) => (w.code ?? w.err?.code) === DUPLICATE_KEY);
      if (!onlyDuplicates) throw err;
      const duplicates = writeErrors.length || 1;
      return { accepted: docs.length - duplicates, duplicates };
    }
  }

  async list(query: ListEventsQueryDto) {
    const filter: QueryFilter<TrackedEvent> = {};
    if (query.name) filter.name = query.name;
    if (query.userId) filter.userId = query.userId;
    if (query.sessionId) filter.sessionId = query.sessionId;
    if (query.anonymousId) filter.anonymousId = query.anonymousId;
    if (query.from || query.to) {
      filter.occurredAt = {
        ...(query.from && { $gte: new Date(query.from) }),
        ...(query.to && { $lt: new Date(query.to) }),
      };
    }
    const [rows, total] = await Promise.all([
      this.events
        .find(filter)
        .sort({ occurredAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.events.countDocuments(filter).exec(),
    ]);
    const data = rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
    return paginate(data, total, query);
  }

  async stats(query: EventRangeQueryDto): Promise<EventStats> {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - 7 * DAY_MS);
    if (from >= to) throw new BadRequestException('"from" must be before "to"');

    // One round trip; every facet reuses the indexed range match.
    const [result] = await this.events
      .aggregate<{
        totals: { total: number; sessions: number; users: number }[];
        byName: { name: string; count: number }[];
        byDay: { date: string; count: number }[];
        topPages: { path: string; count: number }[];
      }>([
        { $match: { occurredAt: { $gte: from, $lt: to } } },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  sessions: { $addToSet: '$sessionId' },
                  users: { $addToSet: '$userId' },
                },
              },
              {
                $project: {
                  _id: 0,
                  total: 1,
                  sessions: { $size: '$sessions' },
                  users: {
                    $size: {
                      $filter: {
                        input: '$users',
                        cond: { $ne: ['$$this', null] },
                      },
                    },
                  },
                },
              },
            ],
            byName: [
              { $group: { _id: '$name', count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
              { $project: { _id: 0, name: '$_id', count: 1 } },
            ],
            byDay: [
              {
                $group: {
                  _id: {
                    $dateToString: { format: '%Y-%m-%d', date: '$occurredAt' },
                  },
                  count: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
              { $project: { _id: 0, date: '$_id', count: 1 } },
            ],
            topPages: [
              { $match: { name: 'page_view', path: { $ne: null } } },
              { $group: { _id: '$path', count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
              { $limit: 10 },
              { $project: { _id: 0, path: '$_id', count: 1 } },
            ],
          },
        },
      ])
      .exec();

    const totals = result?.totals[0] ?? { total: 0, sessions: 0, users: 0 };
    return {
      range: { from, to },
      total: totals.total,
      uniqueSessions: totals.sessions,
      uniqueUsers: totals.users,
      byName: result?.byName ?? [],
      byDay: result?.byDay ?? [],
      topPages: result?.topPages ?? [],
    };
  }
}
