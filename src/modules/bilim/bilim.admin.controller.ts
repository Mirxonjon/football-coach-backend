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
import { BilimService } from './bilim.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  CreateBilimPrincipleDto,
  CreateBilimSourceDto,
  CreateBilimStageDto,
  CreateCoachingTipDto,
  UpdateBilimPrincipleDto,
  UpdateBilimSourceDto,
  UpdateBilimStageDto,
  UpdateCoachingTipDto,
} from '@/types/bilim/bilim.dto';

@ApiTags('Admin - Bilim')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/bilim')
export class BilimAdminController {
  constructor(private readonly service: BilimService) {}

  @Get()
  @ApiOperation({ summary: 'All Bilim content incl. inactive rows.' })
  all() {
    return this.service.adminAll();
  }

  // Tips
  @Post('tips')
  createTip(@Body() dto: CreateCoachingTipDto) {
    return this.service.createTip(dto);
  }

  @Patch('tips/:id')
  updateTip(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCoachingTipDto) {
    return this.service.updateTip(id, dto);
  }

  @Delete('tips/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeTip(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeTip(id);
  }

  // Stages
  @Post('stages')
  createStage(@Body() dto: CreateBilimStageDto) {
    return this.service.createStage(dto);
  }

  @Patch('stages/:id')
  updateStage(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateBilimStageDto) {
    return this.service.updateStage(id, dto);
  }

  @Delete('stages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeStage(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeStage(id);
  }

  // Principles
  @Post('principles')
  createPrinciple(@Body() dto: CreateBilimPrincipleDto) {
    return this.service.createPrinciple(dto);
  }

  @Patch('principles/:id')
  updatePrinciple(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBilimPrincipleDto,
  ) {
    return this.service.updatePrinciple(id, dto);
  }

  @Delete('principles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePrinciple(@Param('id', ParseIntPipe) id: number) {
    return this.service.removePrinciple(id);
  }

  // Sources
  @Post('sources')
  createSource(@Body() dto: CreateBilimSourceDto) {
    return this.service.createSource(dto);
  }

  @Patch('sources/:id')
  updateSource(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateBilimSourceDto) {
    return this.service.updateSource(id, dto);
  }

  @Delete('sources/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeSource(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeSource(id);
  }
}
