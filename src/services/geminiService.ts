import { GoogleGenAI } from '@google/genai';

// Initialize the modern SDK
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Define the exact shape of your Supabase logs_processed table
const logSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "A concise title of the system issue." },
    severity: { type: "string", enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
    summary: { type: "string", description: "A 1-2 sentence technical explanation of the root cause." },
    remediation: { type: "string", description: "Suggested steps a DevOps engineer should take to fix the issue." },
    action_code: { type: "string", description: "A machine-readable identifier for automated repair (e.g., RESTART_NGINX). Return 'NONE' if no automated fix is available." }
  },
  required: ["title", "severity", "summary", "remediation", "action_code"]
};

export async function processLogWithGemini(cleanPayload: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `Analyze this sanitized infrastructure log and extract the core issues:\n\n${cleanPayload}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: logSchema,
      temperature: 0.1 // Keep it low for deterministic, factual extraction
    }
  });

  const text = response.text;
  if (!text) {
    throw new Error('Gemini returned an empty response — possible safety filter or API issue');
  }
  return JSON.parse(text);
}
