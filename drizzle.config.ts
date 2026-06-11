import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Default to .env.local; set ENV_FILE=.env.production to target the prod DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.POSTGRES_URL ?? '',
  },
});
