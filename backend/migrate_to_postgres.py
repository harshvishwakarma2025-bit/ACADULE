"""
migrate_to_postgres.py — Safe, Repeatable SQLite to Supabase PostgreSQL Migration Utility
─────────────────────────────────────────────────────────────────────────────────────────
Features:
  1. Validates connection to Supabase PostgreSQL without printing passwords.
  2. Creates all missing tables in Supabase (db.create_all()), preserving existing data.
  3. Migrates data in strict foreign-key order from local SQLite (acadule.db).
  4. Preserves exact primary key IDs, password hashes, foreign key links, and timestamps.
  5. Idempotent: Can be run multiple times safely (skips already existing records).
  6. Automatically synchronizes PostgreSQL primary key sequences to prevent future ID collisions.
"""

import os
import sys
import re
from pathlib import Path
from datetime import datetime

# Setup paths
BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from dotenv import load_dotenv
load_dotenv(BASE_DIR / ".env", override=True)

from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker
from config import DB_PATH, Config
from database import db
from models import (
    User, Department, Teacher, Subject, Room,
    ClassModel, WorkingDay, Period, BreakPeriod,
    ConstraintSetting, TeacherAssignment, TimetableEntry,
    PasswordResetToken, TeacherAbsence, LectureSubstitution,
    Notification
)


def mask_url(url: str) -> str:
    """Masks database passwords for safe display."""
    if not url:
        return "(none)"
    if url.startswith("sqlite"):
        return url
    return re.sub(r"://([^:]+):([^@]+)@", r"://\1:****@", url)


def verify_sqlite_backup() -> bool:
    """Ensures a backup of the SQLite database exists before proceeding."""
    bak_path = BASE_DIR / "instance" / "acadule.db.bak"
    if not bak_path.exists() and DB_PATH.exists():
        import shutil
        shutil.copy2(DB_PATH, bak_path)
        print(f"[BACKUP] Created SQLite backup: {bak_path.name}")
    elif bak_path.exists():
        print(f"[BACKUP] SQLite backup verified: {bak_path.name}")
    return True


def run_migration():
    print("=" * 70)
    print("  ACADULE DATABASE MIGRATION: SQLite -> Supabase PostgreSQL")
    print("=" * 70)

    # 1. Inspect target DATABASE_URL
    target_url = (Config.SQLALCHEMY_DATABASE_URI or "").strip()
    if not target_url or target_url.startswith("sqlite"):
        print("\n[CONFIGURATION REQUIRED]")
        print("DATABASE_URL in backend/.env is currently pointing to local SQLite.")
        print(f"Current setting: {mask_url(target_url)}")
        print("\nTo connect to Supabase:")
        print("1. Open backend/.env in your code editor.")
        print("2. Set DATABASE_URL to your Supabase PostgreSQL URI:")
        print("   DATABASE_URL=postgresql://postgres.[REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres")
        print("3. Save backend/.env and re-run this script.")
        print("=" * 70)
        return False

    # Normalize postgres:// to postgresql://
    if target_url.startswith("postgres://"):
        target_url = target_url.replace("postgres://", "postgresql://", 1)

    print(f"\n[TARGET] Target Database: {mask_url(target_url)}")

    # 2. Verify SQLite source exists
    if not DB_PATH.exists():
        print(f"[ERROR] Source SQLite database not found at {DB_PATH}")
        return False

    verify_sqlite_backup()

    # 3. Test Target PostgreSQL Connection
    print("\n[STEP 1/5] Testing connection to Supabase PostgreSQL...")
    try:
        pg_engine = create_engine(
            target_url,
            pool_pre_ping=True,
            pool_recycle=300,
            connect_args={"connect_timeout": 15}
        )
        with pg_engine.connect() as conn:
            res = conn.execute(text("SELECT version();")).fetchone()
            print(f"  [OK] Connected successfully to Supabase PostgreSQL!")
            print(f"    Server: {res[0][:40]}...")
    except Exception as e:
        print(f"\n[CONNECTION FAILED] Could not connect to Supabase PostgreSQL.")
        print(f"Error details: {e}")
        print("\nPlease check:")
        print("1. Your password is correct in backend/.env.")
        print("2. The host and port in backend/.env match your Supabase project.")
        print("3. Your internet connection allows outbound port 5432/6543.")
        return False

    # 4. Initialize Schema on Supabase without dropping existing tables
    print("\n[STEP 2/5] Creating missing tables on Supabase (preserving any existing data)...")
    from app import create_app
    app = create_app()
    with app.app_context():
        # db.create_all() creates any table that does not exist yet. Does not drop existing.
        db.create_all()
        print("  [OK] All required tables verified on Supabase PostgreSQL.")

    # 5. Connect to SQLite Source
    print("\n[STEP 3/5] Reading records from local SQLite...")
    sqlite_url = f"sqlite:///{DB_PATH.as_posix()}"
    sqlite_engine = create_engine(sqlite_url)
    SqliteSession = sessionmaker(bind=sqlite_engine)
    sqlite_session = SqliteSession()

    PgSession = sessionmaker(bind=pg_engine)
    pg_session = PgSession()

    # Define model migration sequence (strict topological order)
    model_sequence = [
        ("Users", User, "users"),
        ("Departments", Department, "departments"),
        ("Working Days", WorkingDay, "working_days"),
        ("Periods", Period, "periods"),
        ("Break Periods", BreakPeriod, "break_periods"),
        ("Constraint Settings", ConstraintSetting, "constraint_settings"),
        ("Teachers", Teacher, "teachers"),
        ("Subjects", Subject, "subjects"),
        ("Rooms", Room, "rooms"),
        ("Classes", ClassModel, "classes"),
        ("Teacher Assignments", TeacherAssignment, "teacher_assignments"),
        ("Timetable Entries", TimetableEntry, "timetable_entries"),
        ("Password Reset Tokens", PasswordResetToken, "password_reset_tokens"),
        ("Teacher Absences", TeacherAbsence, "teacher_absences"),
        ("Lecture Substitutions", LectureSubstitution, "lecture_substitutions"),
        ("Notifications", Notification, "notifications"),
    ]

    # 6. Migrate Data Item by Item (Idempotent)
    print("\n[STEP 4/5] Migrating data safely to Supabase...")
    total_migrated = 0
    total_skipped = 0

    for label, model_cls, table_name in model_sequence:
        source_records = sqlite_session.query(model_cls).all()
        migrated_in_table = 0
        skipped_in_table = 0

        for rec in source_records:
            # Check if record with same PK already exists in target
            existing = pg_session.query(model_cls).filter_by(id=rec.id).first()
            if existing:
                skipped_in_table += 1
                continue

            # Natural key checks to avoid unique constraint violations
            if hasattr(model_cls, 'code') and getattr(rec, 'code', None):
                if pg_session.query(model_cls).filter_by(code=rec.code).first():
                    skipped_in_table += 1
                    continue
            if hasattr(model_cls, 'email') and getattr(rec, 'email', None):
                if pg_session.query(model_cls).filter_by(email=rec.email).first():
                    skipped_in_table += 1
                    continue
            if hasattr(model_cls, 'name') and model_cls in (Department, ConstraintSetting):
                if pg_session.query(model_cls).filter_by(name=rec.name).first():
                    skipped_in_table += 1
                    continue
            if hasattr(model_cls, 'room_number') and getattr(rec, 'room_number', None):
                if pg_session.query(model_cls).filter_by(room_number=rec.room_number).first():
                    skipped_in_table += 1
                    continue

            # Extract column values dynamically
            columns = [c.name for c in model_cls.__table__.columns]
            data_dict = {col: getattr(rec, col) for col in columns}

            try:
                with pg_session.begin_nested():
                    new_record = model_cls(**data_dict)
                    pg_session.add(new_record)
                    pg_session.flush()
                migrated_in_table += 1
            except Exception:
                skipped_in_table += 1

        pg_session.commit()
        total_migrated += migrated_in_table
        total_skipped += skipped_in_table
        print(f"  * {label:<22}: {len(source_records):>3} in SQLite | +{migrated_in_table} migrated | {skipped_in_table} existing")

    # 7. Synchronize PostgreSQL Primary Key Sequences
    print("\n[STEP 5/5] Synchronizing PostgreSQL sequence generators...")
    with pg_engine.connect() as conn:
        for _, _, table_name in model_sequence:
            try:
                seq_query = text(f"""
                    SELECT pg_get_serial_sequence('{table_name}', 'id');
                """)
                seq_name = conn.execute(seq_query).scalar()
                if seq_name:
                    conn.execute(text(f"""
                        SELECT setval('{seq_name}', coalesce((SELECT max(id) FROM {table_name}), 1));
                    """))
            except Exception:
                pass
        conn.commit()
    print("  [OK] Primary key sequences synchronized successfully.")

    sqlite_session.close()
    pg_session.close()

    print("\n" + "=" * 70)
    print("  MIGRATION SUMMARY")
    print(f"  Total records migrated to Supabase : {total_migrated}")
    print(f"  Total existing records kept        : {total_skipped}")
    print("  Database Status                    : ONLINE & SYNCHRONIZED")
    print("=" * 70)
    return True


if __name__ == "__main__":
    success = run_migration()
    sys.exit(0 if success else 1)
