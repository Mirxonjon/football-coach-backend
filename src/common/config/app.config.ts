import { registerAs } from '@nestjs/config';
import * as process from 'process';
import * as dotenv from 'dotenv';
dotenv.config();

export const CONFIG_APP_TOKEN = process.env.CONFIG_APP_TOKEN || 'app';
export const CONFIG_R2_TOKEN = 'r2';
export const CONFIG_OPENAI_TOKEN = 'openai';

export const appConfig = registerAs(
  CONFIG_APP_TOKEN,
  (): AppConfig => ({
    host: process.env.APP_HOST || '0.0.0.0',
    port: parseInt(process.env.APP_PORT) || 3000,
    cors_domains: process.env.CORS_DOMAINS || '*',
  })
);

export const r2Config = registerAs(
  CONFIG_R2_TOKEN,
  (): R2Config => ({
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    endpoint: process.env.R2_ENDPOINT || '',
    region: process.env.R2_REGION || 'auto',
    bucketName: process.env.R2_BUCKET_NAME || 'football-coach',
    publicUrl:
      process.env.R2_PUBLIC_URL ||
      `${process.env.R2_ENDPOINT || ''}/${process.env.R2_BUCKET_NAME || 'football-coach'}`,
  }),
);

export const openAIConfig = registerAs(
  CONFIG_OPENAI_TOKEN,
  (): OpenAIConfig => ({
    apiKey: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
  })
);

export type OpenAIConfig = {
  apiKey: string;
  model: string;
};
export type AppConfig = {
  host: string;
  port: number;
  cors_domains: string;
};

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  region: string;
  bucketName: string;
  publicUrl: string;
};

export const ValidatorConfig = {
  transform: true,
  stopAtFirstError: true,
  whitelist: true,
  transformOptions: {
    enableImplicitConversion: true, // 🔥 SHART
  },
};
