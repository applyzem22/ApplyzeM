export default async () => {
  const url = process.env.SUPABASE_URL || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || "";
  return new Response(JSON.stringify({
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    authAvailable: Boolean(url && anonKey),
    aiAvailable: Boolean(process.env.OPENAI_API_KEY),
    aiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini"
  }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
};
