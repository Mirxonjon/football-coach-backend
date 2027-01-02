import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, MaxFileSizeValidator, ParseFilePipe, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { TelegramConnectDto, TelegramStopDto } from '@/types/telegram-app/telegram-connect.dto';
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

  @Get()
  @ApiOperation({ summary: 'Does the bot write to this coach' })
  status(@Req() req: any) {
    return this.service.status(req.user.sub);
  }

  @Post('connect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'One-time code (15 minutes) for the link that connects this account to Telegram' })
  connect(@Req() req: any) {
    return this.service.connect(req.user.sub);
  }

  @Delete()
  @ApiOperation({ summary: "Stop the bot's messages to this coach" })
  off(@Req() req: any) {
    return this.service.off(req.user.sub);
  }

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

/** The same in Telegram. Public: the coach may not be signed in there, Telegram's signature is checked instead. */
@ApiTags('Telegram Mini App')
@Controller('telegram')
export class TelegramConnectController {
  constructor(private readonly service: TelegramAppService) {}

  @Public()
  @Post('page')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The account behind the one-time code' })
  page(@Body() dto: TelegramConnectDto) {
    return this.service.connectPage(dto);
  }

  @Public()
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The coach agrees: links the account and turns the messages on' })
  accept(@Body() dto: TelegramConnectDto) {
    return this.service.connectAccept(dto);
  }

  @Public()
  @Post('stop')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Stop the bot's messages to this Telegram user" })
  stop(@Body() dto: TelegramStopDto) {
    return this.service.stop(dto);
  }

  /** Called by Telegram only: it sends the secret that setWebhook gave it. */
  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  update(@Headers('x-telegram-bot-api-secret-token') secret: unknown, @Body() body: any) {
    return this.service.update(secret, body);
  }
}
