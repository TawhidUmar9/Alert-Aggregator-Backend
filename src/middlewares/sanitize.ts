import { Request, Response, NextFunction } from 'express';

const patterns = [
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, // Email
  /(password|secret|token|key)["\s:=]+["']?[a-zA-Z0-9\-_]+["']?/gi, // Passwords/Tokens
  /\b(?:\d{4}[ -]?){3}\d{4}\b/g, // Credit cards
  /\b\d{3}[-.]?\d{2}[-.]?\d{4}\b/g // SSN
];

export const sanitizePayload = (req: Request, res: Response, next: NextFunction) => {
  try {
    let payloadStr = JSON.stringify(req.body);
    
    patterns.forEach(pattern => {
      payloadStr = payloadStr.replace(pattern, '[REDACTED]');
    });

    req.body = JSON.parse(payloadStr);
    next();
  } catch (error) {
    console.error('Sanitization error:', error);
    res.status(400).json({ error: 'Invalid JSON payload' });
  }
};
