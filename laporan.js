/* laporan.js - fungsi bersama untuk laporan (butuh supabase.js dimuat lebih dulu).
   Semua laporan disimpan di Supabase (tabel penemu / pencari / foto), BUKAN di
   localStorage, sehingga setiap laporan terikat ke akun yang membuatnya. */
const Laporan = {
  BUCKET: "item-photos",
  ICON: { Dompet: "👛", Elektronik: "📱", Kunci: "🔑", Tas: "🎒", Dokumen: "🪪", Lainnya: "📦" },

  fotoUrl(path) {
    return db.storage.from(Laporan.BUCKET).getPublicUrl(path).data.publicUrl;
  },

  /* "2 jam lalu", "Kemarin", dst. dari waktu pembuatan laporan */
  waktuRelatif(iso) {
    const menit = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (menit < 1) return "Baru saja";
    if (menit < 60) return menit + " menit lalu";
    const jam = Math.floor(menit / 60);
    if (jam < 24) return jam + " jam lalu";
    const hari = Math.floor(jam / 24);
    if (hari === 1) return "Kemarin";
    if (hari < 7) return hari + " hari lalu";
    return Math.floor(hari / 7) + " minggu lalu";
  },

  /* Sisa waktu sebelum laporan kadaluarsa (batas 5 hari). Dipakai di halaman Profil.
     warn = true bila sisa <= 2 hari (sama dengan notifikasi peringatan dari database). */
  sisaWaktu(expiredAt) {
    if (!expiredAt) return null;
    const ms = new Date(expiredAt).getTime() - Date.now();
    if (ms <= 0) return { teks: "Kadaluarsa", warn: true };
    const jam = Math.ceil(ms / 3600000);
    const teks = jam >= 24 ? "Sisa " + Math.ceil(jam / 24) + " hari" : "Sisa " + jam + " jam";
    return { teks, warn: ms <= 2 * 86400000 };
  },

  /* Baris dari view (laporan_publik / laporan_beranda) -> objek untuk kartu */
  keItem(row, userId) {
    return {
      type: row.type,                       // "found" | "lost"
      id: row.id,
      user_id: row.user_id || null,
      name: row.name,
      category: row.category,
      icon: Laporan.ICON[row.category] || "📦",
      place: row.place,
      time: Laporan.waktuRelatif(row.created_at),
      expired_at: row.expired_at || null,
      foto: (row.foto && row.foto.length) ? Laporan.fotoUrl(row.foto[0]) : "",
      mine: !!userId && row.user_id === userId,
    };
  },

  /* Untuk pengunjung yang belum login (halaman depan) */
  async daftarPublik() {
    const { data, error } = await db.from("laporan_publik").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((r) => Laporan.keItem(r, null));
  },

  /* Untuk user yang sudah login: laporan SEMUA akun (milik sendiri ditandai mine) */
  async daftarBeranda(userId) {
    const { data, error } = await db.from("laporan_beranda").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((r) => Laporan.keItem(r, userId));
  },

  /* Hapus laporan milik sendiri (RLS menolak kalau bukan pemiliknya) */
  async hapus(item) {
    const tabel = item.type === "found" ? "penemu" : "pencari";
    const kolom = item.type === "found" ? "penemu_id" : "pencari_id";

    const { data: fotos } = await db.from("foto").select("storage_path").eq(kolom, item.id);
    if (fotos && fotos.length) {
      await db.storage.from(Laporan.BUCKET).remove(fotos.map((f) => f.storage_path));
    }
    const { error } = await db.from(tabel).delete().eq("id", item.id);
    if (error) throw error;
  },

  /* ---------- Pengajuan konfirmasi (akun lain -> pemilik laporan) ---------- */

  /* Terjemahkan error dari fungsi database menjadi pesan yang ramah */
  pesanError(error) {
    const m = (error && error.message) || "";
    if (/SUDAH_DIAJUKAN/.test(m)) return "Kamu sudah mengajukan konfirmasi untuk laporan ini.";
    if (/LAPORAN_SENDIRI/.test(m)) return "Ini laporan milikmu sendiri.";
    if (/LAPORAN_TIDAK_AKTIF/.test(m)) return "Laporan ini sudah tidak aktif.";
    if (/LAPORAN_TIDAK_ADA|LAPORAN_TIDAK_DITEMUKAN/.test(m)) return "Laporan tidak ditemukan (mungkin sudah dihapus).";
    if (/SUDAH_DIJAWAB/.test(m)) return "Pengajuan ini sudah kamu jawab.";
    if (/KLAIM_TIDAK_DITEMUKAN/.test(m)) return "Pengajuan tidak ditemukan.";
    if (/BELUM_LOGIN/.test(m)) return "Silakan login dulu.";
    return m || "Terjadi kesalahan.";
  },

  /* Akun lain menekan "Konfirmasi" di detail laporan -> pemilik dapat notifikasi */
  async ajukan(type, id) {
    const { error } = await db.rpc("ajukan_konfirmasi", { p_tipe: type, p_id: id });
    return error ? { error: Laporan.pesanError(error) } : { ok: true };
  },

  /* Status pengajuan milik akun ini untuk satu laporan (null bila belum pernah) */
  async statusPengajuan(laporanId, userId) {
    const { data } = await db.from("klaim").select("status")
      .eq("laporan_id", laporanId).eq("pengaju_id", userId).maybeSingle();
    return data ? data.status : null;
  },

  /* Pemilik menjawab pengajuan: terima = true / false */
  async jawab(klaimId, terima) {
    const { data, error } = await db.rpc("jawab_klaim", { p_klaim_id: klaimId, p_terima: terima });
    return error ? { error: Laporan.pesanError(error) } : { ok: true, status: data };
  },

  /* ---------- Laporan milik sendiri (halaman Profil) ---------- */
  async laporanSaya(userId) {
    const { data, error } = await db.from("laporan_beranda").select("*")
      .eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((r) => Laporan.keItem(r, userId));
  },

  /* Pemilik menekan "Konfirmasi": laporan dihapus otomatis oleh database */
  async konfirmasiSelesai(item) {
    const kolom = item.type === "found" ? "penemu_id" : "pencari_id";
    const { data: fotos } = await db.from("foto").select("storage_path").eq(kolom, item.id);

    const { error } = await db.rpc("konfirmasi_laporan", { p_tipe: item.type, p_id: item.id });
    if (error) throw new Error(Laporan.pesanError(error));

    // laporan sudah terhapus -> bersihkan file fotonya di Storage
    if (fotos && fotos.length) {
      await db.storage.from(Laporan.BUCKET).remove(fotos.map((f) => f.storage_path));
    }
  },
};
