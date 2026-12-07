import { isSupabaseConfigured } from "../lib/supabase";
import { supabaseBackend } from "./supabaseBackend";
import { localBackend } from "./localBackend";

/** Supabase when env vars exist; otherwise a fully working local demo backend. */
export const backend = isSupabaseConfigured ? supabaseBackend : localBackend;
