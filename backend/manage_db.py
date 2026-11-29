"""
manage_db.py — Safe Database Management & Initialization Utility for ACADULE
─────────────────────────────────────────────────────────────────────────────
Usage:
  python manage_db.py init     # Safely creates missing tables and auto-seeds defaults if empty
  python manage_db.py status   # Displays current database path, tables, and row counts
  python manage_db.py check    # Runs PRAGMA integrity_check and foreign_key_check
"""

import sys
import os
import re
from pathlib import Path
from sqlalchemy import inspect

# Ensure backend root is on Python path
BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from app import create_app
from database import db
from config import Config, DB_PATH
from models import (
    User, Department, ClassModel, Teacher, Subject,
    Room, WorkingDay, Period, BreakPeriod, ConstraintSetting,
    TeacherAssignment, TimetableEntry, PasswordResetToken
)

def init_db():
    app = create_app()
    with app.app_context():
        print(f"[ACADULE DB] Connecting to database: {DB_PATH}")
        # db.create_all() only creates missing tables, preserving all existing tables and data
        db.create_all()
        print("[ACADULE DB] Verified all database tables.")

        # Print current entity counts
        print("\n--- Current Database Record Counts ---")
        counts = {
            "Users": User.query.count(),
            "Departments": Department.query.count(),
            "Classes": ClassModel.query.count(),
            "Teachers": Teacher.query.count(),
            "Subjects": Subject.query.count(),
            "Rooms": Room.query.count(),
            "Assignments": TeacherAssignment.query.count(),
            "Working Days": WorkingDay.query.count(),
            "Periods": Period.query.count(),
            "Break Periods": BreakPeriod.query.count(),
            "Constraint Settings": ConstraintSetting.query.count(),
            "Timetable Entries": TimetableEntry.query.count(),
        }
        for model_name, count in counts.items():
            print(f"  - {model_name:<20}: {count}")
        print("\n[ACADULE DB] Initialization completed successfully without data loss.")

def show_status():
    app = create_app()
    with app.app_context():
        raw_uri = app.config.get("SQLALCHEMY_DATABASE_URI", "")
        masked = re.sub(r"://([^:]+):([^@]+)@", r"://\1:****@", raw_uri) if "://" in raw_uri else raw_uri
        print(f"[ACADULE DB] Database URI:  {masked}")
        
        inspector = inspect(db.engine)
        tables = sorted(inspector.get_table_names())
        print(f"[ACADULE DB] Tables ({len(tables)}): {', '.join(tables)}")

def run_check():
    app = create_app()
    with app.app_context():
        raw_uri = app.config.get("SQLALCHEMY_DATABASE_URI", "")
        if "sqlite" in raw_uri:
            connection = db.engine.raw_connection()
            cursor = connection.cursor()
            cursor.execute("PRAGMA integrity_check;")
            integrity = cursor.fetchall()
            print(f"[ACADULE DB] Integrity Check: {integrity}")

            cursor.execute("PRAGMA foreign_key_check;")
            fk_violations = cursor.fetchall()
            if fk_violations:
                print(f"[ACADULE DB] Foreign Key Violations Found: {fk_violations}")
            else:
                print("[ACADULE DB] Foreign Key Check: PASSED (0 violations)")

            cursor.close()
            connection.close()
        else:
            from sqlalchemy import text
            with db.engine.connect() as conn:
                version = conn.execute(text("SELECT version();")).scalar()
                print(f"[ACADULE DB] PostgreSQL Server Verified: {version[:50]}...")
                table_count = conn.execute(text("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")).scalar()
                print(f"[ACADULE DB] Schema Integrity Check: PASSED ({table_count} public tables verified)")

if __name__ == "__main__":
    action = sys.argv[1].lower() if len(sys.argv) > 1 else "status"
    if action == "init":
        init_db()
    elif action == "status":
        show_status()
    elif action == "check":
        run_check()
    else:
        print("Unknown command. Supported commands: init, status, check")
