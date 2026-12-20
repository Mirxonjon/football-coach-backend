import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MurabbiySyncService } from './murabbiy-sync.service';
import { SyncPushDto } from '@/types/murabbiy-sync/murabbiy-sync.dto';

@ApiTags('Murabbiy sync')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/murabbiy')
export class MurabbiySyncController {
  constructor(private readonly service: MurabbiySyncService) {}

  @Get('snapshot')
  @ApiOperation({ summary: "All of the coach's Murabbiy data as PF sync rows (kind, id, data, updated_at)." })
  snapshot(@Req() req: any) {
    return this.service.snapshot(req.user.sub);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Name, photo and counters for the profile card on the home page.' })
  summary(@Req() req: any) {
    return this.service.summary(req.user.sub);
  }

  @Post('push')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply PF sync rows in one transaction (all or nothing).' })
  push(@Req() req: any, @Body() dto: SyncPushDto) {
    return this.service.push(req.user.sub, dto.rows);
  }
}
