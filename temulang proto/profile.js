const $ = (id) => document.getElementById(id);

// Halaman ini hanya untuk pengguna yang sudah login
const user = Auth.current();
if (!user) {
  Auth.requireLogin(); // arahkan ke halaman Masuk
} else {
  initProfile(user);
}

function initProfile(user) {
  const bellBtn = $("bellBtn");
  const bellMenu = $("bellMenu");
  const toastEl = $("toast");

  /* ---------- Toast ---------- */
  let toastTimer;
  function showToast(message, type = "") {
    toastEl.textContent = message;
    toastEl.className = "toast show " + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  /* ---------- Tampilkan data pengguna ---------- */
  function getInitials(name) {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();
  }

  $("nameText").textContent = user.nama;
  $("emailText").textContent = user.email;
  $("notifText").textContent = user.notif || "-";
  $("nimText").textContent = user.nim;
  $("roleText").textContent = "Mahasiswa";
  $("miniAvatar").textContent = getInitials(user.nama);
  $("miniAvatar").title = user.nama;

  /* ---------- Keluar ---------- */
  Auth.bindLogout($("logoutBtn"));

  /* ---------- Tombol kembali ---------- */
  $("backBtn").addEventListener("click", () => {
    if (history.length > 1) history.back();
    else window.location.href = Auth.LANDING_PAGE;
  });

  /* ---------- Salin NIM ---------- */
  $("copyNim").addEventListener("click", async () => {
    const nim = $("nimText").textContent.trim();
    try {
      await navigator.clipboard.writeText(nim);
      showToast("NIM berhasil disalin.", "success");
    } catch (e) {
      const temp = document.createElement("textarea");
      temp.value = nim;
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand("copy");
        showToast("NIM berhasil disalin.", "success");
      } catch (err) {
        showToast("Gagal menyalin NIM.");
      }
      temp.remove();
    }
  });

  /* ---------- Laporan Saya (laporan milik akun ini) ---------- */
  const listEl = $("myReports");

  function esc(t) {
    return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  let laporanSaya = [];

  function renderLaporanSaya() {
    if (!laporanSaya.length) {
      listEl.innerHTML = '<p class="my-reports__empty">Belum ada laporan</p>';
      return;
    }
    listEl.innerHTML = laporanSaya.map((it) => {
      const found = it.type === "found";
      const sisa = Laporan.sisaWaktu(it.expired_at);
      const sisaTag = sisa
        ? `<span class="report-row__exp ${sisa.warn ? "report-row__exp--warn" : ""}">⏰ ${esc(sisa.teks)}</span>`
        : "";
      const thumb = it.foto ? `<img src="${esc(it.foto)}" alt="">` : it.icon;
      const info = `
        <div class="report-row__thumb">${thumb}</div>
        <div class="report-row__info">
          <div class="report-row__name">${esc(it.name)}</div>
          <div class="report-row__meta">
            <span class="report-row__tag ${found ? "" : "report-row__tag--lost"}">${found ? "Ditemukan" : "Dicari"}</span>
            📍 ${esc(it.place)} · ${esc(it.time)}
            ${sisaTag}
          </div>
        </div>`;
      if (it.selesai) {
        return `<div class="report-row report-row--done">${info}<span class="report-row__done">✓ Laporan telah dikonfirmasi</span></div>`;
      }
      return `<div class="report-row">${info}<button type="button" class="report-row__btn" data-type="${it.type}" data-id="${esc(it.id)}">Konfirmasi</button></div>`;
    }).join("");
  }

  async function muatLaporanSaya() {
    try {
      laporanSaya = await Laporan.laporanSaya(user.mahasiswa_id);
    } catch (err) {
      console.error("Gagal memuat laporan:", err);
      listEl.innerHTML = '<p class="my-reports__empty">Laporan gagal dimuat. Coba muat ulang halaman.</p>';
      return;
    }
    renderLaporanSaya();
  }

  listEl.addEventListener("click", async (e) => {
    const btn = e.target.closest(".report-row__btn");
    if (!btn) return;
    const it = laporanSaya.find((x) => x.id === btn.dataset.id && x.type === btn.dataset.type);
    if (!it) return;
    if (!confirm('Konfirmasi laporan "' + it.name + '"?\n\nLaporan akan otomatis dihapus.')) return;

    btn.disabled = true;
    btn.textContent = "Memproses…";
    try {
      await Laporan.konfirmasiSelesai(it);
      it.selesai = true;          // tampilkan tulisan "Laporan telah dikonfirmasi"
      renderLaporanSaya();
      showToast("Laporan telah dikonfirmasi.", "success");
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.textContent = "Konfirmasi";
      showToast("Gagal mengonfirmasi: " + err.message);
    }
  });

  muatLaporanSaya();

  /* ---------- Dropdown notifikasi ---------- */
  function closeBell() {
    bellMenu.hidden = true;
    bellBtn.setAttribute("aria-expanded", "false");
  }

  bellBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = bellMenu.hidden;
    bellMenu.hidden = !willOpen;
    bellBtn.setAttribute("aria-expanded", String(willOpen));
  });

  document.addEventListener("click", (e) => {
    if (!bellMenu.hidden && !bellMenu.contains(e.target)) closeBell();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeBell();
  });
}