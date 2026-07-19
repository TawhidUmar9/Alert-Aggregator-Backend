import { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase';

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

export const verifyMobileJWT = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header is missing or invalid' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Access token is missing' });
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }

    (req as any).user = data.user;
    (req as any).accessToken = token;
    next();
  } catch (error) {
    return res.status(500).json({ error: 'Authentication service unavailable' });
  }
};
