import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { TacticBoardService } from './tactic-board.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateTacticBoardDto } from '@/types/tactic-board/create-tactic-board.dto';
import { UpdateTacticBoardDto } from '@/types/tactic-board/update-tactic-board.dto';

@ApiTags('Tactic Boards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/tactic-boards')
export class TacticBoardController {
  constructor(private readonly tacticBoardService: TacticBoardService) {}

  @Get()
  @ApiOperation({ summary: "List my saved tactic boards (newest first)." })
  list(@Req() req: any) {
    return this.tacticBoardService.list(req.user.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one of my tactic boards with its full data.' })
  get(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tacticBoardService.get(req.user.sub, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a tactic board.' })
  create(@Req() req: any, @Body() dto: CreateTacticBoardDto) {
    return this.tacticBoardService.create(req.user.sub, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a tactic board (title and/or data).' })
  update(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTacticBoardDto,
  ) {
    return this.tacticBoardService.update(req.user.sub, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a tactic board.' })
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.tacticBoardService.remove(req.user.sub, id);
  }
}
