import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SeasonPlanService } from './season-plan.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateSeasonPlanDto } from '@/types/season-plan/create-season-plan.dto';
import { UpdateSeasonPlanDto } from '@/types/season-plan/update-season-plan.dto';

@ApiTags('Season Plans')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/season-plans')
export class SeasonPlanController {
  constructor(private readonly service: SeasonPlanService) {}

  @Get()
  @ApiOperation({ summary: 'List my season plans.' })
  list(@Req() req: any) {
    return this.service.list(req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a season plan with its ordered blocks.' })
  get(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.get(req.user.sub, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a season plan with blocks.' })
  create(@Req() req: any, @Body() dto: CreateSeasonPlanDto) {
    return this.service.create(req.user.sub, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a season plan. When `blocks` is sent it replaces the list.',
  })
  update(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSeasonPlanDto,
  ) {
    return this.service.update(req.user.sub, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a season plan.' })
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(req.user.sub, id);
  }
}
