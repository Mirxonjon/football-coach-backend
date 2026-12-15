import { Body, Controller, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Response } from 'express';
import { ClickCallbackService } from './click-callback.service';

/**
 * Click server-to-server callback'lari. Ochiq (JWT yo'q) — himoya md5 imzo
 * tekshiruvi orqali (click-callback.service).
 *
 * Click kabinetiga yoziladigan URL'lar:
 *   Prepare URL:  https://api.coaching-center.uz/v1/click/prepare
 *   Complete URL: https://api.coaching-center.uz/v1/click/complete
 * Bitta umumiy URL so'ralsa (action bo'yicha ajratadi):
 *                 https://api.coaching-center.uz/v1/click/callback
 *
 * Javob @Res() bilan to'g'ridan-to'g'ri yuboriladi — ResponseInterceptor
 * konverti Click formatini buzmasligi uchun.
 */
@ApiExcludeController()
@Controller('click')
export class ClickCallbackController {
  constructor(private readonly service: ClickCallbackService) {}

  @Post('prepare')
  @HttpCode(HttpStatus.OK)
  async prepare(@Body() body: any, @Res() res: Response) {
    try {
      res.json(await this.service.prepare(body));
    } catch {
      res.json({ error: -8, error_note: 'Error in request' });
    }
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  async complete(@Body() body: any, @Res() res: Response) {
    try {
      res.json(await this.service.complete(body));
    } catch {
      res.json({ error: -8, error_note: 'Error in request' });
    }
  }

  /** Umumiy URL: action=0 → prepare, action=1 → complete. */
  @Post('callback')
  @HttpCode(HttpStatus.OK)
  async callback(@Body() body: any, @Res() res: Response) {
    try {
      const action = parseInt(String(body?.action ?? ''), 10);
      if (action === 0) return res.json(await this.service.prepare(body));
      if (action === 1) return res.json(await this.service.complete(body));
      res.json({ error: -3, error_note: 'Action not found' });
    } catch {
      res.json({ error: -8, error_note: 'Error in request' });
    }
  }
}
