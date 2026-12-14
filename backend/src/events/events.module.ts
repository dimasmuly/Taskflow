import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import {
  TrackedEvent,
  TrackedEventSchema,
} from './schemas/tracked-event.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TrackedEvent.name, schema: TrackedEventSchema },
    ]),
  ],
  controllers: [EventsController],
  providers: [EventsService],
})
export class EventsModule {}
