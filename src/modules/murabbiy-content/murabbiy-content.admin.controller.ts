import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  CreateMurabbiyContentDto,
  UpdateMurabbiyContentDto,
} from '@/types/murabbiy-content/murabbiy-content.dto';
import { ContentKind, MurabbiyContentService } from './murabbiy-content.service';

const KIND: Record<string, ContentKind> = { 'plan-templates': 'plan', 'season-programs': 'season' };

@ApiTags('Admin - Murabbiy content')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/:type(plan-templates|season-programs)')
export class MurabbiyContentAdminController {
  constructor(private readonly service: MurabbiyContentService) {}

  @Get()
  @ApiOperation({ summary: 'All ready plans / season programmes incl. hidden ones' })
  list(@Param('type') type: string) {
    return this.service.adminList(KIND[type]);
  }

  @Post()
  create(@Param('type') type: string, @Body() dto: CreateMurabbiyContentDto) {
    return this.service.create(KIND[type], dto);
  }

  @Patch(':id')
  update(
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMurabbiyContentDto,
  ) {
    return this.service.update(KIND[type], id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@Param('type') type: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(KIND[type], id);
  }
}
