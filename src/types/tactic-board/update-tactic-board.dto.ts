import { PartialType } from '@nestjs/swagger';
import { CreateTacticBoardDto } from './create-tactic-board.dto';

export class UpdateTacticBoardDto extends PartialType(CreateTacticBoardDto) {}
