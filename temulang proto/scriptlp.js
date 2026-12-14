/* Halaman ini hanya untuk pengguna yang sudah login */
if (!Auth.isLoggedIn()) window.location.replace(Auth.PUBLIC_PAGE);

/* ===== STATE =====
   `items` diisi dari Supabase (view laporan_beranda): laporan semua akun.
   Tidak ada lagi data contoh. */
let items = [];
let memuat = true;
let galat = "";
let activeTab = "found";   // "found" = Penemu, "lost" = Pencari
let activeCat = "Semua";
let keyword = "";

/* ===== ELEMEN ===== */
const grid = document.getElementById("itemGrid");
const sectionTitle = document.getElementById("sectionTitle");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");

/* Cegah karakter HTML berbahaya dari input/data */
function esc(text) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(text).replace(/[&<>"']/g, (c) => map[c]);
}

/* ===== MUAT LAPORAN DARI SUPABASE ===== */
async function muatLaporan() {
  try {
    const me = Auth.current();
    items = await Laporan.daftarBeranda(me && me.mahasiswa_id);
    galat = "";
  } catch (err) {
    console.error("Gagal memuat laporan:", err);
    galat = "Laporan gagal dimuat. Coba muat ulang halaman.";
  }
  memuat = false;
  renderItems();
}

/* ===== TAMPILKAN KARTU ===== */
function renderItems() {
  const q = keyword.toLowerCase();

  const result = items.filter((item) => {
    const cocokTab = item.type === activeTab;
    const cocokKategori = activeCat === "Semua" || item.category === activeCat;
    const cocokKata = !q || `${item.name} ${item.place} ${item.category}`.toLowerCase().includes(q);
    return cocokTab && cocokKategori && cocokKata;
  });

  const isFound = activeTab === "found";
  sectionTitle.textContent = isFound ? "Barang yang ditemukan" : "Barang yang dicari";

  if (memuat) {
    grid.innerHTML = '<div class="empty">Memuat laporan…</div>';
    return;
  }
  if (galat) {
    grid.innerHTML = '<div class="empty">' + esc(galat) + "</div>";
    return;
  }
  if (result.length === 0) {
    grid.innerHTML = '<div class="empty">Belum ada laporan</div>';
    return;
  }

  grid.innerHTML = result.map((item) => `
    <article class="card">
      <div class="card__thumb">
        <span class="badge ${isFound ? "" : "badge--lost"}">${isFound ? "Ditemukan" : "Dicari"}</span>
        ${item.foto ? `<img src="${esc(item.foto)}" alt="${esc(item.name)}">` : item.icon}
      </div>
      <div class="card__body">
        <h3>${esc(item.name)}</h3>
        <div class="meta">📍 ${esc(item.place)}</div>
        <div class="meta">🕒 ${esc(item.time)}</div>
        ${item.mine ? "" : `<button class="card__btn" data-id="${esc(item.id)}">
          ${isFound ? "Ini punya saya" : "Saya menemukannya"}
        </button>`}
      </div>
    </article>
  `).join("");
}

/* ===== EVENT: TAB PENEMU / PENCARI ===== */
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    activeTab = btn.dataset.tab;
    renderItems();
  });
});

/* ===== EVENT: CHIP KATEGORI ===== */
document.querySelectorAll(".chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    activeCat = btn.dataset.cat;
    renderItems();
  });
});

/* ===== EVENT: PENCARIAN ===== */
searchForm.addEventListener("submit", (e) => {
  e.preventDefault();               // cegah halaman reload
  keyword = searchInput.value.trim();
  renderItems();
});
searchInput.addEventListener("input", () => {
  keyword = searchInput.value.trim();
  renderItems();
});

/* ===== EVENT: TOMBOL DI KARTU ===== */
grid.addEventListener("click", (e) => {
  /* Buka detail laporan (data diambil dari Supabase oleh detail.js) */
  const btn = e.target.closest(".card__btn");
  if (!btn) return;
  window.location.href = "detail.html?type=" + activeTab + "&id=" + encodeURIComponent(btn.dataset.id);
});

/* ===== EVENT: TOMBOL MEMBUAT LAPORAN ===== */
document.getElementById("fabReport").addEventListener("click", () => {
  openModalLaporan(activeTab);
});

/* Muat ulang saat tab browser kembali dibuka, supaya laporan akun lain ikut muncul */
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) muatLaporan();
});

renderItems();
muatLaporan();
