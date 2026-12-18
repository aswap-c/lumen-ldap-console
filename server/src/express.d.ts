import type { SessionData } from './types.js';

declare global {
  namespace Express {
    interface Request {
      session?: SessionData;
    }
  }
}

export {};
