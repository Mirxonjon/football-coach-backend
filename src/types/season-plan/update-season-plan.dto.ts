import { PartialType } from '@nestjs/swagger';
import { CreateSeasonPlanDto } from './create-season-plan.dto';

export class UpdateSeasonPlanDto extends PartialType(CreateSeasonPlanDto) {}
