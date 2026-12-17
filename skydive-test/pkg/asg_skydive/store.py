import sqlite3, time
from .config import DB_PATH

def _connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute("""CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        goal TEXT NOT NULL, status TEXT NOT NULL,
        step INTEGER DEFAULT 0, log TEXT DEFAULT '',
        created REAL, updated REAL
    )""")
    return con

def create_task(goal):
    now = time.time()
    with _connect() as con:
        cur = con.execute(
            "INSERT INTO tasks(goal,status,step,log,created,updated) VALUES(?,?,?,?,?,?)",
            (goal, "running", 0, "", now, now)
        )
        return cur.lastrowid

def update_task(task_id, status, step, line):
    with _connect() as con:
        row = con.execute("SELECT log FROM tasks WHERE id=?", (task_id,)).fetchone()
        old = row[0] if row else ""
        new = (old + "\\n" + line)[-20000:]
        con.execute("UPDATE tasks SET status=?,step=?,log=?,updated=? WHERE id=?",
                    (status, step, new, time.time(), task_id))
