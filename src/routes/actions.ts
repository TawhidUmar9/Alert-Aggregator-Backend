import { Router } from 'express';
import { verifyMobileJWT } from '../middlewares/auth';
import { executeRemoteAction } from '../services/sshService';

const router = Router();

router.post('/execute', verifyMobileJWT, async (req, res) => {
  try {
    const { action_code, target } = req.body;
    
    if (!action_code || !target) {
      return res.status(400).json({ error: 'action_code and target are required' });
    }

    const result = await executeRemoteAction(action_code, target);
    
    res.status(200).json({ message: 'Action executed successfully', result });
  } catch (error) {
    console.error('Action execution error:', error);
    res.status(500).json({ error: 'Failed to execute action' });
  }
});

export default router;
