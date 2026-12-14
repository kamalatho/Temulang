/* supabase.js - koneksi ke Supabase (dibuat sekali, dipakai semua halaman).
   Isi dua nilai di bawah dari: Supabase Dashboard > Project Settings > API
   (Project URL dan anon / publishable key). Jangan pernah memakai service_role key di sini. */
const SUPABASE_URL = "https://kwuqceglqhhcsnddaviv.supabase.co";
const SUPABASE_KEY = "sb_publishable_647q7Ih4ynRZgrSHpdzERA_Gk5SXAGo";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
