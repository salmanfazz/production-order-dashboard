declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      user?: { email: string; role: string };
    }
  }
}

export {};
