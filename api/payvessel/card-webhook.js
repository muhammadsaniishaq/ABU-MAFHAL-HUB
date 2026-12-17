export const config = {
  runtime: 'edge',
};

export default async function handler(req) {
  try {
    const supabaseWebhookUrl = 'https://uagcxrtdqttayulvgpwg.supabase.co/functions/v1/payment-webhook';

    const headers = new Headers();
    headers.set('Content-Type', 'application/json');

    for (const [key, value] of req.headers.entries()) {
      const lowerKey = key.toLowerCase();
      if (lowerKey !== 'host' && lowerKey !== 'content-length') {
        headers.set(key, value);
      }
    }

    if (!headers.has('authorization')) {
      const anonKey =
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVhZ2N4cnRkcXR0YXl1bHZncHdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg2Mzc3OTIsImV4cCI6MjA4NDIxMzc5Mn0.7AzXKou9G3tHFIduDL5TQ3fkski6P9CBGdlqfi_pMI8';
      headers.set('authorization', `Bearer ${anonKey}`);
    }

    const rawBody = req.method !== 'GET' && req.method !== 'HEAD' ? await req.text() : undefined;

    const response = await fetch(supabaseWebhookUrl, {
      method: req.method || 'POST',
      headers,
      body: rawBody,
    });

    const responseText = await response.text();
    return new Response(responseText, {
      status: response.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Card Webhook Proxy Error:', error);
    return new Response(JSON.stringify({ error: 'Internal Proxy Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
