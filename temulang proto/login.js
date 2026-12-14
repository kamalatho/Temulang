const form = document.getElementById("loginForm");
const nimInput = document.getElementById("nim");
const passInput = document.getElementById("password");
const rememberBox = document.getElementById("remember");
const togglePass = document.getElementById("togglePass");
const nimError = document.getElementById("nimError");
const passError = document.getElementById("passError");
const toastEl = document.getElementById("toast");
const submitBtn = form.querySelector(".btn-primary");

/* ---------- Toast ---------- */
let toastTimer;
function showToast(message, type = "") {
  toastEl.textContent = message;
  toastEl.className = "toast show " + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3000);
}

/* ---------- Tampilkan / sembunyikan sandi ---------- */
togglePass.addEventListener("click", () => {
  const isHidden = passInput.type === "password";
  passInput.type = isHidden ? "text" : "password";
  togglePass.textContent = isHidden ? "SEMBUNYIKAN" : "TAMPILKAN";
  togglePass.setAttribute(
    "aria-label",
    isHidden ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
  );
});

/* ---------- Validasi ---------- */
function setError(input, errorEl, message) {
  const field = input.closest(".field");
  errorEl.textContent = message;
  field.classList.toggle("invalid", Boolean(message));
}

function validateNim() {
  const value = nimInput.value.trim();
  if (!value) {
    setError(nimInput, nimError, "NIM atau email wajib diisi.");
    return false;
  }
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const isNim = /^\d{6,15}$/.test(value);
  if (!isEmail && !isNim) {
    setError(nimInput, nimError, "Masukkan NIM (angka) atau email kampus yang valid.");
    return false;
  }
  setError(nimInput, nimError, "");
  return true;
}

function validatePassword() {
  const value = passInput.value;
  if (!value) {
    setError(passInput, passError, "Kata sandi wajib diisi.");
    return false;
  }
  if (value.length < 6) {
    setError(passInput, passError, "Kata sandi minimal 6 karakter.");
    return false;
  }
  setError(passInput, passError, "");
  return true;
}

nimInput.addEventListener("blur", validateNim);
passInput.addEventListener("blur", validatePassword);
nimInput.addEventListener("input", () => nimError.textContent && validateNim());
passInput.addEventListener("input", () => passError.textContent && validatePassword());

/* ---------- Ingat saya ---------- */
try {
  const saved = localStorage.getItem("savedNim");
  if (saved) {
    nimInput.value = saved;
    rememberBox.checked = true;
  }
} catch (e) {
  /* localStorage tidak tersedia */
}

/* ---------- Submit ---------- */
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const okNim = validateNim();
  const okPass = validatePassword();
  if (!okNim || !okPass) {
    showToast("Periksa kembali data yang kamu masukkan.", "fail");
    return;
  }

  try {
    if (rememberBox.checked) {
      localStorage.setItem("savedNim", nimInput.value.trim());
    } else {
      localStorage.removeItem("savedNim");
    }
  } catch (e) {}

  submitBtn.disabled = true;
  submitBtn.textContent = "Memproses...";

  const hasil = await Auth.login(nimInput.value.trim(), passInput.value);

  submitBtn.disabled = false;
  submitBtn.textContent = "Masuk";

  if (hasil.error) {
    showToast(hasil.error, "fail");
    return;
  }
  showToast("Berhasil masuk! Selamat datang.", "success");
  setTimeout(() => { window.location.href = Auth.LANDING_PAGE; }, 700);
});

/* ---------- Link lain ---------- */
document.querySelectorAll('a.link[href="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    showToast("Fitur reset kata sandi belum dibuat.");
  });
});