import { Router } from 'express';
import { z } from 'zod';
import { verifyMobileJWT } from '../middlewares/auth';
import { loadDecryptedSshTargetForUser } from '../services/sshCredentialService';
import { executeRemoteAction } from '../services/sshService';

const router = Router();

const ExecuteActionSchema = z.object({
  action_code: z.string().trim().min(1).max(100),
  project_id: z.string().uuid()
});

router.post('/execute', verifyMobileJWT, async (req, res) => {
  const input = ExecuteActionSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({
      error: 'Invalid request',
      details: input.error.issues.map(issue => ({
        field: issue.path.join('.'),
        message: issue.message
      }))
    });
  }

  try {
    const userId = (req as any).user.id as string;
    const target = await loadDecryptedSshTargetForUser(userId, input.data.project_id);
    const result = await executeRemoteAction(input.data.action_code, target);

    return res.status(200).json({ message: 'Action executed successfully', result });
  } catch (error: any) {
    console.error('Action execution error:', error);
    const status = typeof error?.status === 'number' ? error.status : 500;
    return res.status(status).json({
      error: status === 404 ? error.message : 'Failed to execute action'
    });
  }
});

export default router;
