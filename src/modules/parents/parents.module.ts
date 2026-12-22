import { Module } from '@nestjs/common';
import { ParentPageController, ParentsController } from './parents.controller';
import { ParentsService } from './parents.service';

@Module({ controllers: [ParentsController, ParentPageController], providers: [ParentsService] })
export class ParentsModule {}
