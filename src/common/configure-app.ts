import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';  // to get environment variables

/**
 * App-wide HTTP setup. Kept out of `main.ts` so end-to-end tests exercise the
 * same pipes and CORS policy as the running application.
 */
export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const frontendUrl = configService.get<string>('FRONTEND_URL');

  // Only the configured web client may call the API from a browser; with no
  // FRONTEND_URL set, no cross-origin browser request is allowed.
  app.enableCors({ origin: frontendUrl ? [frontendUrl] : false, credentials: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.enableShutdownHooks();
}
