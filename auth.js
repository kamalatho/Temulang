/* auth.js - login & pendaftaran memakai Supabase (butuh supabase.js dimuat lebih dulu).
   Data mahasiswa yang sedang login disimpan sebentar di localStorage (cache) supaya
   halaman bisa membacanya langsung lewat Auth.current() / Auth.isLoggedIn(). */
const Auth = {
  PUBLIC_PAGE: "index.html",
  LOGIN_PAGE: "login.html",
  LANDING_PAGE: "beranda.html",
  KEY: "temulang_user",

  /* ---------- cache data mahasiswa ---------- */
  current() {
    try { return JSON.parse(localStorage.getItem(Auth.KEY)); } catch (e) { return null; }
  },
  isLoggedIn() { return !!Auth.current(); },
  _simpan(m) { try { localStorage.setItem(Auth.KEY, JSON.stringify(m)); } catch (e) {} },
  _hapus() { try { localStorage.removeItem(Auth.KEY); } catch (e) {} },

  /* ---------- daftar ----------
     Mengembalikan { ok: true, perluKonfirmasi } atau { error: "pesan" } */
  async register({ nama, nim, email, password }) {
    const { data: sudahAda } = await db.rpc("email_dari_nim", { p_nim: nim });
    if (sudahAda) return { error: "NIM ini sudah terdaftar. Silakan masuk." };

    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { nama, nim } },   // dibaca trigger untuk mengisi tabel mahasiswa
    });
    if (error) {
      if (/already registered/i.test(error.message)) return { error: "Email ini sudah terdaftar. Silakan masuk." };
      return { error: "Pendaftaran gagal: " + error.message };
    }
    const perluKonfirmasi = !data.session;       // true bila "Confirm email" aktif di Supabase
    if (data.session) await db.auth.signOut();    // user masuk manual lewat halaman login
    return { ok: true, perluKonfirmasi };
  },

  /* ---------- masuk (identifier = NIM atau email) ----------
     Mengembalikan { ok: true } atau { error: "pesan" } */
  async login(identifier, password) {
    let email = identifier.trim();
    if (!email.includes("@")) {
      const { data } = await db.rpc("email_dari_nim", { p_nim: email });
      if (!data) return { error: "NIM belum terdaftar. Silakan daftar dulu." };
      email = data;
    }
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      if (/confirm/i.test(error.message)) return { error: "Email belum dikonfirmasi. Cek kotak masuk emailmu." };
      return { error: "Akun tidak ditemukan atau kata sandi salah. Belum punya akun? Daftar dulu." };
    }
    const { data: m, error: errM } = await db.from("mahasiswa").select("mahasiswa_id, nama, nim, email, fakultas, prodi, angkatan, notif, created_at").eq("mahasiswa_id", data.user.id).single();
    if (errM || !m) {
      await db.auth.signOut();
      console.error("Gagal membaca tabel mahasiswa:", errM);
      return { error: "Data mahasiswa tidak dapat dibaca: " + (errM ? errM.message : "baris tidak ditemukan") };
    }
    Auth._simpan(m);
    return { ok: true };
  },

  async logout() {
    try { await db.auth.signOut(); } catch (e) {}
    Auth._hapus();
    window.location.href = Auth.LOGIN_PAGE;
  },

  requireLogin() { window.location.href = Auth.LOGIN_PAGE; },
  bindLogout(btn) { btn.addEventListener("click", () => Auth.logout()); },
};

/* Cek sesi sungguhan di Supabase. Kalau sesi sudah habis, cache dihapus
   dan halaman yang butuh login dialihkan ke halaman masuk. */
(async () => {
  if (!Auth.current()) return;
  try {
    const { data } = await db.auth.getSession();
    if (data.session) return;
  } catch (e) { return; }
  Auth._hapus();
  const halaman = location.pathname.split("/").pop();
  if (!["index.html", "login.html", "regis.html", ""].includes(halaman)) {
    window.location.replace(Auth.LOGIN_PAGE);
  }
})();