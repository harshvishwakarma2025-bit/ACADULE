import os
import logging
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
INSTANCE_DIR = BASE_DIR / "instance"
INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = (INSTANCE_DIR / "acadule.db").resolve()

load_dotenv(BASE_DIR / ".env", override=True)

logger = logging.getLogger("acadule.config")

_CACHED_RESOLVED_URI = None
_CACHED_ENGINE_OPTS = None

def _resolve_database_uri():
    global _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS
    if _CACHED_RESOLVED_URI is not None:
        return _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS

    raw_db_url = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH.as_posix()}").strip()
    engine_options = {
        "pool_pre_ping": True,
        "pool_size": 10,
        "max_overflow": 20,
        "pool_recycle": 1800,
        "pool_timeout": 30,
    }

    if not raw_db_url or raw_db_url.startswith("sqlite://"):
        _CACHED_RESOLVED_URI = f"sqlite:///{DB_PATH.as_posix()}"
        _CACHED_ENGINE_OPTS = engine_options
        return _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS

    if "://" in raw_db_url:
        proto, rest = raw_db_url.split("://", 1)
        if proto in ("postgres", "postgresql"):
            proto = "postgresql"
            if "@" in rest and ":" in rest.rsplit("@", 1)[0]:
                import urllib.parse
                user_pass, host_part = rest.rsplit("@", 1)
                user_name, user_pwd = user_pass.split(":", 1)
                clean_pwd = urllib.parse.unquote(user_pwd)
                encoded_pwd = urllib.parse.quote_plus(clean_pwd)
                candidate_url = f"{proto}://{user_name}:{encoded_pwd}@{host_part}"
            else:
                candidate_url = f"{proto}://{rest}"

            connect_args = {
                "connect_timeout": 10,
                "keepalives": 1,
                "keepalives_idle": 30,
                "keepalives_interval": 10,
                "keepalives_count": 5
            }
            # Verify PostgreSQL reachability before binding
            try:
                from sqlalchemy import create_engine, text
                test_engine = create_engine(
                    candidate_url,
                    connect_args=connect_args
                )
                with test_engine.connect() as conn:
                    conn.execute(text("SELECT 1"))
                test_engine.dispose()
                print(f"[ACADULE] Connected successfully to PostgreSQL database.")
                engine_options["connect_args"] = connect_args
                _CACHED_RESOLVED_URI = candidate_url
                _CACHED_ENGINE_OPTS = engine_options
                return _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS
            except Exception as e:
                masked_url = candidate_url.split("@")[-1] if "@" in candidate_url else candidate_url
                print(f"[ACADULE WARNING] PostgreSQL connection to '{masked_url}' failed or timed out: {e}")
                print(f"[ACADULE WARNING] Seamlessly falling back to local SQLite database: {DB_PATH.name}")
                _CACHED_RESOLVED_URI = f"sqlite:///{DB_PATH.as_posix()}"
                _CACHED_ENGINE_OPTS = engine_options
                return _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS

    _CACHED_RESOLVED_URI = raw_db_url
    _CACHED_ENGINE_OPTS = engine_options
    return _CACHED_RESOLVED_URI, _CACHED_ENGINE_OPTS

_db_uri, _engine_opts = _resolve_database_uri()


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-acadule-secret-key-2026")
    INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
    SQLALCHEMY_DATABASE_URI = _db_uri
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = _engine_opts
    DEBUG = os.getenv("FLASK_DEBUG", "True").lower() in ["true", "1", "t"]