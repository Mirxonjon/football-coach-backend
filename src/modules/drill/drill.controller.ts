import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DrillService } from './drill.service';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { FilterDrillDto } from '@/types/drill/filter-drill.dto';

@ApiTags('Drills')
@ApiBearerAuth()
// Public catalogue (PF: anyone sees the library); a token only adds access + favorites.
@UseGuards(OptionalJwtAuthGuard)
@Controller('drills')
export class DrillController {
  constructor(private readonly drillService: DrillService) {}

  @Get()
  @ApiOperation({
    summary:
      'List drills (animation / video) with pagination, filters and search. Each row carries `isLocked` and `isFavorite`.',
    description:
      'Default page=1, limit=12. `all=true` skips pagination (omits meta). ' +
      'Filter `mediaType=ANIMATION|VIDEO|BOTH` is the animation-vs-video split. ' +
      'Other filters: `ageCategoryId`, `trainingCategoryId`, `isFree`, `unlocked`, `favorited`, `search`. ' +
      'The full `animation` payload is NOT included here — fetch it via GET /drills/:id.',
  })
  findAll(@Req() req: any, @Query() filter: FilterDrillDto) {
    return this.drillService.findAll(req.user?.sub, filter);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get a single drill with its full animation. Locked drills (paid, no subscription) return animation=null and isLocked=true.',
  })
  findOne(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.drillService.findOne(req.user?.sub, id);
  }
}
