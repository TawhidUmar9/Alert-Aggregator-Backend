import { supabase } from '../config/supabase';
import { processLogWithGemini } from '../services/geminiService';

const PROCESS_INTERVAL_MS = 5000;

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
          const structuredLog = await processLogWithGemini(JSON.stringify(log.raw_payload));
          
          const { error: insertError } = await supabase
            .from('logs_processed')
            .insert([{ ...structuredLog, project_id: log.project_id }]);
            
          if (insertError) {
            console.error('Error inserting processed log:', insertError);
            continue;
          }
          
          await supabase
            .from('logs_pending')
            .delete()
            .eq('id', log.id);
            
        } catch (processError) {
          console.error(`Failed to process log ${log.id}:`, processError);
        }
      }
    } catch (err) {
      console.error('Error in log processor loop:', err);
    }
  }, PROCESS_INTERVAL_MS);
};
