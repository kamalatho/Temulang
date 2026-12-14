/* chat.js - Chat Temulang (ikon di sebelah lonceng notifikasi).
   Aturan:
   - Percakapan = pengajuan yang sudah DITERIMA pelapor (tabel klaim, status 'diterima').
   - Pesan tersimpan di tabel pesan; hanya dua pihak dalam pengajuan itu yang bisa membaca.
   - Saat pelapor menekan Konfirmasi di Profil (atau laporan kadaluarsa), pengajuan
     ditutup dan riwayat chat dihapus oleh database. Ruang chat yang sedang terbuka
     otomatis ditutup dengan pemberitahuan. */

(() => {
  const wrap = document.getElementById("chWrap");
  const btn = document.getElementById("chBtn");
  const panel = document.getElementById("chPanel");
  const badge = document.getElementById("chBadge");
  const listView = document.getElementById("chListView");
  const listEl = document.getElementById("chList");
  const listNote = document.getElementById("chListNote");
  const roomView = document.getElementById("chRoomView");
  const backBtn = document.getElementById("chBack");
  const roomTitle = document.getElementById("chRoomTitle");
  const roomSub = document.getElementById("chRoomSub");
  const msgsEl = document.getElementById("chMsgs");
  const noteEl = document.getElementById("chNote");
  const form = document.getElementById("chForm");
  const input = document.getElementById("chInput");
  const sendBtn = document.getElementById("chSend");
  if (!wrap || !btn || !panel || !listEl || !msgsEl || !form) return;

  let me = null;          // id akun yang login
  let daftar = [];        // baris dari view chat_percakapan
  let aktif = null;       // percakapan yang sedang dibuka
  let ids = new Set();    // id pesan yang sudah tampil (hindari dobel)
  let timerRoom = null;

  const isOpen = () => panel.classList.contains("is-open");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  const jam = (iso) =>
    new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  /* ===== DAFTAR PERCAKAPAN ===== */
  async function muatDaftar() {
    const { data, error } = await db
      .from("chat_percakapan")
      .select("*")
      .order("waktu_terakhir", { ascending: false });
    if (error) {
      console.error("Gagal memuat chat:", error);
      return;
    }
    daftar = data || [];
    const total = daftar.reduce((a, r) => a + (r.belum_dibaca || 0), 0);
    badge.textContent = total > 99 ? "99+" : String(total);
    badge.hidden = total === 0;
    if (!aktif) renderDaftar();
  }

  function renderDaftar() {
    listEl.textContent = "";
    if (daftar.length === 0) {
      listEl.appendChild(el("li", "ch-empty",
        "Belum ada chat. Chat aktif setelah pemilik laporan menekan Terima pada notifikasi."));
      return;
    }
    daftar.forEach((r) => {
      const li = el("li", "ch-item" + (r.belum_dibaca > 0 ? " is-unread" : ""));
      li.tabIndex = 0;
      const nama = r.lawan_nama || "Pengguna";
      const avatar = el("div", "ch-avatar", nama.trim().charAt(0).toUpperCase() || "?");
      const body = el("div", "ch-body");
      const baris1 = el("div", "ch-row");
      baris1.append(el("b", "ch-name", nama), el("span", "ch-time", Laporan.waktuRelatif(r.waktu_terakhir)));
      body.append(
        baris1,
        el("div", "ch-barang", "Laporan: " + r.nama_barang),
        el("div", "ch-last", r.pesan_terakhir || "Belum ada pesan, mulai percakapan.")
      );
      li.append(avatar, body);
      if (r.belum_dibaca > 0) li.appendChild(el("span", "ch-count", String(r.belum_dibaca)));
      li.addEventListener("click", () => bukaRoom(r));
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") bukaRoom(r); });
      listEl.appendChild(li);
    });
  }

  function tampilCatatanDaftar(teks) {
    listNote.textContent = teks || "";
    listNote.hidden = !teks;
  }
  function tampilCatatanRoom(teks) {
    noteEl.textContent = teks || "";
    noteEl.hidden = !teks;
  }

  /* ===== RUANG CHAT ===== */
  async function bukaRoom(r) {
    aktif = r;
    ids = new Set();
    msgsEl.textContent = "";
    tampilCatatanRoom("");
    tampilCatatanDaftar("");
    roomTitle.textContent = r.lawan_nama || "Pengguna";
    roomSub.textContent = "Laporan: " + r.nama_barang;
    listView.hidden = true;
    roomView.hidden = false;
    await muatPesan();
    mulaiPollRoom();
    input.focus();
  }

  async function keDaftar(catatan) {
    aktif = null;
    berhentiPollRoom();
    roomView.hidden = true;
    listView.hidden = false;
    tampilCatatanDaftar(catatan || "");
    await muatDaftar();
    renderDaftar();
  }

  async function muatPesan() {
    if (!aktif) return;
    const kid = aktif.klaim_id;
    const { data, error } = await db
      .from("pesan")
      .select("id, pengirim_id, isi, created_at, dibaca")
      .eq("klaim_id", kid)
      .order("created_at", { ascending: true });
    if (error) {
      console.error("Gagal memuat pesan:", error);
      return;
    }
    if (!aktif || aktif.klaim_id !== kid) return;
    tambahPesan(data || []);
    if ((data || []).some((m) => m.pengirim_id !== me && !m.dibaca)) await tandaiDibaca();
  }

  function tambahPesan(arr) {
    const dekatBawah = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80;
    let dariSaya = false;
    arr.forEach((m) => {
      if (ids.has(m.id)) return;
      ids.add(m.id);
      const mine = m.pengirim_id === me;
      if (mine) dariSaya = true;
      const bubble = el("div", "ch-bubble " + (mine ? "ch-bubble--me" : "ch-bubble--them"));
      bubble.append(el("div", "ch-text", m.isi), el("div", "ch-stamp", jam(m.created_at)));
      msgsEl.appendChild(bubble);
    });
    if (dekatBawah || dariSaya || ids.size === arr.length) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  async function tandaiDibaca() {
    if (!aktif || !isOpen()) return;
    const { error } = await db
      .from("pesan")
      .update({ dibaca: true })
      .eq("klaim_id", aktif.klaim_id)
      .neq("pengirim_id", me)
      .eq("dibaca", false);
    if (error) console.error("Gagal menandai dibaca:", error);
    else muatDaftar();
  }

  /* Cek berkala saat ruang chat terbuka: pesan baru, dan apakah chat masih aktif */
  async function tickRoom() {
    if (!aktif || !isOpen()) return;
    await muatDaftar();
    if (!aktif) return;
    if (!daftar.some((r) => r.klaim_id === aktif.klaim_id)) {
      await keDaftar("Chat telah berakhir karena pelapor sudah mengonfirmasi laporan. Riwayat chat dihapus.");
      return;
    }
    await muatPesan();
  }
  function mulaiPollRoom() {
    berhentiPollRoom();
    timerRoom = setInterval(tickRoom, 4000);
  }
  function berhentiPollRoom() {
    if (timerRoom) clearInterval(timerRoom);
    timerRoom = null;
  }

  /* ===== KIRIM PESAN ===== */
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const isi = input.value.trim();
    if (!isi || !aktif) return;
    sendBtn.disabled = true;
    const { data, error } = await db
      .from("pesan")
      .insert({ klaim_id: aktif.klaim_id, pengirim_id: me, isi })
      .select("id, pengirim_id, isi, created_at, dibaca")
      .single();
    sendBtn.disabled = false;
    if (error) {
      console.error("Gagal mengirim pesan:", error);
      tampilCatatanRoom("Pesan gagal dikirim. Chat hanya aktif selama laporan belum dikonfirmasi pelapor.");
      await tickRoom();
      return;
    }
    tampilCatatanRoom("");
    input.value = "";
    tambahPesan([data]);
    muatDaftar();
  });

  backBtn.addEventListener("click", () => keDaftar(""));

  /* ===== BUKA / TUTUP PANEL ===== */
  function openPanel() {
    panel.classList.add("is-open");
    btn.setAttribute("aria-expanded", "true");
    if (aktif) { tickRoom(); mulaiPollRoom(); }
    else muatDaftar();
  }
  function closePanel() {
    panel.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
    berhentiPollRoom();
  }
  btn.addEventListener("click", () => (isOpen() ? closePanel() : openPanel()));
  document.addEventListener("click", (e) => {
    if (isOpen() && !e.composedPath().includes(wrap)) closePanel();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) closePanel();
  });

  /* ===== REALTIME (opsional; tanpa ini polling tetap menjaga chat berjalan) ===== */
  function mulaiRealtime() {
    try {
      db.channel("temulang-pesan")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "pesan" }, (payload) => {
          const m = payload.new;
          if (aktif && m.klaim_id === aktif.klaim_id && isOpen()) {
            tambahPesan([m]);
            if (m.pengirim_id !== me) tandaiDibaca();
          } else {
            muatDaftar();
          }
        })
        .subscribe();
    } catch (err) {
      console.warn("Realtime chat tidak aktif, memakai polling:", err);
    }
  }

  /* ===== MULAI ===== */
  (async () => {
    const { data } = await db.auth.getSession();
    me = data.session ? data.session.user.id : null;
    if (!me) return;
    await muatDaftar();
    mulaiRealtime();
    setInterval(() => { if (!aktif || !isOpen()) muatDaftar(); }, 20000);
  })();
})();
