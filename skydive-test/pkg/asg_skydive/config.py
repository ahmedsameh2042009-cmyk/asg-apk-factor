from pathlib import Path
import json
from PySide6.QtCore import QStandardPaths

APP_DIR = Path(QStandardPaths.writableLocation(
    QStandardPaths.StandardLocation.AppDataLocation
)) / "ASG_SKYDIVE"
APP_DIR.mkdir(parents=True, exist_ok=True)
CONFIG_PATH = APP_DIR / "settings.json"
DB_PATH = APP_DIR / "tasks.sqlite3"

DEFAULTS = {
    "user_name": "",
    "whisper_model": "base",
    "max_steps": 40,
    "max_minutes": 12,
    "silence_seconds": 1.35,
}

def load_config():
    data = DEFAULTS.copy()
    try:
        if CONFIG_PATH.exists():
            data.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
    except Exception:
        pass
    return data

def save_config(data):
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
