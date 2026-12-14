/* notif.js - Dropdown notifikasi Temulang.
   Data dari Supabase (view notifikasi_detail). Setiap akun hanya melihat
   notifikasi miliknya sendiri (RLS: auth.uid() = user_id). */

(() => {
  const IKON = {
    penemu_laporan_dibuat: "📝",
    penemu_barang_diambil: "✅",
    penemu_peringatan_kadaluarsa: "⏰",
    penemu_dihapus_kadaluarsa: "🗑️",
    pemilik_laporan_dibuat: "📝",
    pemilik_barang_ditemukan: "🎉",
    pemilik_peringatan_kadaluarsa: "⏰",
    pemilik_dihapus_kadaluarsa: "🗑️",
    klaim_masuk: "🙋",
    klaim_diterima: "🤝",
    klaim_ditolak: "🚫",
    laporan_dikonfirmasi: "✔️"
  };

  let notifs = [];   // baris dari notifikasi_detail

  const wrap = document.getElementById("ntWrap");
  const bell = document.getElementById("ntBell");
  const panel = document.getElementById("ntPanel");
  const badge = document.getElementById("ntBadge");
  const countEl = document.getElementById("ntCount");
  const listEl = document.getElementById("ntList");
  const markAllBtn = document.getElementById("ntMarkAll");
  const gearBtn = document.getElementById("ntGear");
  if (!wrap || !bell || !panel || !listEl) return;

  const unreadTotal = () => notifs.filter((n) => !n.is_dibaca).length;

  /* ===== Helper DOM ===== */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function buildItem(n) {
    const li = el("li", "nt-item" + (n.is_dibaca ? "" : " is-unread"));
    li.tabIndex = 0;
    li.dataset.id = n.id;

    const avatar = el("div", "nt-avatar", IKON[n.tipe_notifikasi] || "🔔");
    avatar.style.background = "#FFE0C2";

    const body = el("div", "nt-body");
    const text = el("p", "nt-text");
    text.append(Object.assign(el("b"), { textContent: n.judul }), " " + n.pesan);
    body.append(text, el("div", "nt-meta", Laporan.waktuRelatif(n.created_at)));

    /* Pengajuan masuk: pemilik laporan memilih Terima / Tolak */
    if (n.tipe_notifikasi === "klaim_masuk") {
      if (n.klaim_status === "menunggu") {
        const actions = el("div", "nt-actions");
        const no = el("button", "nt-btn nt-btn--no", "Tolak");
        const yes = el("button", "nt-btn nt-btn--yes", "Terima");
        no.type = yes.type = "button";
        no.dataset.decision = "no";
        yes.dataset.decision = "yes";
        actions.append(no, yes);
        body.appendChild(actions);
      } else if (n.klaim_status === "diterima") {
        body.appendChild(el("div", "nt-result nt-result--yes", "Pengajuan diterima"));
      } else if (n.klaim_status === "ditolak") {
        body.appendChild(el("div", "nt-result", "Pengajuan ditolak"));
      } else if (n.klaim_status === "selesai") {
        body.appendChild(el("div", "nt-result", "Laporan sudah dikonfirmasi"));
      }
    }

    li.append(avatar, body, el("span", "nt-dot"));

    /* Tombol hapus. Pengajuan yang belum dijawab tidak boleh dihapus (harus Terima / Tolak dulu) */
    const perluDijawab = n.tipe_notifikasi === "klaim_masuk" && n.klaim_status === "menunggu";
    if (!perluDijawab) {
      const del = el("button", "nt-del", "\u00D7");
      del.type = "button";
      del.title = "Hapus notifikasi";
      del.setAttribute("aria-label", "Hapus notifikasi");
      li.appendChild(del);
    }
    return li;
  }

  function render() {
    listEl.textContent = "";
    if (!notifs.length) {
      listEl.appendChild(el("li", "nt-empty", "Belum ada notifikasi."));
    } else {
      notifs.forEach((n) => listEl.appendChild(buildItem(n)));
    }
    const total = unreadTotal();
    countEl.textContent = total;
    countEl.hidden = total === 0;
    badge.textContent = total;
    badge.hidden = total === 0;
    bell.setAttribute("aria-label", total ? "Notifikasi, " + total + " belum dibaca" : "Notifikasi");
  }

  /* ===== Muat dari Supabase ===== */
  async function muat() {
    const { data, error } = await db
      .from("notifikasi_detail")
      .select("id, tipe_notifikasi, judul, pesan, is_dibaca, created_at, tipe_laporan, laporan_id, nama_barang, klaim_id, klaim_status")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      console.error("Gagal memuat notifikasi:", error);
      listEl.textContent = "";
      listEl.appendChild(el("li", "nt-empty", "Notifikasi gagal dimuat: " + error.message));
      return;
    }
    notifs = data;
    render();
  }

  async function tandaiDibaca(ids) {
    if (!ids.length) return;
    notifs.forEach((n) => { if (ids.includes(n.id)) n.is_dibaca = true; });
    render();
    const { error } = await db.from("notifikasi").update({ is_dibaca: true }).in("id", ids);
    if (error) console.error("Gagal menandai notifikasi:", error);
  }

  /* ===== Buka / tutup ===== */
  function openPanel() {
    panel.classList.add("is-open");
    bell.setAttribute("aria-expanded", "true");
    muat();
  }
  function closePanel() {
    panel.classList.remove("is-open");
    bell.setAttribute("aria-expanded", "false");
  }
  const isOpen = () => panel.classList.contains("is-open");

  bell.addEventListener("click", (e) => {
    e.stopPropagation();
    isOpen() ? closePanel() : openPanel();
  });

  document.addEventListener("click", (e) => {
    if (isOpen() && !e.composedPath().includes(wrap)) closePanel();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) {
      closePanel();
      bell.focus();
    }
  });

  /* ===== Interaksi daftar ===== */
  markAllBtn.addEventListener("click", () => {
    tandaiDibaca(notifs.filter((n) => !n.is_dibaca).map((n) => n.id));
  });

  /* Hapus satu notifikasi milik sendiri */
  async function hapusNotif(id) {
    const { data, error } = await db.from("notifikasi").delete().eq("id", id).select("id");
    if (error || !data || !data.length) {
      console.error("Gagal menghapus notifikasi:", error);
      alert("Notifikasi gagal dihapus" + (error ? ": " + error.message : "."));
      return;
    }
    notifs = notifs.filter((x) => x.id !== id);
    render();
  }

  /* Hapus SEMUA notifikasi milik sendiri (tombol gear).
     Pengajuan yang masih menunggu jawaban tidak ikut dihapus (harus Terima / Tolak dulu). */
  async function hapusSemua() {
    if (!notifs.length) return;
    if (!confirm("Hapus semua notifikasi? Tindakan ini tidak bisa dibatalkan.\n(Pengajuan yang belum dijawab tidak akan dihapus.)")) return;
    gearBtn.disabled = true;
    try {
      // cari pengajuan yang masih menunggu (di seluruh data, bukan hanya 30 yang tampil)
      const { data: menunggu, error: errCari } = await db
        .from("notifikasi_detail")
        .select("id")
        .eq("tipe_notifikasi", "klaim_masuk")
        .eq("klaim_status", "menunggu");
      if (errCari) throw errCari;
      const dipertahankan = (menunggu || []).map((x) => x.id);

      let q = db.from("notifikasi").delete();
      q = dipertahankan.length
        ? q.not("id", "in", "(" + dipertahankan.join(",") + ")")
        : q.not("id", "is", null);
      const { error } = await q;
      if (error) throw error;
      await muat();
    } catch (err) {
      console.error("Gagal menghapus semua notifikasi:", err);
      alert("Notifikasi gagal dihapus" + (err && err.message ? ": " + err.message : "."));
    } finally {
      gearBtn.disabled = false;
    }
  }
  if (gearBtn) gearBtn.addEventListener("click", hapusSemua);

  async function bukaNotif(id) {
    const n = notifs.find((x) => x.id === id);
    if (!n) return;
    /* Tandai dibaca dan SIMPAN dulu ke database sebelum pindah halaman,
       supaya titik penanda benar-benar hilang saat kembali. */
    if (!n.is_dibaca) await tandaiDibaca([id]);
    // laporan masih ada -> buka detailnya
    if (n.laporan_id && n.tipe_laporan && n.nama_barang) {
      window.location.href = "detail.html?type=" + n.tipe_laporan + "&id=" + encodeURIComponent(n.laporan_id);
    }
  }

  async function jawabPengajuan(id, terima, tombol) {
    const n = notifs.find((x) => x.id === id);
    if (!n) return;
    if (!n.klaim_id) {
      alert("Data pengajuan tidak ditemukan di notifikasi ini. Muat ulang halaman lalu coba lagi.");
      return;
    }
    tombol.closest(".nt-actions").querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const hasil = await Laporan.jawab(n.klaim_id, terima);
    if (hasil.error) {
      console.error("Gagal menjawab pengajuan:", hasil.error);
      alert("Gagal memproses pengajuan: " + hasil.error);
      await muat();   // tampilkan lagi keadaan terbaru (tombol aktif lagi bila masih menunggu)
      return;
    }
    await tandaiDibaca([id]);
    await muat();   // ambil status terbaru (diterima / ditolak)
  }

  listEl.addEventListener("click", (e) => {
    const item = e.target.closest(".nt-item");
    if (!item) return;
    if (e.target.closest(".nt-del")) {
      hapusNotif(item.dataset.id);
      return;
    }
    const keputusan = e.target.closest("[data-decision]");
    if (keputusan) {
      jawabPengajuan(item.dataset.id, keputusan.dataset.decision === "yes", keputusan);
      return;
    }
    bukaNotif(item.dataset.id);
  });

  listEl.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("nt-item")) {
      e.preventDefault();
      bukaNotif(e.target.dataset.id);
    }
  });

  render();
  muat();
  setInterval(muat, 30000);   // segarkan notifikasi tiap 30 detik
})();
