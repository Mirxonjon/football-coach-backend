import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DrillService } from './drill.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateDrillDto } from '@/types/drill/create-drill.dto';
import { UpdateDrillDto } from '@/types/drill/update-drill.dto';
import { AdminFilterDrillDto } from '@/types/drill/filter-drill.dto';

@ApiTags('Admin - Drills')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/drills')
export class DrillAdminController {
  constructor(private readonly drillService: DrillService) {}

  @Get()
  @ApiOperation({ summary: 'Drills incl. hidden ones, full payload; search by title or PF key, paginated unless all=true' })
  list(@Query() filter: AdminFilterDrillDto) {
    return this.drillService.adminList(filter);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One drill incl. hidden (admin editor)' })
  one(@Param('id', ParseIntPipe) id: number) {
    return this.drillService.adminOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create drill' })
  create(@Body() dto: CreateDrillDto) {
    return this.drillService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update drill' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDrillDto) {
    return this.drillService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete drill' })
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.drillService.remove(id);
  }
}
