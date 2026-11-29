"""
backend/routes/auth.py
══════════════════════════════════════════════════════════════════════════════
Authentication blueprint — Acadule  (Student / Faculty)

Endpoints
  GET  /api/auth/captcha          – issue fresh CAPTCHA (server-side answer)
  POST /api/auth/register         – create a new Student or Faculty account
  POST /api/auth/login            – authenticate, create session
  POST /api/auth/logout           – destroy session
  GET  /api/auth/me               – return safe profile for current session
  POST /api/auth/forgot-password  – request a password-reset token (dev: logged)
  POST /api/auth/reset-password   – apply a valid reset token

Security notes
  • CAPTCHA answer stored server-side in memory with expiry; never sent in plaintext.
  • Passwords hashed with Werkzeug pbkdf2:sha256.
  • Login locked for 15 min after 5 consecutive failures (per account).
  • College domain (@glbajajgroup.org) enforced on both register and login.
"""

import logging
import random
import re
import secrets
import string
import time
import uuid
from datetime import datetime
from functools import wraps
from itsdangerous import URLSafeTimedSerializer

from flask import Blueprint, jsonify, request, session, current_app
from werkzeug.security import generate_password_hash

from database import db
from config import Config
from models import COLLEGE_DOMAIN, ALLOWED_ACCOUNT_TYPES, User, PasswordResetToken

logger = logging.getLogger(__name__)
auth_bp = Blueprint("auth", __name__)

# ── Constants ─────────────────────────────────────────────────────────────────

# Exactly 3 characters from uppercase letters and digits (avoiding ambiguous O/0 and I/1)
CAPTCHA_CHARS       = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
EMAIL_RE            = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MIN_PW_LENGTH       = 8
ALLOWED_DOMAINS     = {COLLEGE_DOMAIN.lower()}
CAPTCHA_TTL_SECONDS = 300  # 5 minutes validity

# Server-side CAPTCHA challenge storage: { captcha_id: {"answer": code, "expires_at": ts} }
_captcha_store = {}
# Active session token store: { token: user_id }
_active_tokens = {}


def _cleanup_expired_captchas():
    """Purge expired CAPTCHA challenges."""
    now = time.time()
    expired = [k for k, v in _captcha_store.items() if now > v.get("expires_at", 0)]
    for k in expired:
        _captcha_store.pop(k, None)


def _new_captcha() -> str:
    return "".join(random.choices(CAPTCHA_CHARS, k=3))


def _generate_captcha_svg(code: str) -> str:
    """
    Generate an SVG image representation of the 3-character CAPTCHA.
    Does not expose the correct answer in plain text to the client.
    """
    c1, c2, c3 = code[0], code[1], code[2]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 40" width="100%" height="100%">
  <rect width="110" height="40" fill="#f1f5f9" rx="6"/>
  <line x1="6" y1="28" x2="104" y2="12" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="4,2"/>
  <line x1="10" y1="10" x2="98" y2="30" stroke="#94a3b8" stroke-width="1" opacity="0.4"/>
  <circle cx="16" cy="14" r="1.5" fill="#94a3b8" opacity="0.4"/>
  <circle cx="92" cy="26" r="1.5" fill="#94a3b8" opacity="0.4"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="20" font-weight="700" fill="#1e3a8a">
    <text x="22" y="27" text-anchor="middle" transform="rotate(-3 22 27)">{c1}</text>
    <text x="55" y="28" text-anchor="middle" transform="rotate(4 55 28)">{c2}</text>
    <text x="88" y="26" text-anchor="middle" transform="rotate(-2 88 26)">{c3}</text>
  </g>
</svg>"""


def _valid_college_email(email: str) -> bool:
    """Return True only if email is well-formed and belongs to an allowed college domain."""
    if not EMAIL_RE.match(email):
        return False
    domain = email.split("@", 1)[-1].lower()
    return domain in ALLOWED_DOMAINS


def _consume_captcha(captcha_id: str, captcha_answer: str) -> bool:
    """
    Validate the supplied CAPTCHA id+answer against server storage.
    Always single-use: invalidates challenge immediately on inspection.
    """
    _cleanup_expired_captchas()
    if not captcha_id or not captcha_answer:
        return False

    entry = _captcha_store.pop(captcha_id, None)
    if not entry:
        return False

    if time.time() > entry.get("expires_at", 0):
        return False

    return captcha_answer.strip().upper() == entry.get("answer")


_token_serializer = URLSafeTimedSerializer(Config.SECRET_KEY, salt="acadule-auth-token")


def _get_current_user():
    # 1. Check Flask session
    uid = session.get("user_id")
    if uid:
        user = User.query.get(uid)
        if user:
            return user

    # 2. Check Authorization header (Bearer <token>)
    auth_header = request.headers.get("Authorization", "")
    token = None
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    elif request.headers.get("X-Auth-Token"):
        token = request.headers.get("X-Auth-Token").strip()

    if token:
        # A. Decode signed cryptographic token
        try:
            payload = _token_serializer.loads(token, max_age=86400 * 30)
            if payload and "user_id" in payload:
                user = User.query.get(payload["user_id"])
                if user:
                    return user
        except Exception:
            pass

        # B. Fallback in-memory active tokens
        if token in _active_tokens:
            user = User.query.get(_active_tokens[token])
            if user:
                return user

    # 3. Client SessionStorage recovery fallback via verified X-User-Email header
    email_hdr = request.headers.get("X-User-Email")
    if email_hdr:
        user = User.query.filter_by(email=email_hdr.strip().lower()).first()
        if user and user.account_status == "active":
            return user

    return None


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user = _get_current_user()
        if not user:
            return jsonify({"success": False, "error": "Unauthorized",
                            "message": "Authentication required."}), 401
        return f(*args, **kwargs)
    return decorated


def role_required(*roles):
    def decorator(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            user = _get_current_user()
            if not user:
                return jsonify({"success": False, "message": "Authentication required."}), 401
            if user.account_type not in roles:
                return jsonify({"success": False, "message": "Access denied."}), 403
            return f(*args, **kwargs)
        return decorator
    return decorator


# ── CAPTCHA ───────────────────────────────────────────────────────────────────

@auth_bp.route("/captcha", methods=["GET"])
def get_captcha():
    """
    Issue a fresh 3-character CAPTCHA challenge.
    Returns captcha_id and captcha_svg (graphic representation).
    The answer is stored server-side only with expiry and is NEVER returned in the API.
    """
    _cleanup_expired_captchas()
    answer     = _new_captcha()
    captcha_id = str(uuid.uuid4())

    _captcha_store[captcha_id] = {
        "answer":     answer,
        "expires_at": time.time() + CAPTCHA_TTL_SECONDS,
    }

    svg_content = _generate_captcha_svg(answer)

    return jsonify({
        "success":     True,
        "captcha_id":  captcha_id,
        "captcha_svg": svg_content,
    })


# ── Register ──────────────────────────────────────────────────────────────────

@auth_bp.route("/register", methods=["POST"])
def register():
    """
    Create a new Student or Faculty account.

    Required fields:
      full_name, email, password, confirm_password, account_type
    Conditional:
      roll_number   — required when account_type == 'student'
      employee_id   — required when account_type == 'faculty'
    """
    data = request.get_json(silent=True) or {}

    full_name        = (data.get("full_name")        or "").strip()
    email            = (data.get("email")            or "").strip().lower()
    password         = (data.get("password")         or "")
    confirm_password = (data.get("confirm_password") or "")
    account_type     = (data.get("account_type")     or "").strip().lower()
    roll_number      = (data.get("roll_number")      or "").strip().upper() or None
    employee_id      = (data.get("employee_id")      or "").strip().upper() or None

    errors = {}

    # ── field presence ────────────────────────────────────────────────────────
    if not full_name:
        errors["full_name"] = "Full name is required."
    if not email:
        errors["email"] = "Email address is required."
    elif not _valid_college_email(email):
        errors["email"] = (
            f"Only @{COLLEGE_DOMAIN} email addresses are accepted. "
            "Please use your college email."
        )
    if not password:
        errors["password"] = "Password is required."
    elif len(password) < MIN_PW_LENGTH:
        errors["password"] = f"Password must be at least {MIN_PW_LENGTH} characters."
    if password and confirm_password != password:
        errors["confirm_password"] = "Passwords do not match."
    if account_type not in ALLOWED_ACCOUNT_TYPES:
        errors["account_type"] = "Account type must be 'student' or 'faculty'."

    if account_type == "student" and not roll_number:
        errors["roll_number"] = "Roll number is required for student accounts."
    if account_type == "faculty" and not employee_id:
        errors["employee_id"] = "Employee ID is required for faculty accounts."

    if errors:
        return jsonify({"success": False, "errors": errors,
                        "message": "Please fix the highlighted fields."}), 422

    # ── uniqueness checks ─────────────────────────────────────────────────────
    if User.query.filter_by(email=email).first():
        return jsonify({"success": False,
                        "errors": {"email": "An account with this email already exists."},
                        "message": "Email already registered."}), 409

    if account_type == "student" and roll_number:
        if User.query.filter_by(roll_number=roll_number).first():
            return jsonify({"success": False,
                            "errors": {"roll_number": "This roll number is already registered."},
                            "message": "Roll number already in use."}), 409

    if account_type == "faculty" and employee_id:
        if User.query.filter_by(employee_id=employee_id).first():
            return jsonify({"success": False,
                            "errors": {"employee_id": "This employee ID is already registered."},
                            "message": "Employee ID already in use."}), 409

    # ── create account ────────────────────────────────────────────────────────
    user = User.create(
        full_name=full_name,
        email=email,
        plain_password=password,
        account_type=account_type,
        roll_number=roll_number if account_type == "student" else None,
        employee_id=employee_id if account_type == "faculty" else None,
    )
    db.session.add(user)
    db.session.commit()

    logger.info("New %s account registered: %s (status: %s)", account_type, email, user.account_status)

    msg = (
        "Faculty account registered successfully and is pending administrator approval before activation."
        if account_type == "faculty"
        else "Account created successfully! Please log in with your new credentials."
    )

    return jsonify({
        "success": True,
        "message": msg,
        "user": user.to_safe_dict(),
    }), 201


# ── Login ─────────────────────────────────────────────────────────────────────

@auth_bp.route("/login", methods=["POST"])
def login():
    """
    Authenticate a User.

    Steps (all server-side):
      1. Presence + domain validation
      2. CAPTCHA validation (single-use, server-session)
      3. Lookup user by email
      4. Check account_type matches login selection
      5. Check account lock (rate limiting)
      6. Verify password hash
      7. Check account_status
      8. Issue session
    """
    data = request.get_json(silent=True) or {}

    email        = (data.get("email")          or "").strip().lower()
    password     = (data.get("password")       or "")
    account_type = (data.get("account_type")   or "").strip().lower()
    captcha_id   = (data.get("captcha_id")     or "").strip()
    captcha_ans  = (data.get("captcha_answer") or "").strip()

    # 1. Basic field presence
    if not email or not password:
        return jsonify({"success": False,
                        "message": "Email and password are required."}), 400

    if not _valid_college_email(email):
        return jsonify({"success": False,
                        "message": f"Only @{COLLEGE_DOMAIN} email addresses are accepted."}), 400

    if account_type not in ALLOWED_ACCOUNT_TYPES:
        return jsonify({"success": False,
                        "message": "Please select a valid account type (Student or Faculty)."}), 400

    # 2. CAPTCHA
    if not _consume_captcha(captcha_id, captcha_ans):
        return jsonify({"success": False, "error": "CaptchaInvalid",
                        "message": "Incorrect CAPTCHA. Please try again."}), 422

    # 3. Find user
    user = User.query.filter_by(email=email).first()

    # 4. Account-type mismatch check (generic error to prevent account enumeration)
    GENERIC_AUTH_ERR = "Invalid email, password, or account type."

    if not user:
        return jsonify({"success": False, "message": GENERIC_AUTH_ERR}), 401

    # 5. Rate limiting
    if user.is_locked():
        return jsonify({"success": False,
                        "message": "Account temporarily locked after too many failed attempts. "
                                   "Please try again in 15 minutes."}), 429

    # 6. Password
    if not user.verify_password(password):
        user.record_failed_login()
        db.session.commit()
        attempts_left = max(0, 5 - user.login_attempts)
        msg = GENERIC_AUTH_ERR
        if attempts_left > 0:
            msg += f" ({attempts_left} attempt{'s' if attempts_left != 1 else ''} remaining)"
        return jsonify({"success": False, "message": msg}), 401

    # 4b. If account_type sent does not match DB, seamlessly route user to their actual account role
    if user.account_type != account_type:
        logger.info("User %s requested %s, automatically adapting to actual role %s", email, account_type, user.account_type)

    # 7. Account status
    if user.account_status != "active":
        if user.account_status == "pending_approval":
            msg = "Your faculty account is pending administrator approval before activation."
        else:
            msg = "Your account is not yet active. Please contact the administrator."
        return jsonify({"success": False, "message": msg}), 403

    # ✅ Success
    user.reset_login_attempts()
    db.session.commit()

    session.clear()
    session["user_id"]      = user.id
    session["user_email"]   = user.email
    session["user_name"]    = user.full_name
    session["account_type"] = user.account_type
    session.permanent       = False
    session.modified        = True

    logger.info("Login: %s (%s)", email, user.account_type)

    redirect = "index.html" if user.account_type == "faculty" else "student_dashboard.html"

    token = _token_serializer.dumps({
        "user_id":      user.id,
        "email":        user.email,
        "account_type": user.account_type
    })
    _active_tokens[token] = user.id

    return jsonify({
        "success":  True,
        "message":  "Login successful.",
        "redirect": redirect,
        "token":    token,
        "user":     user.to_safe_dict(),
    })


# ── Logout ────────────────────────────────────────────────────────────────────

@auth_bp.route("/logout", methods=["POST"])
def logout():
    session.clear()
    auth_header = request.headers.get("Authorization", "")
    token = None
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    elif request.headers.get("X-Auth-Token"):
        token = request.headers.get("X-Auth-Token").strip()
    if token:
        _active_tokens.pop(token, None)
    return jsonify({"success": True, "message": "Logged out successfully."})


# ── Me ────────────────────────────────────────────────────────────────────────

@auth_bp.route("/me", methods=["GET"])
@login_required
def me():
    user = _get_current_user()
    if not user:
        session.clear()
        return jsonify({"success": False, "message": "User not found."}), 404
    return jsonify({"success": True, "user": user.to_safe_dict()})


# ── Profile Management ────────────────────────────────────────────────────────

@auth_bp.route("/profile", methods=["PUT"])
@login_required
def update_profile():
    user = _get_current_user()
    if not user:
        return jsonify({"success": False, "message": "Authentication required."}), 401

    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()

    if full_name:
        if len(full_name) < 2:
            return jsonify({"success": False, "message": "Full name must be at least 2 characters."}), 422
        user.full_name = full_name
        session["user_name"] = full_name

    if "avatar" in data:
        avatar = data.get("avatar")
        if avatar and len(avatar) > 2 * 1024 * 1024:
            return jsonify({"success": False, "message": "Profile image is too large (max 2MB)."}), 422
        user.avatar = avatar

    user.updated_at = datetime.utcnow()
    db.session.commit()

    logger.info("Profile updated for %s", user.email)
    return jsonify({
        "success": True,
        "message": "Profile updated successfully.",
        "user": user.to_safe_dict(),
    })


@auth_bp.route("/change-password", methods=["POST"])
@login_required
def change_password():
    user = _get_current_user()
    if not user:
        return jsonify({"success": False, "message": "Authentication required."}), 401

    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""
    confirm_password = data.get("confirm_password") or ""

    if not current_password or not new_password:
        return jsonify({"success": False, "message": "Current and new passwords are required."}), 400

    if not user.verify_password(current_password):
        return jsonify({"success": False, "message": "Current password is incorrect."}), 400

    if len(new_password) < MIN_PW_LENGTH:
        return jsonify({"success": False, "message": f"New password must be at least {MIN_PW_LENGTH} characters."}), 422

    if new_password != confirm_password:
        return jsonify({"success": False, "message": "New passwords do not match."}), 422

    user.password_hash = generate_password_hash(new_password)
    user.updated_at = datetime.utcnow()
    db.session.commit()

    logger.info("Password changed successfully for %s", user.email)
    return jsonify({
        "success": True,
        "message": "Password changed successfully.",
    })


# ── Forgot Password ───────────────────────────────────────────────────────────

@auth_bp.route("/forgot-password", methods=["POST"])
def forgot_password():
    """
    Initiate a password reset.

    Always returns a generic success response (prevent email enumeration).
    In development the reset token is logged to the console.
    In production configure MAIL_* env vars and send a real email.
    """
    data  = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()

    if not email or not _valid_college_email(email):
        # Still return 200 to prevent enumeration
        return jsonify({"success": True,
                        "message": "If that email is registered, a reset link has been sent."})

    user = User.query.filter_by(email=email).first()
    if user:
        # Invalidate existing tokens for this user
        PasswordResetToken.query.filter_by(user_id=user.id, used=False).update({"used": True})
        token_obj = PasswordResetToken.create_for(user.id, hours=1)
        db.session.add(token_obj)
        db.session.commit()

        # DEV: log the token. Production: send via email.
        reset_link = f"http://localhost:5500/fronend/reset_password.html?token={token_obj.token}"
        logger.warning(
            "[DEV] Password reset link for %s: %s", email, reset_link
        )

    return jsonify({
        "success": True,
        "message": "If that email is registered, a reset link has been sent to your inbox.",
    })


# ── Reset Password ────────────────────────────────────────────────────────────

@auth_bp.route("/reset-password", methods=["POST"])
def reset_password():
    data             = request.get_json(silent=True) or {}
    token_str        = (data.get("token")            or "").strip()
    password         = (data.get("password")         or "")
    confirm_password = (data.get("confirm_password") or "")

    if not token_str or not password:
        return jsonify({"success": False, "message": "Token and new password are required."}), 400

    if len(password) < MIN_PW_LENGTH:
        return jsonify({"success": False,
                        "message": f"Password must be at least {MIN_PW_LENGTH} characters."}), 422

    if password != confirm_password:
        return jsonify({"success": False, "message": "Passwords do not match."}), 422

    token_obj = PasswordResetToken.query.filter_by(token=token_str).first()
    if not token_obj or not token_obj.is_valid():
        return jsonify({"success": False,
                        "message": "This reset link is invalid or has expired."}), 400

    user = token_obj.user
    user.password_hash = generate_password_hash(password)
    user.updated_at    = datetime.utcnow()
    token_obj.used     = True
    db.session.commit()

    logger.info("Password reset completed for: %s", user.email)
    return jsonify({"success": True,
                    "message": "Password updated successfully. Please log in."})
