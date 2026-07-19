import { z } from 'zod';
import { supabase } from '../config/supabase';
import { processLogWithGemini } from '../services/geminiService';

const PROCESS_INTERVAL_MS = 5000;

// Runtime validation schema — acts as a second safety net after Gemini's responseSchema
const AlertSchema = z.object({
  title: z.string().min(1, 'Title cannot be empty'),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']),
  summary: z.string().min(1, 'Summary cannot be empty'),
  remediation: z.string().min(1, 'Remediation cannot be empty'),
  action_code: z.string().min(1, 'Action code cannot be empty')
});

/**
 * Moves a failed log to the Dead Letter Queue (logs_failed) 
 * so a human can review it later.
 */
async function moveToDeadLetterQueue(log: any, errorMessage: string) {
  const { error: dlqError } = await supabase
    .from('logs_failed')
    .insert({
      source_log_id: log.id,
      project_id: log.project_id,
      original_payload: log.raw_payload,
      error_reason: errorMessage,
      attempt_count: log.attempt_count || 0
    });

  if (dlqError) {
    console.error(`Failed to insert log ${log.id} into DLQ:`, dlqError);
  }
}

export const startLogProcessor = () => {
  console.log('Log processor worker started...');
  
  setInterval(async () => {
    try {
      const { data: logs, error } = await supabase
        .from('logs_pending')
        .select('*')
        .limit(10);
        
      if (error) {
        console.error('Error fetching pending logs:', error);
        return;
      }

      if (!logs || logs.length === 0) {
        return;
      }

      for (const log of logs) {
        try {
          // 1. Call Gemini (already constrained by responseSchema)
          const rawResponse = await processLogWithGemini(JSON.stringify(log.raw_payload));
          
          // 2. Validate the AI's output at runtime with Zod
          const validData = AlertSchema.parse(rawResponse);

          // 3. Success path — insert into processed logs
          const { error: insertError } = await supabase
            .from('logs_processed')
            .insert([{
              ...validData,
              source_log_id: log.id,
              project_id: log.project_id
            }]);
            
          if (insertError) {
            throw new Error(`Supabase insert failed: ${insertError.message}`);
          }
          
        } catch (processError: any) {
          console.error(`Processing failed for log ${log.id}:`, processError);

          // 4. Failure path — route to Dead Letter Queue
          const reason = processError instanceof z.ZodError
            ? `Zod validation failed: ${processError.issues.map((e: z.ZodIssue) => `${e.path.join('.')}: ${e.message}`).join(', ')}`
            : processError.message || 'Unknown processing error';

          await moveToDeadLetterQueue(log, reason);
        } finally {
          // 5. Always remove from pending — whether success or failure.
          //    On success: it's in logs_processed. On failure: it's in logs_failed.
          //    Either way, it must leave the queue to prevent infinite retries.
          await supabase
            .from('logs_pending')
            .delete()
            .eq('id', log.id);
        }
      }
    } catch (err) {
      console.error('Error in log processor loop:', err);
    }
  }, PROCESS_INTERVAL_MS);
};
