-- ============================================================================
-- ABU MAFHAL SUB: PROFESSIONAL IN-APP IVR VOICE CALL CENTER
-- Tables: call_center_agents, voice_calls
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.call_center_agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('agent', 'admin')),
    departments TEXT[] NOT NULL DEFAULT ARRAY['data', 'airtime', 'nin', 'bvn', 'cac', 'wallet'],
    languages TEXT[] NOT NULL DEFAULT ARRAY['en', 'ha'],
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'busy', 'offline')),
    priority INTEGER NOT NULL DEFAULT 1,
    last_seen TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS public.voice_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    caller_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    caller_name TEXT NOT NULL DEFAULT 'Customer',
    caller_phone TEXT DEFAULT '',
    department TEXT NOT NULL DEFAULT 'general',
    language TEXT NOT NULL DEFAULT 'en',
    assigned_agent_id UUID REFERENCES public.call_center_agents(id) ON DELETE SET NULL,
    assigned_agent_user_id UUID,
    assigned_agent_name TEXT DEFAULT '',
    attempted_agent_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    room_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ivr' CHECK (status IN ('ivr', 'ringing', 'connected', 'missed_apology', 'ended', 'callback_requested')),
    ivr_path JSONB NOT NULL DEFAULT '[]'::JSONB,
    ring_started_at TIMESTAMPTZ,
    connected_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    end_reason TEXT DEFAULT '',
    callback_note TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for fast ACD routing and live queue lookups
CREATE INDEX IF NOT EXISTS idx_call_center_agents_status ON public.call_center_agents(status, priority);
CREATE INDEX IF NOT EXISTS idx_voice_calls_status ON public.voice_calls(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_voice_calls_caller ON public.voice_calls(caller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_voice_calls_agent ON public.voice_calls(assigned_agent_user_id, status);

-- Enable Row Level Security
ALTER TABLE public.call_center_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_calls ENABLE ROW LEVEL SECURITY;

-- Policies for call_center_agents
DROP POLICY IF EXISTS "Anyone authenticated can view available agents" ON public.call_center_agents;
CREATE POLICY "Anyone authenticated can view available agents"
    ON public.call_center_agents FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Admins and agents can manage own status" ON public.call_center_agents;
CREATE POLICY "Admins and agents can manage own status"
    ON public.call_center_agents FOR ALL
    TO authenticated
    USING (
        auth.uid() = user_id
        OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role::text IN ('admin', 'super_admin', 'owner'))
    );

-- Policies for voice_calls
DROP POLICY IF EXISTS "Callers and agents can view relevant calls" ON public.voice_calls;
CREATE POLICY "Callers and agents can view relevant calls"
    ON public.voice_calls FOR SELECT
    TO authenticated
    USING (
        auth.uid() = caller_id
        OR auth.uid() = assigned_agent_user_id
        OR EXISTS (SELECT 1 FROM public.call_center_agents WHERE user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role::text IN ('admin', 'super_admin', 'owner'))
    );

DROP POLICY IF EXISTS "Callers can create own calls" ON public.voice_calls;
CREATE POLICY "Callers can create own calls"
    ON public.voice_calls FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = caller_id);

DROP POLICY IF EXISTS "Callers and agents can update calls" ON public.voice_calls;
CREATE POLICY "Callers and agents can update calls"
    ON public.voice_calls FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = caller_id
        OR auth.uid() = assigned_agent_user_id
        OR EXISTS (SELECT 1 FROM public.call_center_agents WHERE user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role::text IN ('admin', 'super_admin', 'owner'))
    );

-- Enable Realtime on voice_calls and call_center_agents
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'voice_calls'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.voice_calls;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'call_center_agents'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.call_center_agents;
    END IF;
END $$;
