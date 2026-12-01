import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Req,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DrillService } from './drill.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FilterDrillDto } from '@/types/drill/filter-drill.dto';

@ApiTags('Drill Favorites')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/drills')
export class DrillFavoriteController {
  constructor(private readonly drillService: DrillService) {}

  @Get('favorites')
  @ApiOperation({ summary: 'List my favorite drills (same shape as GET /drills).' })
  listFavorites(@Req() req: any, @Query() filter: FilterDrillDto) {
    return this.drillService.listFavorites(req.user.sub, filter);
  }

  @Post(':id/favorite')
  @ApiOperation({ summary: 'Add a drill to my favorites (idempotent).' })
  addFavorite(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.drillService.addFavorite(req.user.sub, id);
  }

  @Delete(':id/favorite')
  @ApiOperation({ summary: 'Remove a drill from my favorites (idempotent).' })
  @HttpCode(HttpStatus.OK)
  removeFavorite(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.drillService.removeFavorite(req.user.sub, id);
  }
}
