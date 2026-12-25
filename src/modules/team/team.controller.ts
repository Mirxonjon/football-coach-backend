import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { TeamService } from './team.service';
import { PremiumGuard } from '../access/premium.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateTeamDto } from '@/types/team/create-team.dto';
import { UpdateTeamDto } from '@/types/team/update-team.dto';
import {
  CreatePlayerDto,
  UpdatePlayerDto,
  UpsertPlayerEvalDto,
} from '@/types/team/player.dto';
import { SetAttendanceDto } from '@/types/team/set-attendance.dto';

@ApiTags('Teams & Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me')
export class TeamController {
  constructor(private readonly service: TeamService) {}

  // Teams
  @Get('teams')
  @ApiOperation({ summary: 'List my teams.' })
  listTeams(@Req() req: any) {
    return this.service.listTeams(req.user.sub);
  }

  @Get('teams/:id')
  @ApiOperation({ summary: 'Get a team with its players.' })
  getTeam(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.getTeam(req.user.sub, id);
  }

  @Post('teams')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Create a team (optionally with players).' })
  createTeam(@Req() req: any, @Body() dto: CreateTeamDto) {
    return this.service.createTeam(req.user.sub, dto);
  }

  @Patch('teams/:id')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Update a team (name / age category).' })
  updateTeam(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTeamDto,
  ) {
    return this.service.updateTeam(req.user.sub, id, dto);
  }

  @Delete('teams/:id')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Delete a team.' })
  @HttpCode(HttpStatus.NO_CONTENT)
  removeTeam(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.removeTeam(req.user.sub, id);
  }

  // Players
  @Post('teams/:teamId/players')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Add a player to a team.' })
  addPlayer(
    @Req() req: any,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Body() dto: CreatePlayerDto,
  ) {
    return this.service.addPlayer(req.user.sub, teamId, dto);
  }

  @Patch('players/:id')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Update a player.' })
  updatePlayer(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePlayerDto,
  ) {
    return this.service.updatePlayer(req.user.sub, id, dto);
  }

  @Delete('players/:id')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Remove a player.' })
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayer(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.removePlayer(req.user.sub, id);
  }

  // Development evals (Rivojlanish)
  @Get('players/:id/attendance-summary')
  @ApiOperation({ summary: "Player's attendance summary: {total, present}." })
  playerAttendanceSummary(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.playerAttendanceSummary(req.user.sub, id);
  }

  @Get('players/:id/evals')
  @ApiOperation({ summary: "One player's assessments, oldest first." })
  listPlayerEvals(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.service.listPlayerEvals(req.user.sub, id);
  }

  @Put('players/:id/evals')
  @UseGuards(PremiumGuard)
  @ApiOperation({
    summary:
      'Upsert an assessment for one day (tests/marks maps are merged into any existing entry for that date).',
  })
  upsertPlayerEval(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertPlayerEvalDto,
  ) {
    return this.service.upsertPlayerEval(req.user.sub, id, dto);
  }

  @Get('teams/:teamId/evals')
  @ApiOperation({ summary: "All assessments of the team's players." })
  listTeamEvals(
    @Req() req: any,
    @Param('teamId', ParseIntPipe) teamId: number,
  ) {
    return this.service.listTeamEvals(req.user.sub, teamId);
  }

  // Attendance
  @Get('teams/:teamId/attendance')
  @ApiOperation({ summary: 'Get attendance for a team on a given date.' })
  @ApiQuery({ name: 'date', required: true, example: '2026-11-25' })
  getAttendance(
    @Req() req: any,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('date') date: string,
  ) {
    return this.service.getAttendance(req.user.sub, teamId, date);
  }

  @Get('teams/:teamId/attendance-log')
  @ApiOperation({
    summary: 'Attendance log: per-date counts (came/late/absent/excused), newest first.',
  })
  attendanceLog(
    @Req() req: any,
    @Param('teamId', ParseIntPipe) teamId: number,
  ) {
    return this.service.attendanceLog(req.user.sub, teamId);
  }

  @Put('teams/:teamId/attendance')
  @UseGuards(PremiumGuard)
  @ApiOperation({ summary: 'Set attendance for a team on a date.' })
  setAttendance(
    @Req() req: any,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Body() dto: SetAttendanceDto,
  ) {
    return this.service.setAttendance(req.user.sub, teamId, dto);
  }
}
