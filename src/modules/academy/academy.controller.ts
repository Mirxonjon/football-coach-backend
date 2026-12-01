import {
  Controller,
  Get,
  Put,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AcademyService } from './academy.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SetMembersDto } from '@/types/academy/set-members.dto';

@ApiTags('Academy')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/academy')
export class AcademyController {
  constructor(private readonly service: AcademyService) {}

  @Get('members')
  @ApiOperation({
    summary: 'List the assistant-coach emails I share my subscription with.',
  })
  listMembers(@Req() req: any) {
    return this.service.listMembers(req.user.sub);
  }

  @Put('members')
  @ApiOperation({
    summary: 'Replace the full list of shared assistant-coach emails.',
  })
  setMembers(@Req() req: any, @Body() dto: SetMembersDto) {
    return this.service.setMembers(req.user.sub, dto);
  }

  @Get('status')
  @ApiOperation({
    summary:
      'My academy status: whether I have paid access, how many I share with, and how many owners share with me.',
  })
  status(@Req() req: any) {
    return this.service.myStatus(req.user.sub);
  }
}
