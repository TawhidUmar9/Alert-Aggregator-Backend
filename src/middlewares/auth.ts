import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret';

export const verifyProjectToken = async (req: Request, res: Response, next: NextFunction) => {
  const projectToken = req.headers['x-project-token'];

  if (!projectToken) {
    return res.status(401).json({ error: 'X-Project-Token is missing' });
  }

  try {
    const { data: project, error } = await supabase
      .from('projects')
      .select('id')
      .eq('project_token', projectToken)
      .single();

    if (error || !project) {
      return res.status(403).json({ error: 'Invalid X-Project-Token' });
    }

    (req as any).project_id = project.id;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error during authentication' });
  }
};

export const verifyMobileJWT = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header is missing or invalid' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    (req as any).user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid or expired JWT' });
  }
};
