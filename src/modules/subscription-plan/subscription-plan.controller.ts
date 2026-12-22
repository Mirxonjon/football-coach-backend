import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { Roles } from '@/modules/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '@/modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@/modules/auth/guards/roles.guard';
import { SubscriptionPlanService } from './subscription-plan.service';
import { CreateSubscriptionPlanDto } from '@/types/subscription-plan/create-subscription-plan.dto';
import { UpdateSubscriptionPlanDto } from '@/types/subscription-plan/update-subscription-plan.dto';

@ApiTags('Subscription Plans')
@Controller()
export class SubscriptionPlanController {
  constructor(private readonly planService: SubscriptionPlanService) {}

  @Public()
  @Get('plans')
  findAll() {
    return this.planService.findAllActive();
  }

  @Public()
  @Get('plans/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.planService.findById(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/plans')
  findAllForAdmin() {
    return this.planService.findAll();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('admin/plans')
  create(@Body() dto: CreateSubscriptionPlanDto) {
    return this.planService.create(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('admin/plans/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSubscriptionPlanDto,
  ) {
    return this.planService.update(id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Delete('admin/plans/:id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.planService.softDelete(id);
  }
}
