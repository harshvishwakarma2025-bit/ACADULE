/**
 * js/register.js — Registration page controller for ACADULE
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles:
 *  - Student vs Faculty role selection
 *  - Dynamic form fields (Roll Number vs Employee ID)
 *  - Live password strength indicator
 *  - Strict client-side validation
 *  - Async registration call to POST /api/auth/register
 *  - Redirection on success to login.html
 */

"use strict";

const regForm           = document.getElementById("registerForm");
const regAccountType    = document.getElementById("regAccountType");
const regTypeStudent    = document.getElementById("regTypeStudent");
const regTypeFaculty    = document.getElementById("regTypeFaculty");

const rollNumberGroup   = document.getElementById("rollNumberGroup");
const employeeIdGroup   = document.getElementById("employeeIdGroup");

const regFullName       = document.getElementById("regFullName");
const regRollNumber     = document.getElementById("regRollNumber");
const regEmployeeId     = document.getElementById("regEmployeeId");
const regEmail          = document.getElementById("regEmail");
const regPassword       = document.getElementById("regPassword");
const regConfirmPassword= document.getElementById("regConfirmPassword");

const regTogglePw       = document.getElementById("regTogglePw");
const regTogglePwIcon   = document.getElementById("regTogglePwIcon");
const regToggleConfirmPw= document.getElementById("regToggleConfirmPw");
const regToggleConfirmPwIcon = document.getElementById("regToggleConfirmPwIcon");

const strengthFill      = document.getElementById("strengthFill");
const strengthText      = document.getElementById("strengthText");

const fullNameError     = document.getElementById("fullNameError");
const rollNumberError   = document.getElementById("rollNumberError");
const employeeIdError   = document.getElementById("employeeIdError");
const regEmailError     = document.getElementById("regEmailError");
const regPasswordError  = document.getElementById("regPasswordError");
const confirmPasswordError = document.getElementById("confirmPasswordError");
const registerError     = document.getElementById("registerError");
const registerErrorMsg  = document.getElementById("registerErrorMsg");

const registerBtn       = document.getElementById("registerBtn");
const registerBtnText   = document.getElementById("registerBtnText");
const registerBtnSpinner= document.getElementById("registerBtnSpinner");

let _submitting = false;

// ── Switch Account Type ───────────────────────────────────────────────────────

function setAccountType(type) {
  regAccountType.value = type;
  if (type === "student") {
    regTypeStudent.classList.add("active");
    regTypeStudent.setAttribute("aria-selected", "true");
    regTypeFaculty.classList.remove("active");
    regTypeFaculty.setAttribute("aria-selected", "false");

    rollNumberGroup.classList.remove("d-none");
    employeeIdGroup.classList.add("d-none");
  } else {
    regTypeFaculty.classList.add("active");
    regTypeFaculty.setAttribute("aria-selected", "true");
    regTypeStudent.classList.remove("active");
    regTypeStudent.setAttribute("aria-selected", "false");

    rollNumberGroup.classList.add("d-none");
    employeeIdGroup.classList.remove("d-none");
  }
}

regTypeStudent.addEventListener("click", () => setAccountType("student"));
regTypeFaculty.addEventListener("click", () => setAccountType("faculty"));

// ── Toggle Password Visibility ────────────────────────────────────────────────

regTogglePw.addEventListener("click", () => {
  const isText = regPassword.type === "text";
  regPassword.type = isText ? "password" : "text";
  regTogglePwIcon.className = isText
    ? "fa-regular fa-eye text-muted small"
    : "fa-regular fa-eye-slash text-muted small";
});

regToggleConfirmPw.addEventListener("click", () => {
  const isText = regConfirmPassword.type === "text";
  regConfirmPassword.type = isText ? "password" : "text";
  regToggleConfirmPwIcon.className = isText
    ? "fa-regular fa-eye text-muted small"
    : "fa-regular fa-eye-slash text-muted small";
});

// ── Password Strength Calculation ─────────────────────────────────────────────

regPassword.addEventListener("input", () => {
  const val = regPassword.value;
  let score = 0;
  if (val.length >= 8) score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;

  strengthFill.className = "password-strength-fill";
  if (!val) {
    strengthFill.style.width = "0%";
    strengthText.textContent = "Min. 8 characters";
    strengthText.className = "small text-muted";
  } else if (score === 1) {
    strengthFill.classList.add("strength-weak");
    strengthText.textContent = "Weak password";
    strengthText.className = "small text-danger";
  } else if (score === 2) {
    strengthFill.classList.add("strength-fair");
    strengthText.textContent = "Fair password";
    strengthText.className = "small text-warning";
  } else if (score === 3) {
    strengthFill.classList.add("strength-good");
    strengthText.textContent = "Good password";
    strengthText.className = "small text-primary";
  } else {
    strengthFill.classList.add("strength-strong");
    strengthText.textContent = "Strong password";
    strengthText.className = "small text-success";
  }
});

// ── Clear Errors on Input ─────────────────────────────────────────────────────

regFullName.addEventListener("input",        () => fullNameError.classList.add("d-none"));
regRollNumber.addEventListener("input",      () => rollNumberError.classList.add("d-none"));
regEmployeeId.addEventListener("input",      () => employeeIdError.classList.add("d-none"));
regEmail.addEventListener("input",           () => regEmailError.classList.add("d-none"));
regPassword.addEventListener("input",        () => regPasswordError.classList.add("d-none"));
regConfirmPassword.addEventListener("input", () => confirmPasswordError.classList.add("d-none"));

// ── Form Submission ───────────────────────────────────────────────────────────

regForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (_submitting) return;

  registerError.classList.add("d-none");
  registerErrorMsg.textContent = "";

  const fullName    = regFullName.value.trim();
  const accountType = regAccountType.value;
  const rollNumber  = regRollNumber.value.trim().toUpperCase();
  const employeeId  = regEmployeeId.value.trim().toUpperCase();
  const email       = regEmail.value.trim().toLowerCase();
  const password    = regPassword.value;
  const confirmPw   = regConfirmPassword.value;

  let hasError = false;

  // 1. Full name
  if (!fullName) {
    fullNameError.classList.remove("d-none");
    hasError = true;
  }

  // 2. Roll number / Employee ID
  if (accountType === "student" && !rollNumber) {
    rollNumberError.classList.remove("d-none");
    hasError = true;
  }
  if (accountType === "faculty" && !employeeId) {
    employeeIdError.classList.remove("d-none");
    hasError = true;
  }

  // 3. Email
  const domainPart = email.split("@")[1] || "";
  const allowedDomains = ["glbajajgroup.org"];
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    regEmailError.textContent = "Please enter a valid email address.";
    regEmailError.classList.remove("d-none");
    hasError = true;
  } else if (!allowedDomains.includes(domainPart)) {
    regEmailError.textContent = "Only @glbajajgroup.org college email addresses are allowed.";
    regEmailError.classList.remove("d-none");
    hasError = true;
  }

  // 4. Password
  if (!password || password.length < 8) {
    regPasswordError.classList.remove("d-none");
    hasError = true;
  }

  // 5. Confirm Password
  if (password !== confirmPw) {
    confirmPasswordError.classList.remove("d-none");
    hasError = true;
  }

  if (hasError) return;

  // 6. Submit
  _submitting = true;
  registerBtn.disabled = true;
  registerBtnText.classList.add("d-none");
  registerBtnSpinner.classList.remove("d-none");

  try {
    const payload = {
      full_name: fullName,
      email: email,
      password: password,
      confirm_password: confirmPw,
      account_type: accountType,
      roll_number: accountType === "student" ? rollNumber : null,
      employee_id: accountType === "faculty" ? employeeId : null,
    };

    const res = await Api.register(payload);

    // Redirect to login page with success notification
    window.location.href = `login.html?registered=1&type=${accountType}`;

  } catch (err) {
    registerErrorMsg.textContent = err.message || "Registration failed. Please check your information.";
    registerError.classList.remove("d-none");
  } finally {
    _submitting = false;
    registerBtn.disabled = false;
    registerBtnText.classList.remove("d-none");
    registerBtnSpinner.classList.add("d-none");
  }
});
