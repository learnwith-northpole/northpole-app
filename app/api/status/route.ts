import { config, demoMode, getKeyStatus, listModels } from "@/lib/gemini";

// Reports whether a key is configured, model availability, and key rotation status.
export async function GET() {
  const keys = getKeyStatus();
  if (demoMode()) return Response.json({ demo: true, models: config.models, keys });
  try {
    const available = await listModels();
    const missing = Object.values(config.models).filter((m) => !m.startsWith("local-") && !available.includes(m));
    return Response.json({ demo: false, provider: config.provider, models: config.models, missing, keys });
  } catch (e) {
    return Response.json({ demo: false, models: config.models, error: e instanceof Error ? e.message : String(e), keys });
  }
}

