import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { BilimService } from './bilim.service';

@ApiTags('Bilim')
@Controller('bilim')
export class BilimController {
  constructor(private readonly service: BilimService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary:
      'Coaching knowledge reference (tips / age stages / principles / sources) — active rows, one payload.',
  })
  getAll() {
    return this.service.getAll();
  }
}
