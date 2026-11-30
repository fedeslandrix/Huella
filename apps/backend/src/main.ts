import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  const rawCorsOrigins = process.env.CORS_ORIGINS?.trim();
  const corsOrigin =
    !rawCorsOrigins || rawCorsOrigins === '*'
      ? true
      : rawCorsOrigins
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);
  app.enableCors({ origin: corsOrigin });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      exceptionFactory: (validationErrors) => {
        const errors = validationErrors.map((err) => ({
          field: err.property,
          message:
            Object.values(err.constraints ?? {})[0] ?? 'Valor inválido',
        }));

        return new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Datos inválidos',
          errors,
        });
      },
    }),
  );

  app.useGlobalFilters(new ProblemDetailsFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Huella API — Grupo 5')
    .setDescription(
      'Contrato REST v1 común entre grupos (14 rutas base) + variante history-routes.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
  });

  await app.listen(process.env.PORT ?? 3001);
}

bootstrap();
