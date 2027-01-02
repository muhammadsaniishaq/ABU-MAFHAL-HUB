import { serve } from "std/http/server.ts";
import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Strict allowlist: ONLY signup availability fields on public.profiles are permitted.
const ALLOWED_FIELDS = new Set(["username", "email", "phone"]);

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const body = await req.json().catch(() => ({}));
    const field = String(body?.field || "").trim().toLowerCase();
    const rawValue = String(body?.value || "").trim();

    if (!ALLOWED_FIELDS.has(field) || !rawValue || rawValue.length > 120) {
      return new Response(
        JSON.stringify({ error: "Invalid availability check parameters" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    // Hardcode table to public.profiles and ignore any caller-supplied table/filters
    let query = supabaseClient.from("profiles").select("id").limit(1);

    if (field === "username") {
      const cleanUser = rawValue.toLowerCase().replace(/[^a-z0-9_]/g, "");
      if (cleanUser.length < 3 || cleanUser.length > 32) {
        return new Response(
          JSON.stringify({ available: false, error: "Invalid username format" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
        );
      }
      query = query.ilike("username", cleanUser);
    } else if (field === "email") {
      const cleanEmail = rawValue.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return new Response(
          JSON.stringify({ available: false, error: "Invalid email format" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
        );
      }
      query = query.ilike("email", cleanEmail);
    } else if (field === "phone") {
      const digitsOnly = rawValue.replace(/\D/g, "");
      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        return new Response(
          JSON.stringify({ available: false, error: "Invalid phone format" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
        );
      }
      const last10 = digitsOnly.slice(-10);
      query = query.ilike("phone", `%${last10}`);
    }

    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error("[check-availability] Query error:", error.message);
      return new Response(
        JSON.stringify({ error: "Unable to verify availability" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const isAvailable = !data;

    let suggestions: string[] = [];
    if (!isAvailable && field === "username") {
      const cleanBase = rawValue.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18);
      const suffix = Math.floor(100 + Math.random() * 900);
      const year = new Date().getFullYear();
      suggestions = [`${cleanBase}${suffix}`, `${cleanBase}${year}`, `real${cleanBase}`];
    }

    return new Response(
      JSON.stringify({ available: isAvailable, suggestions }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: "Unable to process request" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});
