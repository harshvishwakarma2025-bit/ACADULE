/**
 * js/login.js — Controller for Acadule Academic Timetable Management Portal Login
 * ─────────────────────────────────────────────────────────────────────────────
 * Responsibilities:
 *   1. Student / Faculty account selector.
 *   2. Strict @glbajajgroup.org email domain validation on frontend.
 *   3. 3-character CAPTCHA loading & validation.
 *   4. Restrained, human-crafted error reporting (no error banners on startup).
 *   5. Empty inputs on load.
 *   6. Password visibility toggle.
 *   7. Direct session authentication & redirection to dashboard.
 */

"use strict";

// ── DOM References ────────────────────────────────────────────────────────────

const loginForm          = document.getElementById("loginForm");
const emailInput         = document.getElementById("loginEmail");
const passwordInput      = document.getElementById("loginPassword");
const selectedAccountType= document.getElementById("selectedAccountType");
const togglePwBtn        = document.getElementById("togglePw");
const togglePwIcon       = document.getElementById("togglePwIcon");

const btnTypeStudent     = document.getElementById("typeStudent");
const btnTypeFaculty     = document.getElementById("typeFaculty");

const captchaDisplay     = document.getElementById("captchaDisplay");
const captchaText        = document.getElementById("captchaText");
const captchaInput       = document.getElementById("captchaInput");
const refreshBtn         = document.getElementById("refreshCaptcha");

const loginBtn           = document.getElementById("loginBtn");
const loginBtnText       = document.getElementById("loginBtnText");
const loginBtnSpinner    = document.getElementById("loginBtnSpinner");

const loginError         = document.getElementById("loginError");
const loginErrorMsg      = document.getElementById("loginErrorMsg");
const loginSuccess       = document.getElementById("loginSuccess");
const loginSuccessMsg    = document.getElementById("loginSuccessMsg");

const emailError         = document.getElementById("emailError");
const passwordError      = document.getElementById("passwordError");
const captchaError       = document.getElementById("captchaError");

const forgotForm         = document.getElementById("forgotForm");
const forgotEmail        = document.getElementById("forgotEmail");
const forgotSuccess      = document.getElementById("forgotSuccess");
const forgotError        = document.getElementById("forgotError");
const forgotSubmitBtn    = document.getElementById("forgotSubmitBtn");
const forgotSubmitText   = document.getElementById("forgotSubmitText");
const forgotSubmitSpinner= document.getElementById("forgotSubmitSpinner");

// ── State ─────────────────────────────────────────────────────────────────────

let _captchaId  = null;
let _submitting = false;

// ── Helpers ───────────────────────────────────────────────────────────────────

function showError(el, show) {
  if (el) el.classList.toggle("d-none", !show);
}

function setGlobalError(msg) {
  if (loginErrorMsg && loginError) {
    loginErrorMsg.textContent = msg;
    loginError.classList.remove("d-none");
  }
}

function clearGlobalError() {
  if (loginError) {
    loginError.classList.add("d-none");
    loginErrorMsg.textContent = "";
  }
  if (loginSuccess) {
    loginSuccess.classList.add("d-none");
    loginSuccessMsg.textContent = "";
  }
}

function setLoading(loading) {
  _submitting = loading;
  loginBtn.disabled = loading;
  loginBtnText.classList.toggle("d-none", loading);
  loginBtnSpinner.classList.toggle("d-none", !loading);
}

function isValidCollegeEmail(email) {
  const basicRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!basicRegex.test(email)) return false;
  return email.toLowerCase().endsWith("@glbajajgroup.org");
}

// ── Account Type Switcher ─────────────────────────────────────────────────────

function setAccountType(type) {
  selectedAccountType.value = type;
  if (type === "student") {
    btnTypeStudent.classList.add("active");
    btnTypeStudent.setAttribute("aria-selected", "true");
    btnTypeFaculty.classList.remove("active");
    btnTypeFaculty.setAttribute("aria-selected", "false");
  } else {
    btnTypeFaculty.classList.add("active");
    btnTypeFaculty.setAttribute("aria-selected", "true");
    btnTypeStudent.classList.remove("active");
    btnTypeStudent.setAttribute("aria-selected", "false");
  }
  // Keep placeholder constant as requested
  emailInput.placeholder = "Enter your college email";
}

btnTypeStudent.addEventListener("click", () => setAccountType("student"));
btnTypeFaculty.addEventListener("click", () => setAccountType("faculty"));

// ── CAPTCHA loader ────────────────────────────────────────────────────────────

async function loadCaptcha(silentOnError = false) {
  captchaDisplay.classList.add("loading");
  captchaDisplay.innerHTML = `<span id="captchaText" class="captcha-text">···</span>`;
  captchaInput.value = "";
  showError(captchaError, false);

  try {
    const data = await Api.getCaptcha();
    _captchaId = data.captcha_id;
    if (data.captcha_svg) {
      captchaDisplay.innerHTML = data.captcha_svg;
    } else if (data.captcha_display) {
      captchaDisplay.innerHTML = `<span id="captchaText" class="captcha-text">${data.captcha_display}</span>`;
    }
  } catch (err) {
    captchaDisplay.innerHTML = `<span id="captchaText" class="captcha-text">—</span>`;
    if (!silentOnError) {
      setGlobalError("Unable to connect to the server. Please check that the backend is running and try again.");
    }
  } finally {
    captchaDisplay.classList.remove("loading");
  }
}

refreshBtn.addEventListener("click", () => {
  clearGlobalError();
  loadCaptcha(false);
});

// ── Password Visibility Toggle ────────────────────────────────────────────────

togglePwBtn.addEventListener("click", () => {
  const isText = passwordInput.type === "text";
  passwordInput.type = isText ? "password" : "text";
  togglePwIcon.className = isText
    ? "fa-regular fa-eye"
    : "fa-regular fa-eye-slash";
  togglePwBtn.setAttribute("aria-label", isText ? "Hide password" : "Show password");
});

// ── Real-time Field Error Clearing ───────────────────────────────────────────

emailInput.addEventListener("input", () => {
  showError(emailError, false);
  emailInput.classList.remove("is-invalid");
  const val = emailInput.value.trim().toLowerCase();
  if (val.includes("student") || /20\d\d/.test(val)) {
    if (selectedAccountType.value !== "student") {
      setAccountType("student");
    }
  }
});
passwordInput.addEventListener("input", () => {
  showError(passwordError, false);
  passwordInput.classList.remove("is-invalid");
});
captchaInput.addEventListener("input", () => {
  captchaInput.value = captchaInput.value.toUpperCase();
  showError(captchaError, false);
  captchaInput.classList.remove("is-invalid");
});

// ── Form Submission ───────────────────────────────────────────────────────────

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (_submitting) return;

  clearGlobalError();

  const email       = emailInput.value.trim().toLowerCase();
  const password    = passwordInput.value;
  const accountType = selectedAccountType.value || "faculty";
  const captchaAns  = captchaInput.value.trim().toUpperCase();

  let firstInvalid = null;

  // 1. Email validation: Required + @glbajajgroup.org
  if (!email) {
    emailError.textContent = "College email address is required.";
    showError(emailError, true);
    emailInput.classList.add("is-invalid");
    if (!firstInvalid) firstInvalid = emailInput;
  } else if (!isValidCollegeEmail(email)) {
    emailError.textContent = "Please enter a valid @glbajajgroup.org email address.";
    showError(emailError, true);
    emailInput.classList.add("is-invalid");
    if (!firstInvalid) firstInvalid = emailInput;
  } else {
    showError(emailError, false);
    emailInput.classList.remove("is-invalid");
  }

  // 2. Password validation
  if (!password) {
    passwordError.textContent = "Password is required.";
    showError(passwordError, true);
    passwordInput.classList.add("is-invalid");
    if (!firstInvalid) firstInvalid = passwordInput;
  } else {
    showError(passwordError, false);
    passwordInput.classList.remove("is-invalid");
  }

  // 3. CAPTCHA validation
  if (!captchaAns || captchaAns.length !== 3) {
    captchaError.textContent = "Please enter the 3-character code shown on the left.";
    showError(captchaError, true);
    captchaInput.classList.add("is-invalid");
    if (!firstInvalid) firstInvalid = captchaInput;
  } else {
    showError(captchaError, false);
    captchaInput.classList.remove("is-invalid");
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  if (!_captchaId) {
    setGlobalError("Unable to connect to the server. Please check that the backend is running and try again.");
    await loadCaptcha(false);
    return;
  }

  // 4. Send Login Request
  setLoading(true);

  try {
    const res = await Api.login(email, password, _captchaId, captchaAns, accountType);

    // Save tokens and user session
    const token = res.token || "session_token_" + Date.now();
    try { localStorage.setItem("acadule_token", token); } catch(e) {}
    if (res.user) {
      try { sessionStorage.setItem("acadule_user", JSON.stringify(res.user)); } catch(e) {}
    }

    // Role-based redirect — resolve relative to current page so file:// works
    const actualRole = res.user?.account_type || accountType;
    const rawTarget = res.redirect || (actualRole === "student" ? "student_dashboard.html" : "index.html");
    const base = window.location.href.substring(0, window.location.href.lastIndexOf("/") + 1);
    const targetFile = rawTarget.startsWith("http") ? rawTarget : base + rawTarget;
    const uParam = encodeURIComponent(JSON.stringify(res.user || { account_type: actualRole, full_name: actualRole === "student" ? "Student" : "Faculty" }));
    const targetUrl = `${targetFile}?token=${encodeURIComponent(token)}&user=${uParam}`;
    window.location.href = targetUrl;

  } catch (err) {
    const msg = err.message || "Invalid email, password, or account type.";

    if (msg.toLowerCase().includes("captcha")) {
      captchaInput.value = "";
      captchaError.textContent = "Incorrect CAPTCHA. Please try again.";
      showError(captchaError, true);
      await loadCaptcha(false);
      captchaInput.focus();
    } else if (msg.includes("Unable to connect") || msg.includes("Failed to fetch") || msg.includes("Network")) {
      setGlobalError("Unable to connect to the server. Please check that the backend is running and try again.");
      await loadCaptcha(true);
    } else {
      setGlobalError(msg);
      await loadCaptcha(false);
    }
  } finally {
    setLoading(false);
  }
});

// ── Forgot Password Form ──────────────────────────────────────────────────────

if (forgotForm) {
  forgotForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = forgotEmail.value.trim().toLowerCase();

    forgotSuccess.classList.add("d-none");
    forgotError.classList.add("d-none");

    if (!email || !isValidCollegeEmail(email)) {
      forgotError.textContent = "Please enter a valid @glbajajgroup.org email address.";
      forgotError.classList.remove("d-none");
      return;
    }

    forgotSubmitBtn.disabled = true;
    forgotSubmitText.classList.add("d-none");
    forgotSubmitSpinner.classList.remove("d-none");

    try {
      const res = await Api.forgotPassword(email);
      forgotSuccess.textContent = res.message || "If this email is registered, a password reset link has been dispatched.";
      forgotSuccess.classList.remove("d-none");
      forgotEmail.value = "";
    } catch (err) {
      const msg = err.message || "Unable to connect to the server. Please try again.";
      forgotError.textContent = msg;
      forgotError.classList.remove("d-none");
    } finally {
      forgotSubmitBtn.disabled = false;
      forgotSubmitText.classList.remove("d-none");
      forgotSubmitSpinner.classList.add("d-none");
    }
  });
}

// ── Startup Initialization ────────────────────────────────────────────────────

(async function init() {
  // Guarantee fields are completely blank on startup
  emailInput.value    = "";
  passwordInput.value = "";
  captchaInput.value  = "";

  // Handle URL parameters (e.g. redirected from registration)
  const params = new URLSearchParams(window.location.search);
  if (params.get("registered") === "1") {
    loginSuccessMsg.textContent = "Registration successful! Please sign in with your credentials.";
    loginSuccess.classList.remove("d-none");
  }
  if (params.get("reset") === "1") {
    loginSuccessMsg.textContent = "Password updated successfully! Please sign in.";
    loginSuccess.classList.remove("d-none");
  }
  if (params.get("type") === "student") {
    setAccountType("student");
  } else {
    setAccountType("faculty");
  }

  // Load CAPTCHA – show a helpful error banner if the backend is not reachable
  try {
    await loadCaptcha(true);
    if (!_captchaId) {
      // CAPTCHA load silently failed — backend is probably not running
      setGlobalError(
        "Cannot connect to the backend server. Please start the Flask server " +
        "(python app.py in the backend folder) and refresh this page."
      );
    }
  } catch (_) {
    setGlobalError(
      "Cannot connect to the backend server. Please start the Flask server " +
      "(python app.py in the backend folder) and refresh this page."
    );
  }
})();
