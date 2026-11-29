import os
import logging
from datetime import timedelta
from pathlib import Path
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from config import Config
from database import db

FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "fronend"))

from routes.departments import departments_bp
from routes.classes import classes_bp
from routes.teachers import teachers_bp
from routes.subjects import subjects_bp
from routes.rooms import rooms_bp
from routes.settings import settings_bp
from routes.constraints import constraints_bp
from routes.timetable import timetable_bp
from routes.conflicts import conflicts_bp
from routes.auth import auth_bp
from routes.assignments import assignments_bp
from routes.substitutions import substitutions_bp, get_notifications

from models import (
    User, Department, ClassModel, Teacher, Subject,
    Room, TimetableEntry, WorkingDay, Period, BreakPeriod, ConstraintSetting,
    SystemPreference
)
from services.conflict_detector import ConflictDetector


def _auto_seed_defaults(app):
    """Insert default working days, periods, constraints, and system preferences on a fresh DB only."""
    with app.app_context():
        if SystemPreference.query.first() is None:
            app.logger.info("Auto-seeding institutional system preferences...")
            db.session.add(SystemPreference(
                institute_name="GL Bajaj Group of Institutions",
                academic_year="2026-27",
                period_duration=50,
                admin_email="admin@glbajajgroup.org"
            ))
            db.session.commit()

        if WorkingDay.query.count() == 0:
            app.logger.info("Auto-seeding working days...")
            days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
            for idx, day in enumerate(days):
                db.session.add(WorkingDay(day=day, is_active=True, order_index=idx))
            db.session.commit()

        if Period.query.count() == 0:
            app.logger.info("Auto-seeding periods...")
            periods_data = [
                (1, "Period 1",    "09:00", "10:00", False),
                (2, "Period 2",    "10:00", "11:00", False),
                (3, "Period 3",    "11:00", "12:00", False),
                (4, "Lunch Break", "12:00", "12:30", True),
                (5, "Period 4",    "12:30", "13:30", False),
                (6, "Period 5",    "13:30", "14:30", False),
                (7, "Period 6",    "14:30", "15:30", False),
            ]
            for num, name, start, end, is_brk in periods_data:
                db.session.add(Period(period_number=num, name=name,
                                      start_time=start, end_time=end, is_break=is_brk))
            db.session.add(BreakPeriod(
                name="Lunch Interval", start_time="12:00", end_time="12:30",
                days=["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
            ))
            db.session.commit()

        if ConstraintSetting.query.count() == 0:
            app.logger.info("Auto-seeding constraint definitions...")
            defaults = [
                ("Teacher Conflict",        "HARD", "No teacher double bookings"),
                ("Room Conflict",           "HARD", "No room double bookings"),
                ("Class Conflict",          "HARD", "No class overlap"),
                ("Laboratory Requirement",  "HARD", "Practicals require lab rooms"),
                ("Faculty Unavailability",  "HARD", "Honor teacher unavailable periods"),
                ("Break Period Integrity",  "HARD", "No classes during break"),
                ("Room Capacity",           "HARD", "Room capacity must fit student count"),
                ("Even Subject Distribution", "SOFT", "Spread subjects across the week"),
            ]
            for name, c_type, desc in defaults:
                db.session.add(ConstraintSetting(name=name, constraint_type=c_type,
                                                  is_enabled=True, description=desc))
            db.session.commit()


logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] %(levelname)s in %(name)s: %(message)s"
)

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    # ── Session / cookie security ────────────────────────────────────────────
    app.config["SESSION_COOKIE_HTTPONLY"]       = True
    app.config["SESSION_COOKIE_SAMESITE"]       = "Lax"    # Lax permits same-site & local navigation cookies
    app.config["SESSION_COOKIE_SECURE"]         = False    # True in production (HTTPS only)
    app.config["PERMANENT_SESSION_LIFETIME"]    = timedelta(days=7)

    # Configure CORS to permit all local development origins with credentials
    CORS(
        app,
        resources={r"/api/*": {
            "origins": [
                r"http://localhost:\d+",
                r"http://127\.0\.0\.1:\d+",
                r"http://\[::1\]:\d+",
                "null"
            ]
        }},
        supports_credentials=True,
        expose_headers=["Content-Type", "Authorization", "X-User-Email"],
        allow_headers=["Content-Type", "Authorization", "X-Requested-With", "X-User-Email"],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"]
    )

    # Initialize SQLAlchemy
    db.init_app(app)

    with app.app_context():
        db.create_all()
        try:
            from sqlalchemy import text
            if "postgresql" in str(app.config.get("SQLALCHEMY_DATABASE_URI", "")):
                db.session.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS class_id INTEGER REFERENCES classes(id);"))
                db.session.commit()
        except Exception:
            db.session.rollback()
        app.logger.info("Database tables verified.")

    # Auto-seed default configuration data on first run
    _auto_seed_defaults(app)

    # Auto-create default accounts on first run (faculty & student)
    with app.app_context():
        if not User.query.filter_by(email="admin@glbajajgroup.org").first():
            app.logger.info("Creating default admin account: admin@glbajajgroup.org")
            default_admin = User.create(
                full_name="Admin Coordinator",
                email="admin@glbajajgroup.org",
                plain_password="Admin@1234",
                account_type="faculty",
                employee_id="FAC001",
                account_status="active",
            )
            db.session.add(default_admin)
            db.session.commit()

        if not User.query.filter_by(email="student@glbajajgroup.org").first():
            app.logger.info("Creating default student account: student@glbajajgroup.org")
            default_student = User.create(
                full_name="Aarav Sharma",
                email="student@glbajajgroup.org",
                plain_password="Student@1234",
                account_type="student",
                roll_number="2101920100001",
            )
            db.session.add(default_student)
            db.session.commit()

    # Register Blueprints
    app.register_blueprint(auth_bp,        url_prefix="/api/auth")
    app.register_blueprint(departments_bp, url_prefix="/api/departments")
    app.register_blueprint(classes_bp,     url_prefix="/api/classes")
    app.register_blueprint(teachers_bp,    url_prefix="/api/teachers")
    app.register_blueprint(subjects_bp,    url_prefix="/api/subjects")
    app.register_blueprint(rooms_bp,       url_prefix="/api/rooms")
    app.register_blueprint(settings_bp,    url_prefix="/api/settings")
    app.register_blueprint(constraints_bp, url_prefix="/api/constraints")
    app.register_blueprint(timetable_bp,   url_prefix="/api/timetable")
    app.register_blueprint(conflicts_bp,   url_prefix="/api/conflicts")
    app.register_blueprint(assignments_bp, url_prefix="/api/assignments")
    app.register_blueprint(substitutions_bp, url_prefix="/api/substitutions")

    # Global /api/notifications endpoint alias for easy client consumption
    app.add_url_rule("/api/notifications", view_func=get_notifications, methods=["GET"])

    # Global Health Check
    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({
            "success": True,
            "message": "Acadule backend is running."
        }), 200
    # Frontend Serving Routes
    @app.route("/", methods=["GET"])
    def root_index():
        return send_from_directory(FRONTEND_DIR, "login.html")

    @app.route("/<path:filename>", methods=["GET"])
    def serve_frontend_file(filename):
        target = os.path.join(FRONTEND_DIR, filename)
        if os.path.exists(target) and not os.path.isdir(target):
            return send_from_directory(FRONTEND_DIR, filename)
        return jsonify({"success": False, "error": "NotFound", "message": "File not found"}), 404

    # Dashboard Statistics Endpoint (Strictly NO scores or ratings)
    @app.route("/api/dashboard", methods=["GET"])
    def dashboard_metrics():
        conflict_report = ConflictDetector.detect_all_conflicts()
        total_slots = TimetableEntry.query.count()

        return jsonify({
            "success": True,
            "data": {
                "departments": Department.query.count(),
                "classes": ClassModel.query.count(),
                "teachers": Teacher.query.count(),
                "subjects": Subject.query.count(),
                "rooms": Room.query.count(),
                "timetable_generated": total_slots > 0,
                "total_scheduled_slots": total_slots,
                "conflicts": conflict_report["total_conflicts"]
            },
            "message": "Dashboard analytics retrieved."
        }), 200

    # Global JSON Error Handlers
    @app.errorhandler(400)
    def bad_request(e):
        return jsonify({"success": False, "error": "BadRequest", "message": str(e)}), 400

    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"success": False, "error": "NotFound", "message": "The requested resource was not found."}), 404

    @app.errorhandler(409)
    def conflict(e):
        return jsonify({"success": False, "error": "Conflict", "message": str(e)}), 409

    @app.errorhandler(500)
    def server_error(e):
        app.logger.error(f"Internal Server Error: {str(e)}")
        return jsonify({"success": False, "error": "InternalServerError", "message": "An unexpected error occurred."}), 500

    return app

if __name__ == "__main__":
    import os
    app = create_app()
    port = int(os.getenv("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=Config.DEBUG)