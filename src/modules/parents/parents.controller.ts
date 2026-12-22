import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { ParentAcceptDto, ParentInviteDto, ParentLeaveDto, ParentPageDto, ParentSendDto } from '@/types/parents/parents.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ParentsService } from './parents.service';

@ApiTags('Parents in Telegram')
@Controller('me/parents')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ParentsController {
  constructor(private readonly service: ParentsService) {}

  @Get()
  @ApiOperation({ summary: "Parents linked to the coach's players" })
  list(@Req() req: any) {
    return this.service.list(req.user.sub);
  }

  @Post('invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Code of the link for a player's parents (Premium)" })
  invite(@Req() req: any, @Body() dto: ParentInviteDto) {
    return this.service.invite(req.user.sub, dto.player);
  }

  @Post('send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Show (dry) or send messages about players to their parents (Premium)' })
  send(@Req() req: any, @Body() dto: ParentSendDto) {
    return this.service.send(req.user.sub, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: "Unlink a parent from the coach's player" })
  remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(req.user.sub, id);
  }
}

/** The parent's page in Telegram. Public: the parent has no account, Telegram's signature is checked instead. */
@ApiTags('Parents in Telegram')
@Controller('parent')
export class ParentPageController {
  constructor(private readonly service: ParentsService) {}

  @Public()
  @Post('page')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The invitation behind the code and the children this parent follows' })
  page(@Body() dto: ParentPageDto) {
    return this.service.page(dto);
  }

  @Public()
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The parent agrees to get messages about the child' })
  accept(@Body() dto: ParentAcceptDto) {
    return this.service.accept(dto);
  }

  @Public()
  @Post('leave')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The parent withdraws the consent: the link is deleted' })
  leave(@Body() dto: ParentLeaveDto) {
    return this.service.leave(dto);
  }
}
