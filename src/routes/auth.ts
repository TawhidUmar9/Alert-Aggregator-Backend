import { Router } from 'express';
import { z } from 'zod';
import { createSupabaseAuthClient, supabase } from '../config/supabase';
import { verifyMobileJWT } from '../middlewares/auth';

const router = Router();

const RegisterSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  full_name: z.string().trim().min(1).max(100)
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});

const RefreshSchema = z.object({
  refresh_token: z.string().min(1)
});

const validationError = (error: z.ZodError) => ({
  error: 'Invalid request',
  details: error.issues.map(issue => ({
    field: issue.path.join('.'),
    message: issue.message
  }))
});

const getProfile = async (userId: string) => {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url, created_at, updated_at')
    .eq('id', userId)
    .single();

  if (error) {
    console.error(`Failed to load profile for user ${userId}:`, error.message);
    return null;
  }

  return data;
};

const sessionResponse = (session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in: number;
  token_type: string;
}) => ({
  access_token: session.access_token,
  refresh_token: session.refresh_token,
  expires_at: session.expires_at,
  expires_in: session.expires_in,
  token_type: session.token_type
});

router.post('/register', async (req, res) => {
  const input = RegisterSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json(validationError(input.error));
  }

  const authClient = createSupabaseAuthClient();
  const { data, error } = await authClient.auth.signUp({
    email: input.data.email,
    password: input.data.password,
    options: {
      data: { full_name: input.data.full_name }
    }
  });

  if (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }

  if (!data.user) {
    return res.status(500).json({ error: 'Registration did not create a user' });
  }

  const profile = await getProfile(data.user.id);

  return res.status(201).json({
    message: data.session
      ? 'Registration successful'
      : 'Registration successful. Check your email to confirm your account.',
    user: data.user,
    profile,
    session: data.session ? sessionResponse(data.session) : null
  });
});

router.post('/login', async (req, res) => {
  const input = LoginSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json(validationError(input.error));
  }

  const authClient = createSupabaseAuthClient();
  const { data, error } = await authClient.auth.signInWithPassword(input.data);

  if (error || !data.session || !data.user) {
    return res.status(401).json({ error: error?.message || 'Login failed' });
  }

  return res.status(200).json({
    user: data.user,
    profile: await getProfile(data.user.id),
    session: sessionResponse(data.session)
  });
});

router.post('/refresh', async (req, res) => {
  const input = RefreshSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json(validationError(input.error));
  }

  const authClient = createSupabaseAuthClient();
  const { data, error } = await authClient.auth.refreshSession({
    refresh_token: input.data.refresh_token
  });

  if (error || !data.session || !data.user) {
    return res.status(401).json({ error: error?.message || 'Invalid refresh token' });
  }

  return res.status(200).json({
    user: data.user,
    profile: await getProfile(data.user.id),
    session: sessionResponse(data.session)
  });
});

router.post('/logout', verifyMobileJWT, async (req, res) => {
  const accessToken = (req as any).accessToken as string;
  const { error } = await supabase.auth.admin.signOut(accessToken, 'global');

  if (error) {
    return res.status(500).json({ error: 'Failed to revoke session' });
  }

  return res.status(204).send();
});

export default router;
