import rateLimit from 'express-rate-limit';

/**
 * Limits failed sign-ins for one account, whichever network they come from. The per-network limits are lower;
 * this one stops guessing spread over many networks, and is high enough not to lock people out by accident.
 */
export const accountLimit = (max = 50) => rateLimit({
  windowMs: 15 * 60 * 1000, limit: max, skipSuccessfulRequests: true, standardHeaders: false, legacyHeaders: false,
  keyGenerator: (req) => String(req.body?.email || '').trim().toLowerCase().slice(0, 200),
  message: { message: 'Too many failed sign-in attempts for this account. Please wait 15 minutes and try again.' },
});
