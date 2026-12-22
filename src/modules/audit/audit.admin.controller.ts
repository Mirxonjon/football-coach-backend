import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListQueryDto } from '@/types/global/dto/list-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Admin - Audit log')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/audit-logs')
export class AuditAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'What admins changed, newest first' })
  async list(@Query() { page = 1, limit = 20 }: ListQueryDto) {
    const take = Math.min(100, limit);
    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        orderBy: { id: 'desc' },
        skip: (page - 1) * take,
        take,
        include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } } },
      }),
      this.prisma.auditLog.count(),
    ]);
    return { data, meta: { page, limit: take, total, totalPages: Math.max(1, Math.ceil(total / take)) } };
  }
}
