/* ===== DATA LAPORAN =====
   Diisi dari Supabase (view laporan_publik). Tidak ada lagi data contoh. */
let items = [];
let memuat = true;
let galat = "";

/* ===== STATE ===== */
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
        <button class="card__btn" data-id="${item.id}">
          ${isFound ? "Ini punya saya" : "Saya menemukannya"}
        </button>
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

/* ===== PESAN "HARUS LOGIN" ===== */
let toastTimer;
function tampilkanPesan(teks) {
  const t = document.getElementById("toast");
  t.textContent = teks;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2500);
}

/* Dipanggil sebelum aksi yang butuh login. Mengembalikan true kalau user BELUM login. */
function harusLogin() {
  if (sudahLogin) return false;
  tampilkanPesan("Harus login terlebih dahulu");
  return true;
}

/* ===== EVENT: TOMBOL DI KARTU -> BUKA DETAIL LAPORAN =====
   Data barang yang dipilih dikirim lewat alamat halaman (parameter "data"). */
grid.addEventListener("click", (e) => {
  const btn = e.target.closest(".card__btn");
  if (!btn) return;
  if (harusLogin()) return;          // belum login -> tampilkan pesan, jangan lanjut
  window.location.href = "detail.html?type=" + activeTab + "&id=" + encodeURIComponent(btn.dataset.id);
});

/* ===== EVENT: TOMBOL MEMBUAT LAPORAN ===== */
document.getElementById("fabReport").addEventListener("click", () => {
  if (harusLogin()) return;          // belum login -> tampilkan pesan, jangan lanjut
  // Ganti dengan halaman formulir laporan milikmu, misalnya:
  // window.location.href = "lapor.html";
  alert("Halaman formulir laporan akan dibuka di sini.");
});

/* ===== NAVBAR: BELUM LOGIN / SUDAH LOGIN =====
   Status login dari auth.js. Halaman ini untuk pengunjung yang BELUM login;
   kalau sudah login, langsung diarahkan ke beranda (beranda.html). */
let sudahLogin = Auth.isLoggedIn();
if (sudahLogin) window.location.replace(Auth.LANDING_PAGE);

const btnLogin = document.getElementById("btnLogin");
const userMenu = document.getElementById("userMenu");

function aturNavbar() {
  btnLogin.hidden = sudahLogin;    // belum login -> tombol "Masuk" tampil
  userMenu.hidden = !sudahLogin;
}

/* Ambil laporan aktif dari Supabase, lalu tampilkan */
async function muatLaporan() {
  try {
    items = await Laporan.daftarPublik();
    galat = "";
  } catch (err) {
    console.error("Gagal memuat laporan:", err);
    galat = "Laporan gagal dimuat. Coba muat ulang halaman.";
  }
  memuat = false;
  renderItems();
}

renderItems();
aturNavbar();
muatLaporan();