import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { SessionStatus } from '@prisma/client';
import { TrainingSessionService } from './training-session.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateTrainingSessionDto } from '@/types/training-session/create-training-session.dto';
import { UpdateTrainingSessionDto } from '@/types/training-session/update-training-session.dto';

@ApiTags('Training Sessions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/sessions')
export class TrainingSessionController {
  constructor(private readonly service: TrainingSessionService) {}

  @Get()
  @ApiOperation({
    summary:
      'List my training sessions. Optional filters: status (DRAFT|PLANNED|DONE), from/to (ISO date) for the weekly calendar.',
  })
  @ApiQuery({ name: 'status', required: false, enum: SessionStatus })
  @ApiQuery({ name: 'from', required: false, example: '2026-11-23' })
  @ApiQuery({ name: 'to', required: false, example: '2026-11-29' })
  list(
    @Req() req: any,
    @Query('status') status?: SessionStatus,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.list(req.user.sub, { status, from, to });
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get a session with its ordered items (each item carries a lightweight drill preview; fetch the full animation via GET /drills/:id when running).',
  })
  get(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.get(req.user.sub, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a training session with its items.' })
  create(@Req() req: any, @Body() dto: CreateTrainingSessionDto) {
    return this.service.create(req.user.sub, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a session. When `items` is sent it replaces the full list.',
  })
  update(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTrainingSessionDto,
  ) {
    return this.service.update(req.user.sub, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a session.' })
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(req.user.sub, id);
  }
}
