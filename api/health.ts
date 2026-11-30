import { app } from '../server/app.js';

export const GET = (request: Request) => app.fetch(request);
