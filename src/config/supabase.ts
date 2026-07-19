import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY must be configured');
}

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
};

// Service-role client for trusted database and admin operations only.
export const supabase = createClient(supabaseUrl, supabaseServiceKey, authOptions);

// Auth calls get an isolated client so concurrent requests never share session state.
export const createSupabaseAuthClient = () =>
  createClient(supabaseUrl, supabaseServiceKey, authOptions);
