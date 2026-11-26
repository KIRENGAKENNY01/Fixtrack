import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const DURATION_PATTERN = /^\d+(ms|s|m|h|d)$/;

const DEFAULTS = {
  NODE_ENV: NodeEnvironment.Development,
  PORT: 3000,
  JWT_ACCESS_TOKEN_EXPIRATION: '15m',
  JWT_REFRESH_TOKEN_EXPIRATION: '7d',
  BCRYPT_SALT_ROUNDS: 12,
} as const;

/**
 * Shape of the environment the application is allowed to start with.
 * Validated once by ConfigModule, so any provider can use `getOrThrow`
 * without repeating null checks.
 */
export class EnvironmentVariables {
  @IsOptional()
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @MinLength(1, { message: 'DATABASE_URL is required' })
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters long' })
  JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  @Matches(DURATION_PATTERN, {
    message: 'JWT_ACCESS_TOKEN_EXPIRATION must look like 900s, 15m, 12h or 7d',
  })
  JWT_ACCESS_TOKEN_EXPIRATION = '15m';

  @IsString()
  @MinLength(32, { message: 'JWT_REFRESH_SECRET must be at least 32 characters long' })
  JWT_REFRESH_SECRET!: string;

  @IsOptional()
  @IsString()
  @Matches(DURATION_PATTERN, {
    message: 'JWT_REFRESH_TOKEN_EXPIRATION must look like 900s, 15m, 12h or 7d',
  })
  JWT_REFRESH_TOKEN_EXPIRATION = '7d';

  @IsOptional()
  @IsInt()
  @Min(4)
  @Max(15)
  BCRYPT_SALT_ROUNDS = 12;

  @IsOptional()
  @IsUrl({ require_tld: false })
  FRONTEND_URL?: string;

  @IsOptional()
  @IsString()
  OBSERVE_APP_KEY?: string;

  @IsOptional()
  @IsString()
  OBSERVE_APP_SECRET?: string;
}

/**
 * Configuration sources are `process.env`-shaped maps whose values are all
 * strings. Numbers are converted here, with defaults applied before
 * validation, so a bad value produces one clear startup error.
 */
export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const provided = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== undefined && value !== ''),
  );

  const merged = {
    ...DEFAULTS,
    ...provided,
    ...(provided.PORT === undefined ? {} : { PORT: Number(provided.PORT) }),
    ...(provided.BCRYPT_SALT_ROUNDS === undefined
      ? {}
      : { BCRYPT_SALT_ROUNDS: Number(provided.BCRYPT_SALT_ROUNDS) }),
  };

  const validated = plainToInstance(EnvironmentVariables, merged);
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors
      .flatMap((error) => Object.values(error.constraints ?? {}))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return validated;
}
