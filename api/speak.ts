// Vercel function for Saathi's voice. The same Hono app runs under server/index.ts for Docker and local use.
import { app } from '../server/app.js';

export const config = { maxDuration: 30 };
export const POST = (request: Request) => app.fetch(request);
