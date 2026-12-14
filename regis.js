const form = document.getElementById("registerForm");
const toastEl = document.getElementById("toast");
const submitBtn = form.querySelector(".btn-primary");

const fields = {
  nama: document.getElementById("nama"),
  nim: document.getElementById("nim"),
  email: document.getElementById("email"),
  password: document.getElementById("password"),
  confirm: document.getElementById("confirm"),
  terms: document.getElementById("terms"),
};

const errors = {
  nama: document.getElementById("namaError"),
  nim: document.getElementById("nimError"),
  email: document.getElementById("emailError"),
  password: document.getElementById("passError"),
  confirm: document.getElementById("confirmError"),
  terms: document.getElementById("termsError"),
};

/* ---------- Toast ---------- */
let toastTimer;
function showToast(message, type = "") {
  toastEl.textContent = message;
  toastEl.className = "toast show " + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3000);
}

/* ---------- Helper error ---------- */
function setError(key, message) {
  errors[key].textContent = message;
  fields[key].closest(".field").classList.toggle("invalid", Boolean(message));
  return !message;
}

/* ---------- Aturan validasi ---------- */
const validators = {
  nama() {
    const v = fields.nama.value.trim();
    if (!v) return setError("nama", "Nama lengkap wajib diisi.");
    if (v.length < 3) return setError("nama", "Nama minimal 3 karakter.");
    return setError("nama", "");
  },
  nim() {
    const v = fields.nim.value.trim();
    if (!v) return setError("nim", "NIM wajib diisi.");
    if (!/^\d{6,15}$/.test(v)) return setError("nim", "NIM harus berupa angka 6-15 digit.");
    return setError("nim", "");
  },
  email() {
    const v = fields.email.value.trim();
    if (!v) return setError("email", "Email kampus wajib diisi.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError("email", "Format email tidak valid.");
    return setError("email", "");
  },
  password() {
    const v = fields.password.value;
    if (!v) return setError("password", "Kata sandi wajib diisi.");
    if (v.length < 8) return setError("password", "Minimal 8 karakter.");
    return setError("password", "");
  },
  confirm() {
    const v = fields.confirm.value;
    if (!v) return setError("confirm", "Ulangi kata sandi.");
    if (v !== fields.password.value) return setError("confirm", "Kata sandi tidak sama.");
    return setError("confirm", "");
  },
  terms() {
    if (!fields.terms.checked) return setError("terms", "Setujui syarat & ketentuan untuk melanjutkan.");
    return setError("terms", "");
  },
};

/* Validasi saat keluar field, dan live setelah error muncul */
Object.keys(validators).forEach((key) => {
  const el = fields[key];
  const evt = key === "terms" ? "change" : "blur";
  el.addEventListener(evt, validators[key]);
  if (key !== "terms") {
    el.addEventListener("input", () => {
      if (errors[key].textContent) validators[key]();
      // sandi diubah: cek ulang konfirmasi bila sudah terisi
      if (key === "password" && fields.confirm.value) validators.confirm();
    });
  }
});

/* NIM hanya menerima angka */
fields.nim.addEventListener("input", () => {
  fields.nim.value = fields.nim.value.replace(/\D/g, "");
});

/* ---------- Submit ---------- */
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const results = Object.keys(validators).map((key) => validators[key]());
  if (results.includes(false)) {
    showToast("Periksa kembali data yang kamu isi.", "fail");
    const firstInvalid = form.querySelector(".field.invalid input");
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Memproses...";

  const hasil = await Auth.register({
    nama: fields.nama.value.trim(),
    nim: fields.nim.value.trim(),
    email: fields.email.value.trim(),
    password: fields.password.value,
  });

  submitBtn.disabled = false;
  submitBtn.textContent = "Daftar";

  if (hasil.error) {
    showToast(hasil.error, "fail");
    return;
  }
  showToast(
    hasil.perluKonfirmasi
      ? "Pendaftaran berhasil! Cek emailmu untuk konfirmasi, lalu masuk."
      : "Pendaftaran berhasil! Mengarahkan ke halaman masuk...",
    "success"
  );
  form.reset();
  setTimeout(() => { window.location.href = Auth.LOGIN_PAGE; }, hasil.perluKonfirmasi ? 3000 : 1500);
});

/* Link Syarat & Ketentuan belum ada halamannya */
document.querySelectorAll('a.link[href="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    showToast("Halaman Syarat & Ketentuan belum dibuat.");
  });
});