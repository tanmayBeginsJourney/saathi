import { app } from '../server/app.js';

export const config = { maxDuration: 30 };
export const POST = (request: Request) => app.fetch(request);
