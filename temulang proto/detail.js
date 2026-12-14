/* detail.js – halaman detail laporan.
   Dibuka dari beranda lewat alamat: detail.html?type=found|lost&id=<uuid>
   Datanya diambil dari Supabase (view laporan_detail). */

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const $ = (id) => document.getElementById(id);

function formatTanggal(date) {
  return date.getDate() + " " + BULAN[date.getMonth()] + " " + date.getFullYear();
}
function inisial(nama) {
  return String(nama || "?").trim().split(/\s+/).slice(0, 2).map((k) => k[0]).join("").toUpperCase();
}
function buatEl(tag, kelas, teks) {
  const e = document.createElement(tag);
  if (kelas) e.className = kelas;
  if (teks) e.textContent = teks;
  return e;
}

/* ===== FOTO BARANG (satu foto per laporan) ===== */
function isiFoto(item) {
  const foto = Array.isArray(item.foto) ? item.foto[0] : item.foto;
  const kata = item.name.split(" ")[0].toUpperCase();
  const photo = $("photo");
  photo.innerHTML = "";

  if (foto) {
    const img = buatEl("img");
    img.src = foto;
    img.alt = item.name;
    photo.appendChild(img);
  } else {
    const box = buatEl("div");
    box.appendChild(buatEl("div", "photo__icon", item.icon));
    box.appendChild(buatEl("div", "photo__label", "(FOTO " + kata + ")"));
    photo.appendChild(box);
  }
}

/* Teks status yang mudah dibaca dari nilai status di database */
const LABEL_STATUS = {
  dicari: "Dicari", ditemukan: "Sudah ditemukan",
  tersedia: "Tersedia", diverifikasi: "Diverifikasi",
  menunggu_serah_terima: "Menunggu serah terima", sudah_diambil: "Sudah diambil",
  kadaluarsa: "Kadaluarsa"
};

/* ===== ISI SEMUA DETAIL ===== */
function isiDetail(row) {
  const found = row.type === "found";
  const item = {
    type: row.type,
    name: row.name,
    category: row.category,
    icon: Laporan.ICON[row.category] || "📦",
    place: row.place,
    foto: (row.foto || []).map(Laporan.fotoUrl)
  };
  const dibuat = new Date(row.created_at);
  const kadaluarsa = new Date(row.expired_at);
  const sudahKadaluarsa = kadaluarsa.getTime() <= Date.now();
  const hari = Math.round((kadaluarsa - dibuat) / 86400000);

  document.title = item.name + " – Temulang";
  $("crumbNama").textContent = item.name;
  $("tagJenis").textContent = found ? "Laporan Temuan" : "Laporan Kehilangan";
  $("tagStatus").textContent = "Status: " + (sudahKadaluarsa ? "Kadaluarsa" : (LABEL_STATUS[row.status] || row.status));
  $("nama").textContent = item.name;

  $("fKategori").textContent = item.category;
  $("lblLokasi").textContent = found ? "Lokasi Temuan" : "Lokasi Kehilangan";
  $("fLokasi").textContent = item.place;

  $("fTanggal").textContent = formatTanggal(dibuat);
  $("fKadaluarsa").textContent = formatTanggal(kadaluarsa) + " (" + hari + " Hari Sejak Dilaporkan)";

  $("fDeskripsi").textContent = row.description || "-";

  $("rAvatar").textContent = inisial(row.pelapor_nama);
  $("rNama").textContent = row.pelapor_nama || "Pengguna";
  $("rSub").textContent = (row.pelapor_prodi || "Mahasiswa") + " · " + (found ? "Penemu Barang" : "Pemilik Barang");

  $("noteText").textContent = found
    ? "Pastikan bukti kepemilikan seperti foto lama, ciri khas, atau ukiran sudah siap diunggah saat mengajukan klaim."
    : "Pastikan kamu benar-benar menemukan barang ini dan siap menjelaskan kondisi serta lokasi penemuannya.";

  isiFoto(item);

  /* Tombol Konfirmasi: tidak ditampilkan di laporan milik sendiri */
  const btn = $("btnKonfirmasi");
  const me = Auth.current();
  if (me && row.user_id === me.mahasiswa_id) {
    btn.hidden = true;
    $("noteText").textContent = "Ini laporan milikmu. Kamu bisa mengonfirmasi laporan ini lewat halaman Profil bila sudah selesai.";
    return;
  }
  /* Teks tombol sesuai status pengajuan milik akun ini */
  const TEKS = {
    menunggu: "Konfirmasi terkirim · menunggu pelapor",
    diterima: "Pengajuan diterima · lanjutkan lewat chat",
    ditolak: "Pengajuan ditolak oleh pelapor",
    selesai: "Laporan sudah dikonfirmasi"
  };
  function kunciTombol(status) {
    btn.disabled = true;
    btn.textContent = TEKS[status] || TEKS.menunggu;
  }

  // sudah pernah mengajukan? (mis. halaman dibuka ulang)
  if (me) {
    Laporan.statusPengajuan(row.id, me.mahasiswa_id).then((st) => { if (st) kunciTombol(st); });
  }

  btn.addEventListener("click", async () => {
    const aksi = found
      ? "mengklaim barang ini sebagai milikmu"
      : "mengonfirmasi bahwa kamu menemukan barang ini";
    if (!confirm("Yakin ingin " + aksi + "?\n\nPelapor akan menerima notifikasi bahwa kamu ingin menghubunginya.")) return;

    btn.disabled = true;
    const hasil = await Laporan.ajukan(row.type, row.id);
    if (hasil.error) {
      if (/sudah mengajukan/.test(hasil.error)) { kunciTombol("menunggu"); return; }
      btn.disabled = false;
      alert(hasil.error);
      return;
    }
    kunciTombol("menunggu");
  });
}

/* ===== PROFIL USER DI NAVBAR (dari akun yang sedang login) ===== */
function isiNavbarUser() {
  const u = Auth.current();
  if (!u) return;   // belum login: biarkan data contoh di HTML
  $("uAvatar").textContent = inisial(u.nama);
  $("uNama").textContent = u.nama;
  $("uSub").textContent = "Mahasiswa · " + u.nim;
}
isiNavbarUser();

/* ===== MULAI ===== */
async function mulai() {
  if (!Auth.isLoggedIn()) { window.location.replace(Auth.LOGIN_PAGE); return; }

  const q = new URLSearchParams(window.location.search);
  const type = q.get("type");
  const id = q.get("id");
  if (!id || (type !== "found" && type !== "lost")) {
    $("notFound").hidden = false;
    return;
  }

  const { data, error } = await db.from("laporan_detail").select("*").eq("type", type).eq("id", id).maybeSingle();
  if (error || !data) {
    if (error) console.error("Gagal memuat detail:", error);
    $("notFound").hidden = false;
    return;
  }
  $("detailRoot").hidden = false;
  isiDetail(data);
}
mulai();
