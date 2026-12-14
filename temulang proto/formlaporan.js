/* modal-laporan.js - Logika Modal Form Laporan Temulang */

(() => {
  /* Laporan disimpan ke Supabase (tabel penemu / pencari / foto), terikat ke akun yang login. */
  const MAKS_PER_HARI = 2;

  let currentMode = "found"; // "found" (Penemu) | "lost" (Pencari)
  let selectedCategory = "";
  let photoFile = null;      // file foto asli (diunggah ke Supabase Storage)
  let submitting = false;

  // Ambil elemen modal
  const backdrop = document.getElementById("mlBackdrop");
  const form = document.getElementById("mlForm");
  const titleEl = document.getElementById("mlTitle");
  const badgeEl = document.getElementById("mlBadge");
  const subtitleEl = document.getElementById("mlSubtitle");
  const quotaEl = document.getElementById("mlQuota");
  const nameInput = document.getElementById("mlName");
  const catGroup = document.getElementById("mlCatGroup");
  const placeLabel = document.getElementById("mlPlaceLabel");
  const placeInput = document.getElementById("mlPlace");
  const timeLabel = document.getElementById("mlTimeLabel");
  const dateInput = document.getElementById("mlDate");
  const timeInput = document.getElementById("mlTime");
  const descInput = document.getElementById("mlDesc");
  const submitBtn = document.getElementById("mlSubmit");
  const toastEl = document.getElementById("mlToast");

  // Elemen unggah foto
  const dropzone = document.getElementById("mlDropzone");
  const fileInput = document.getElementById("mlFoto");
  const dropPlaceholder = document.getElementById("mlDropPlaceholder");
  const previewBox = document.getElementById("mlPreview");
  const previewImg = document.getElementById("mlPreviewImg");
  const previewName = document.getElementById("mlPreviewName");
  const removePhotoBtn = document.getElementById("mlRemovePhoto");

  if (!backdrop || !form) return;

  /* ===== KUOTA (dihitung database per akun) ===== */
  async function getRemainingQuota() {
    const { data, error } = await db.rpc("sisa_kuota_laporan");
    if (error) {
      console.error("Gagal membaca kuota:", error);
      return MAKS_PER_HARI;   // biarkan database yang menolak bila kuota sebenarnya habis
    }
    return data;
  }

  function tampilkanKuota(sisa) {
    if (sisa > 0) {
      quotaEl.textContent = `Kuota laporan hari ini: Tersisa ${sisa} dari ${MAKS_PER_HARI} laporan`;
      quotaEl.classList.remove("is-limit");
      submitBtn.disabled = false;
    } else {
      quotaEl.textContent = `Batas maksimal ${MAKS_PER_HARI} laporan per hari telah tercapai`;
      quotaEl.classList.add("is-limit");
      submitBtn.disabled = true;
    }
  }

  /* Tanggal lokal (YYYY-MM-DD), bukan UTC */
  function tanggalLokal(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  let toastTimer;
  function showToast(msg, type = "") {
    toastEl.textContent = msg;
    toastEl.className = "ml-toast is-show " + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-show"), 3200);
  }

  /* ===== BUKA & TUTUP MODAL ===== */
  function resetForm() {
    form.reset();
    selectedCategory = "";
    photoFile = null;
    backdrop.querySelectorAll(".ml-pill").forEach((b) => b.classList.remove("is-selected"));
    backdrop.querySelectorAll(".ml-group").forEach((g) => g.classList.remove("is-invalid"));
    clearPhoto();
  }

  function openModalLaporan(mode = "found") {
    currentMode = mode === "lost" ? "lost" : "found";
    resetForm();

    quotaEl.textContent = "Memeriksa kuota laporan…";
    quotaEl.classList.remove("is-limit");
    submitBtn.disabled = true;
    getRemainingQuota().then(tampilkanKuota);

    /* Form Pencari dan Penemu memakai susunan yang sama; hanya teksnya yang berbeda */
    const found = currentMode === "found";
    titleEl.textContent = found ? "Laporkan Barang Ditemukan" : "Laporkan Barang Hilang";
    badgeEl.textContent = found ? "Ditemukan" : "Hilang";
    badgeEl.className = "ml-badge " + (found ? "ml-badge--found" : "ml-badge--lost");
    subtitleEl.textContent = found
      ? "Bantu barang kembali ke pemiliknya dengan data yang jelas."
      : "Isi detail agar penemu mudah mengenali barangmu.";
    nameInput.placeholder = found ? "Contoh: Kunci motor Honda" : "Contoh: Dompet kulit hitam";
    placeLabel.innerHTML = (found ? "Lokasi Ditemukan" : "Lokasi Hilang") + ' <span class="ml-req">*</span>';
    timeLabel.innerHTML =
      (found ? "Waktu Ditemukan" : "Waktu Hilang") +
      ' <span class="ml-req">*</span> <span class="ml-opt">(Default hari ini)</span>';
    descInput.placeholder = found
      ? "Jelaskan ciri barang secara jelas (simpan 1 ciri spesifik untuk verifikasi pemilik asli)"
      : "Jelaskan ciri barang secara jelas (warna, merek/tipe, ciri khusus)";
    submitBtn.textContent = found ? "Kirim Laporan Penemuan" : "Kirim Laporan Kehilangan";

    /* Tanggal dan jam otomatis terisi waktu sekarang (bisa diubah) */
    const now = new Date();
    dateInput.value = tanggalLokal(now);
    timeInput.value = now.toTimeString().slice(0, 5);

    backdrop.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeModalLaporan() {
    backdrop.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  // Expose global agar bisa dipanggil dari tombol #fabReport di scriptlp.js
  window.openModalLaporan = openModalLaporan;
  window.closeModalLaporan = closeModalLaporan;

  /* ===== EVENT TUTUP ===== */
  document.getElementById("mlClose").addEventListener("click", closeModalLaporan);
  document.getElementById("mlCancel").addEventListener("click", closeModalLaporan);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModalLaporan();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop.classList.contains("is-open")) closeModalLaporan();
  });

  /* ===== PILL KATEGORI ===== */
  backdrop.querySelectorAll(".ml-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      backdrop.querySelectorAll(".ml-pill").forEach((p) => p.classList.remove("is-selected"));
      pill.classList.add("is-selected");
      selectedCategory = pill.dataset.value;
      catGroup.classList.remove("is-invalid");
    });
  });

  /* ===== UNGGAH FOTO (JPG/PNG, MAKS 2MB) ===== */
  function clearPhoto() {
    photoFile = null;
    fileInput.value = "";
    previewImg.src = "";
    dropPlaceholder.style.display = "block";
    previewBox.classList.remove("has-file");
  }

  function handleFile(file) {
    const group = dropzone.closest(".ml-group");
    if (!file) return;

    const validTypes = ["image/jpeg", "image/png"];
    if (!validTypes.includes(file.type) || file.size > 2 * 1024 * 1024) {
      group.classList.add("is-invalid");
      showToast("Format atau ukuran foto tidak sesuai, silakan pilih foto lain", "is-error");
      fileInput.value = "";
      return;
    }

    group.classList.remove("is-invalid");
    const reader = new FileReader();
    photoFile = file;
    reader.onload = (ev) => {
      previewImg.src = ev.target.result;
      previewName.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
      dropPlaceholder.style.display = "none";
      previewBox.classList.add("has-file");
    };
    reader.readAsDataURL(file);
  }

  dropzone.addEventListener("click", (e) => {
    if (e.target !== removePhotoBtn) fileInput.click();
  });
  fileInput.addEventListener("change", (e) => handleFile(e.target.files[0]));
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("is-dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("is-dragover");
    handleFile(e.dataTransfer.files[0]);
  });
  removePhotoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    clearPhoto();
  });

  /* ===== VALIDASI & SUBMIT ===== */
  function setInvalid(el, invalid) {
    const g = el.closest(".ml-group");
    if (g) g.classList.toggle("is-invalid", invalid);
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return;

    let hasError = false;

    const nameVal = nameInput.value.trim();
    setInvalid(nameInput, !nameVal);
    if (!nameVal) hasError = true;

    catGroup.classList.toggle("is-invalid", !selectedCategory);
    if (!selectedCategory) hasError = true;

    const placeVal = placeInput.value;
    setInvalid(placeInput, !placeVal);
    if (!placeVal) hasError = true;

    const timeInvalid = !dateInput.value || !timeInput.value;
    setInvalid(dateInput, timeInvalid);
    if (timeInvalid) hasError = true;

    const descVal = descInput.value.trim();
    setInvalid(descInput, !descVal);
    if (!descVal) hasError = true;

    if (hasError) {
      showToast("Harap lengkapi semua data wajib", "is-error");
      return;
    }

    submitting = true;
    submitBtn.disabled = true;
    const labelAsli = submitBtn.textContent;
    submitBtn.textContent = "Mengirim…";

    try {
      /* Akun yang sedang login = pemilik laporan (user_id) */
      const { data: sesi } = await db.auth.getSession();
      if (!sesi.session) {
        Auth._hapus();
        window.location.href = Auth.LOGIN_PAGE;
        return;
      }
      const uid = sesi.session.user.id;
      const me = Auth.current() || {};
      const found = currentMode === "found";

      const baris = found
        ? {
            user_id: uid,
            nama: me.nama || "Pengguna",
            kategori: selectedCategory,
            nama_barang: nameVal,
            tanggal_ditemukan: dateInput.value,
            waktu_kejadian: timeInput.value,
            lokasi_ditemukan: placeVal,
            deskripsi: descVal
          }
        : {
            user_id: uid,
            nama: me.nama || "Pengguna",
            kategori: selectedCategory,
            nama_barang: nameVal,
            tanggal_hilang: dateInput.value,
            waktu_kejadian: timeInput.value,
            lokasi_hilang: placeVal,
            deskripsi: descVal
          };

      const { data: baru, error } = await db
        .from(found ? "penemu" : "pencari")
        .insert(baris)
        .select("id")
        .single();

      if (error) {
        console.error("Gagal menyimpan laporan:", error);
        if (/KUOTA_LAPORAN_HABIS/.test(error.message)) {
          tampilkanKuota(0);
          showToast(`Batas maksimal ${MAKS_PER_HARI} laporan per hari telah tercapai`, "is-error");
        } else if (/tanggal_/.test(error.message)) {
          showToast("Tanggal tidak boleh di masa depan", "is-error");
        } else {
          showToast("Laporan gagal dikirim: " + error.message, "is-error");
        }
        return;
      }

      /* Foto (opsional): unggah ke Storage di folder milik akun ini, lalu catat di tabel foto */
      let fotoGagal = false;
      if (photoFile) {
        const ext = photoFile.type === "image/png" ? "png" : "jpg";
        const path = `${uid}/${baru.id}.${ext}`;
        const up = await db.storage.from(Laporan.BUCKET).upload(path, photoFile, { contentType: photoFile.type });
        if (up.error) {
          console.error("Gagal mengunggah foto:", up.error);
          fotoGagal = true;
        } else {
          const { error: errFoto } = await db.from("foto").insert({
            [found ? "penemu_id" : "pencari_id"]: baru.id,
            storage_path: path,
            urutan: 1
          });
          if (errFoto) {
            console.error("Gagal mencatat foto:", errFoto);
            fotoGagal = true;
          }
        }
      }

      closeModalLaporan();
      showToast(
        fotoGagal ? "Laporan dibuat, tetapi foto gagal diunggah" : "Laporan berhasil dibuat",
        fotoGagal ? "is-error" : "is-success"
      );
      if (typeof muatLaporan === "function") muatLaporan();   // segarkan daftar di beranda
    } catch (err) {
      console.error(err);
      showToast("Terjadi kesalahan jaringan. Coba lagi.", "is-error");
    } finally {
      submitting = false;
      submitBtn.textContent = labelAsli;
      submitBtn.disabled = false;
    }
  });

})();