import { BadRequestException, Body, Controller, HttpCode, HttpStatus, MaxFileSizeValidator, ParseFilePipe, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SendTelegramFileDto } from '@/types/telegram-app/send-telegram-file.dto';
import { TelegramAppService } from './telegram-app.service';

/** Telegram's bot upload limit is 50 MB; coaches send konspekt PDFs, board pictures and videos. */
const MAX_FILE = 45 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'video/mp4', 'video/webm'];

@ApiTags('Telegram Mini App')
@Controller('me/telegram')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TelegramAppController {
  constructor(private readonly service: TelegramAppService) {}

  @Post('send-file')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Send a file to the coach's own chat with the bot (PDF, PNG/JPEG, MP4/WebM, up to 45 MB)" })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, caption: { type: 'string' } }, required: ['file'] } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE } }))
  sendFile(
    @Req() req: any,
    @UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize: MAX_FILE })] })) file: Express.Multer.File,
    @Body() dto: SendTelegramFileDto,
  ) {
    if (!ALLOWED.includes(file.mimetype)) throw new BadRequestException(`Unsupported file type: ${file.mimetype}`);
    return this.service.sendFile(req.user.sub, file, dto.caption);
  }
}
