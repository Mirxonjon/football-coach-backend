import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotificationService } from './notification.service';
import { NotificationDaysDto, NotificationQueryDto } from './dto/notification-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(private service: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications (cursor-paginated)' })
  async list(@Req() req: any, @Query() query: NotificationQueryDto) {
    const userId = req.user.sub as number;
    return this.service.listMy(userId, query);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  async markAllRead(@Req() req: any, @Query() query: NotificationDaysDto) {
    const userId = req.user.sub as number;
    return this.service.markAllRead(userId, query.days);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark single notification as read' })
  async markRead(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    const userId = req.user.sub as number;
    return this.service.markRead(userId, id);
  }
}
