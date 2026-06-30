import { Router } from 'express';
import { verifyProjectToken } from '../middlewares/auth';
import { sanitizePayload } from '../middlewares/sanitize';
import { supabase } from '../config/supabase';

const router = Router();

router.post('/', verifyProjectToken, sanitizePayload, async (req, res) => {
  try {
    const rawData = req.body;
    
    const { error } = await supabase
      .from('logs_pending')
      .insert([{ project_id: (req as any).project_id, raw_payload: rawData, created_at: new Date() }]);

    if (error) {
      console.error('Error inserting log:', error);
      return res.status(500).json({ error: 'Failed to ingest log' });
    }

    res.status(202).json({ message: 'Log accepted for processing' });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
