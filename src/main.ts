// Load .env and build DATABASE_URL from DB_* parts BEFORE Prisma/Nest imports
import * as dotenv from 'dotenv';
dotenv.config();
(function buildDatabaseUrl() {
  const host = process.env.DB_HOST;
  const port = process.env.DB_PORT;
  const user = process.env.DB_USERNAME;
  const pass = process.env.DB_PASSWORD;
  const db = process.env.DATABASE;
  if (host && port && user && pass && db) {
    const encUser = encodeURIComponent(user);
    const encPass = encodeURIComponent(pass);
    process.env.DATABASE_URL = `postgresql://${encUser}:${encPass}@${host}:${port}/${db}?schema=public`;
  }
})();

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { useContainer } from 'class-validator';
import { ValidationPipe } from '@nestjs/common';
import {
  AppConfig,
  CONFIG_APP_TOKEN,
  ValidatorConfig,
} from './common/config/app.config';
import { ConfigService } from '@nestjs/config';
import * as bodyParser from 'body-parser';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AllExceptionFilter } from './common/filter/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind the reverse proxy: take the visitor's address from it, but only when the proxy is on a private network.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  const configService = app.get(ConfigService);
  const appConfig = configService.get<AppConfig>(CONFIG_APP_TOKEN);
  // CORS_DOMAINS vergul bilan ajratilgan ro'yxat bo'lishi mumkin. Uni massivga
  // bo'lish SHART: xom satr uzatilsa, brauzer
  // `Access-Control-Allow-Origin: http://a,http://b` ni yaroqsiz deb rad etadi
  // va barcha so'rovlar bloklanadi. Massiv berilsa, cors mos originni o'zi
  // tanlab, bitta qiymat qaytaradi.
  const rawCors: string = appConfig.cors_domains ?? '*';
  const corsOrigin: string | string[] =
    rawCors.trim() === '*'
      ? '*'
      : rawCors
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  // On deploy the server gets SIGTERM: finish the running requests (a payment may be one of them) first.
  app.enableShutdownHooks();

  app.setGlobalPrefix('v1');
  app.use(bodyParser.json({ limit: '10mb' }));
  app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));
  app.useGlobalFilters(new AllExceptionFilter());
  app.use(helmet());
  app.useGlobalInterceptors(new ResponseInterceptor());
  /* CORS */
  app.enableCors({
    origin: corsOrigin,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    preflightContinue: false,
    optionsSuccessStatus: 204,
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe(ValidatorConfig));

  /* SWAGGER */
  const swaggerConfig = new DocumentBuilder()
    .setTitle('FuelPay Backend Api')
    .setDescription('REST API documentation for FuelPay Backend')
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();
  const platformDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, platformDocument);

  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  await app.listen(appConfig.port, appConfig.host).then(() => {
    console.log(`API: http://${appConfig.host}:${appConfig.port}`);
    console.log(`DOCS: http://${appConfig.host}:${appConfig.port}/docs`);
    console.log(`CORS ORIGIN: [${corsOrigin}]`);
  });
  return true;
}
bootstrap();
