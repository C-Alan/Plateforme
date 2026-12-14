import os
import tempfile
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Isoler toute la suite pytest dans une base SQLite temporaire dédiée
# afin de ne jamais injecter de données de test dans cdar_platform.db.
_TEST_DB_FD, _TEST_DB_PATH = tempfile.mkstemp(prefix="cdar_pytest_", suffix=".db")
os.close(_TEST_DB_FD)
_TEST_DB_URL = f"sqlite:///{_TEST_DB_PATH}"

os.environ["DATABASE_URL"] = _TEST_DB_URL

import app.database as database_mod
import app.config as config_mod

config_mod.settings.DATABASE_URL = _TEST_DB_URL
database_mod.engine = create_engine(_TEST_DB_URL, connect_args={"check_same_thread": False}, echo=False)
database_mod.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=database_mod.engine)


@pytest.fixture(scope="session", autouse=True)
def _cleanup_temp_test_db():
    database_mod.Base.metadata.create_all(bind=database_mod.engine)
    database_mod.ensure_schema_updates(database_mod.engine)
    yield
    database_mod.engine.dispose()
    if os.path.exists(_TEST_DB_PATH):
        try:
            os.remove(_TEST_DB_PATH)
        except OSError:
            pass
