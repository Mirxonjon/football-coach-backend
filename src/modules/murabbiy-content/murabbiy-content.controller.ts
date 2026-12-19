import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { MurabbiyContentService } from './murabbiy-content.service';

// Public like the PF app: anyone sees the list; a token decides which items are open.
@ApiTags('Murabbiy content')
@UseGuards(OptionalJwtAuthGuard)
@Controller()
export class MurabbiyContentController {
  constructor(private readonly service: MurabbiyContentService) {}

  @Get('plan-templates')
  @ApiOperation({ summary: 'PF ready plans (Tayyor rejalar). Locked ones carry only card fields.' })
  plans(@Req() req: any) {
    return this.service.list('plan', req.user?.sub);
  }

  @Get('season-programs')
  @ApiOperation({ summary: 'PF season programmes. Locked ones carry only card fields.' })
  seasons(@Req() req: any) {
    return this.service.list('season', req.user?.sub);
  }
}
