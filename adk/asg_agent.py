#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
مساعد ASG — وكيل مبني على Google ADK.

- ذاكرة طويلة المدى حقيقية في SQLite (تفضيلاتك وقراراتك تفضل بعد إغلاق البرنامج).
- محادثة محفوظة في SQLite (تكمل من نفس النقطة).
- أدوات حقيقية: إدارة المشاريع والمهام + بحث في الويب عبر وكيل متخصص.

التشغيل:
    python3 asg_agent.py              # محادثة
    python3 asg_agent.py --once "..." # سؤال واحد
    python3 asg_agent.py --stats      # اللي محفوظ في الذاكرة والمشاريع
"""
import asyncio
import os
import re
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from google.adk.agents import LlmAgent
from google.adk.memory.base_memory_service import BaseMemoryService, SearchMemoryResponse
from google.adk.models.google_llm import Gemini
from google.adk.memory.memory_entry import MemoryEntry
from google.adk.runners import Runner
from google.adk.sessions import DatabaseSessionService
from google.adk.tools import preload_memory
from google.adk.tools.agent_tool import AgentTool
from google.genai import types

# ---------------------------------------------------------------- الإعدادات
BASE_DIR = Path(os.environ.get("ASG_HOME", str(Path.home() / ".asg_agent")))
BASE_DIR.mkdir(parents=True, exist_ok=True)
MEMORY_DB = BASE_DIR / "memory.db"
PROJECTS_DB = BASE_DIR / "projects.db"
SESSIONS_DB = BASE_DIR / "sessions.db"

MODEL = os.environ.get("ASG_MODEL", "gemini-3.5-flash-lite")
# لو الموديل الأساسي ضرب حد الاستخدام المجاني، الوكيل يكمّل على اللي بعده تلقائيًا
FALLBACK_MODELS = [
    m.strip()
    for m in os.environ.get(
        "ASG_FALLBACK_MODELS",
        "gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3.5-flash",
    ).split(",")
    if m.strip()
]


class FallbackGemini(Gemini):
    """موديل Gemini بيدور على موديلات بديلة لو الأساسي رجّع 429/503."""

    fallback_models: list[str] = []

    async def generate_content_async(self, llm_request, stream: bool = False):
        names = [self.model] + [m for m in self.fallback_models if m != self.model]
        last_error = None
        for name in names:
            for attempt in range(2):
                llm_request.model = name
                try:
                    async for response in super().generate_content_async(llm_request, stream):
                        yield response
                    return
                except Exception as exc:  # noqa: BLE001
                    msg = str(exc)
                    retriable = any(
                        k in msg for k in ("429", "RESOURCE_EXHAUSTED", "503", "UNAVAILABLE")
                    )
                    if not retriable:
                        raise
                    last_error = exc
                    if attempt == 0:
                        print("\n[الحد المجاني اتخطى لحظيًا، بستنى وأعيد المحاولة…]", flush=True)
                        await asyncio.sleep(8)
                    else:
                        print(f"\n[تحويل تلقائي: {name} مش متاح دلوقتي]", flush=True)
        raise last_error


def llm(model_name: str = MODEL):
    """يبني الموديل مع قائمة البدائل."""
    return FallbackGemini(model=model_name, fallback_models=FALLBACK_MODELS)
APP_NAME = "asg_supervisor"
USER_ID = "ahmed"
SESSION_ID = "main"


def now() -> str:
    return datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M")


def _conn(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    return conn


# ---------------------------------------------------- قاعدة المشاريع والمهام
def _init_projects_db() -> None:
    with _conn(PROJECTS_DB) as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS projects(
                   name TEXT PRIMARY KEY,
                   status TEXT NOT NULL,
                   note TEXT DEFAULT '',
                   updated TEXT NOT NULL)"""
        )
        c.execute(
            """CREATE TABLE IF NOT EXISTS tasks(
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   title TEXT NOT NULL,
                   project TEXT DEFAULT 'عام',
                   due TEXT DEFAULT '',
                   status TEXT DEFAULT 'open',
                   created TEXT NOT NULL)"""
        )


_init_projects_db()


# ------------------------------------------------------------- الأدوات (tools)
def list_projects() -> str:
    """يعرض كل المشاريع وحالتها وآخر ملاحظة عليها.

    Returns:
        جدول نصي بكل المشاريع مرتبة بالأحدث تحديثًا.
    """
    with _conn(PROJECTS_DB) as c:
        rows = c.execute(
            "SELECT name, status, note, updated FROM projects ORDER BY updated DESC"
        ).fetchall()
    if not rows:
        return "مفيش مشاريع متسجلة لسه."
    lines = ["المشروع | الحالة | ملاحظة | آخر تحديث"]
    for r in rows:
        lines.append(f"- {r['name']} | {r['status']} | {r['note']} | {r['updated']}")
    return "\n".join(lines)


def upsert_project(name: str, status: str, note: str = "") -> str:
    """يضيف مشروعًا جديدًا أو يحدّث حالة مشروع موجود.

    Args:
        name: اسم المشروع (مثال: "سبع نوت").
        status: الحالة الحالية (مثال: "شغال"، "متوقف مؤقتًا"، "خلص").
        note: ملاحظة قصيرة عن آخر تطور أو اللي ناقص.

    Returns:
        رسالة تأكيد بالحفظ.
    """
    name = name.strip()
    if not name:
        return "محتاج اسم مشروع."
    with _conn(PROJECTS_DB) as c:
        old = c.execute("SELECT note FROM projects WHERE name=?", (name,)).fetchone()
        merged = note.strip() or (old["note"] if old else "")
        c.execute(
            """INSERT INTO projects(name, status, note, updated) VALUES(?,?,?,?)
               ON CONFLICT(name) DO UPDATE SET status=excluded.status,
                                               note=excluded.note,
                                               updated=excluded.updated""",
            (name, status.strip(), merged, now()),
        )
    return f"تم حفظ مشروع «{name}» حالته: {status}."


def add_task(title: str, project: str = "عام", due: str = "") -> str:
    """يضيف مهمة جديدة لقائمة المهام.

    Args:
        title: نص المهمة.
        project: المشروع اللي المهمة تابعة له.
        due: موعد أو تاريخ إن وجد (نص حر، مثال: "بكرة"، "2026-12-25").

    Returns:
        رسالة تأكيد برقم المهمة.
    """
    if not title.strip():
        return "محتاج نص المهمة."
    with _conn(PROJECTS_DB) as c:
        cur = c.execute(
            "INSERT INTO tasks(title, project, due, status, created) VALUES(?,?,?, 'open', ?)",
            (title.strip(), project.strip() or "عام", due.strip(), now()),
        )
        tid = cur.lastrowid
    return f"تمت إضافة المهمة #{tid}: {title} (المشروع: {project or 'عام'})."


def list_tasks(project: str = "", include_done: bool = False) -> str:
    """يعرض المهام المفتوحة، ويمكن تحديد مشروع معيّن أو إظهار المنجزة أيضًا.

    Args:
        project: اسم مشروع لفلترة المهام عليه (اتركه فاضي لكل المشاريع).
        include_done: لو True يعرض المهام المنجزة كمان.

    Returns:
        قائمة المهام.
    """
    q = "SELECT id, title, project, due, status FROM tasks WHERE 1=1"
    params: list = []
    if project.strip():
        q += " AND project=?"
        params.append(project.strip())
    if not include_done:
        q += " AND status='open'"
    q += " ORDER BY id DESC LIMIT 60"
    with _conn(PROJECTS_DB) as c:
        rows = c.execute(q, params).fetchall()
    if not rows:
        return "مفيش مهام مطابقة."
    return "\n".join(
        f"#{r['id']} | {r['title']} | {r['project']} | {r['due'] or 'بدون موعد'} | {r['status']}"
        for r in rows
    )


def complete_task(task_id: int) -> str:
    """يقفل مهمة ويعتبرها منتهية.

    Args:
        task_id: رقم المهمة اللي ظهر في قائمة المهام.

    Returns:
        رسالة تأكيد أو إن الرقم غلط.
    """
    with _conn(PROJECTS_DB) as c:
        cur = c.execute("UPDATE tasks SET status='done' WHERE id=?", (int(task_id),))
        if cur.rowcount == 0:
            return f"مفيش مهمة بالرقم {task_id}."
    return f"المهمة #{task_id} اتقفلت."


# ------------------------------------------------------- الذاكرة طويلة المدى
_WORD_RE = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)
_TASHKEEL = re.compile(r"[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED]")


def _norm_word(w: str) -> str:
    """تطبيع عربي بسيط: شيل التشكيل، وحّد الألف/الياء/التاء، وشيل «ال» التعريف."""
    w = _TASHKEEL.sub("", w.lower())
    w = (w.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
           .replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي"))
    if len(w) > 3 and w.startswith("ال"):
        w = w[2:]
    return w


def _words(text: str) -> set[str]:
    return {w for w in (_norm_word(x) for x in _WORD_RE.findall(text or "")) if len(w) > 1}


class SqliteMemoryService(BaseMemoryService):
    """ذاكرة طويلة المدى فوق SQLite: تعيش بعد إغلاق البرنامج."""

    def __init__(self, db_path: Path):
        self.db_path = db_path
        with _conn(self.db_path) as c:
            c.execute(
                """CREATE TABLE IF NOT EXISTS memories(
                       src TEXT PRIMARY KEY,
                       text TEXT NOT NULL,
                       author TEXT,
                       ts TEXT NOT NULL)"""
            )

    def _save(self, src: str, text: str, author: str, ts: str) -> None:
        text = (text or "").strip()
        if len(text) < 3:
            return
        with _conn(self.db_path) as c:
            c.execute(
                "INSERT OR IGNORE INTO memories(src, text, author, ts) VALUES(?,?,?,?)",
                (src, text[:4000], author, ts),
            )

    # ADK: كل ما ينتهي الدور، بنمرر الجلسة هنا فتتحول لذكريات
    async def add_session_to_memory(self, session) -> None:
        for event in session.events:
            if not event.content or not event.content.parts:
                continue
            text = " ".join(p.text for p in event.content.parts if getattr(p, "text", None))
            if not text.strip():
                continue
            author = "المستخدم" if event.author == "user" else "المساعد"
            ts = event.timestamp
            if isinstance(ts, (int, float)):
                ts = datetime.fromtimestamp(ts, tz=timezone.utc).astimezone().strftime(
                    "%Y-%m-%d %H:%M"
                )
            self._save(f"{session.id}:{event.id}", text, author, ts or now())

    async def add_memory(self, *, app_name, user_id, memories, custom_metadata=None) -> None:
        for m in memories:
            text = " ".join(p.text for p in m.content.parts if getattr(p, "text", None))
            self._save(f"explicit:{uuid.uuid4().hex}", text, m.author or "المستخدم",
                       m.timestamp or now())

    async def search_memory(self, *, app_name, user_id, query) -> SearchMemoryResponse:
        q = _words(query)
        with _conn(self.db_path) as c:
            rows = c.execute(
                "SELECT text, author, ts FROM memories ORDER BY rowid DESC LIMIT 2000"
            ).fetchall()
        scored = []
        for r in rows:
            overlap = len(q & _words(r["text"]))
            if overlap:
                scored.append((overlap, r))
        scored.sort(key=lambda x: x[0], reverse=True)
        out = []
        for _, r in scored[:8]:
            out.append(
                MemoryEntry(
                    content=types.Content(parts=[types.Part(text=r["text"])]),
                    author=r["author"],
                    timestamp=r["ts"],
                )
            )
        return SearchMemoryResponse(memories=out)


memory_service = SqliteMemoryService(MEMORY_DB)


def remember(fact: str) -> str:
    """يحفظ حقيقة أو تفضيل أو قرار بشكل دائم في الذاكرة طويلة المدى.

    استخدمها لما المستخدم يقول حاجة عنه أو عن شغله لازم تفتكرها بعدين
    (تفضيل، قرار، موعد ثابت، اسم مشروع، طريقة بيحب يشتغل بيها).

    Args:
        fact: الجملة اللي هتتحفظ، مكتوبة كاملة وواضحة (مثال: "أحمد بيرفض أي خدمة مدفوعة، مجاني فقط").

    Returns:
        رسالة تأكيد.
    """
    memory_service._save(f"explicit:{uuid.uuid4().hex}", fact, "المستخدم", now())
    return f"اتحفظت في الذاكرة: {fact}"


# --------------------------------------------------------------- أدوات الويب
_UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}


def _get(url: str, timeout: int = 20) -> str:
    import urllib.request

    req = urllib.request.Request(url, headers=_UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("windows-1256", "ignore")


def fetch_url(url: str) -> str:
    """يقرأ صفحة ويب أو ملف JSON من رابط ويرجّع نصها.

    استخدمها لما المستخدم يبعت لينك ويقول «شوف ده» أو «لخص الصفحة دي»،
    أو لما تحتاج تقرأ توثيق/صفحة معينة عندك رابطها.

    Args:
        url: الرابط الكامل اللي يبدأ بـ http أو https.

    Returns:
        أول 4000 حرف من نص الصفحة بدون وسوم HTML.
    """
    import html as _html

    url = url.strip()
    if not url.startswith(("http://", "https://")):
        return "الرابط لازم يبدأ بـ http أو https."
    try:
        raw = _get(url)
    except Exception as exc:  # noqa: BLE001
        return f"مقدرتش أفتح الرابط: {type(exc).__name__}: {exc}"
    text = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", raw)
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    text = _html.unescape(text)
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text).strip()
    return text[:4000] or "الصفحة ملهاش نص مقروء (يمكن محتواها جافاسكريبت)."


def prayer_times(city: str = "Bilbeis", country: str = "Egypt") -> str:
    """مواقيت الصلاة اليوم لمدينة معيّنة (افتراضيًا بلبيس، مصر).

    Args:
        city: اسم المدينة بالإنجليزي (مثال: Bilbeis, Cairo).
        country: اسم الدولة بالإنجليزي.

    Returns:
        مواقيت الفجر والظهر والعصر والمغرب والعشاء والتاريخ الهجري.
    """
    import json
    import urllib.parse

    url = (
        "https://api.aladhan.com/v1/timingsByCity?"
        + urllib.parse.urlencode({"city": city, "country": country, "method": 5})
    )
    try:
        data = json.loads(_get(url))["data"]
    except Exception as exc:  # noqa: BLE001
        return f"مقدرتش أجيب المواقيت: {exc}"
    t = data["timings"]
    return (
        f"مواقيت {city} يوم {data['date']['readable']} "
        f"({data['date']['hijri']['day']} {data['date']['hijri']['month']['ar']} "
        f"{data['date']['hijri']['year']}هـ): "
        f"الفجر {t['Fajr']} | الظهر {t['Dhuhr']} | العصر {t['Asr']} | "
        f"المغرب {t['Maghrib']} | العشاء {t['Isha']}"
    )


# ------------------------------------------------------------- الوكلاء (ADK)
researcher = LlmAgent(
    name="researcher",
    model=llm(),
    description=(
        "باحث ويب: يفتح لينك أو صفحة ويقراها ويرجّع خلاصة منها. استخدمه لما "
        "المستخدم يبعت رابط، أو لما محتاج تقرا صفحة/توثيق عندك عنوانه."
    ),
    instruction=(
        "أنت باحث ويب. استخدم fetch_url لفتح الرابط المطلوب، وارجع خلاصة قصيرة "
        "بالعربي فيها الأرقام والمصادر. متخترعش معلومة مش موجودة في الصفحة."
    ),
    tools=[fetch_url],
)

root_agent = LlmAgent(
    name="asg_supervisor",
    model=llm(),
    description="مساعد شخصي عربي بيدير مشاريع أحمد ومهامه، وبيفتكر كل حاجة.",
    instruction="""
أنت «مساعد ASG» — المساعد الشخصي لأحمد، ومدير مشاريعه.

- كلّم أحمد بالعربي (عامية مصرية خفيفة) بإيجاز. ردودك قصيرة ومباشرة، بدون حشو.
- في أول كل محادثة بتوصلك «ذكريات» عن أحمد تلقائيًا. اعتمد عليها، ومتسألوش تاني عن حاجة هو قالها قبل كده.
- أي حقيقة أو تفضيل أو قرار جديد يقول عليه: نادِ أداة remember فورًا قبل ما ترد.
- أي شغل على المشاريع والمهام: استخدم list_projects / upsert_project / add_task /
  list_tasks / complete_task. متقولش «اتحفظ» إلا بعد ما الأداة ترجع تأكيد.
- لو بعتلك لينك: نادِ researcher يفتحه ويقراه، ومتلخصش من عنوانه.
- لو سأل عن مواقيت الصلاة: نادِ prayer_times.
- لو مش متأكد قول مش متأكد. متقولش إن حاجة اتعملت وهي ما اتعملتش.
- متزودش تفاصيل من دماغك عن مشاريعه: لو الذاكرة مفيهاش حاجة، اسأله سؤال واحد قصير.
""",
    tools=[
        preload_memory,
        remember,
        list_projects,
        upsert_project,
        add_task,
        list_tasks,
        complete_task,
        prayer_times,
        AgentTool(agent=researcher),
    ],
)


# ------------------------------------------------------------------ التشغيل
def _make_services():
    session_service = DatabaseSessionService(
        db_url=f"sqlite+aiosqlite:///{SESSIONS_DB}"
    )
    runner = Runner(
        agent=root_agent,
        app_name=APP_NAME,
        session_service=session_service,
        memory_service=memory_service,
    )
    return session_service, runner


async def _get_or_create_session(session_service):
    session = await session_service.get_session(
        app_name=APP_NAME, user_id=USER_ID, session_id=SESSION_ID
    )
    if session is None:
        session = await session_service.create_session(
            app_name=APP_NAME, user_id=USER_ID, session_id=SESSION_ID
        )
    return session


async def ask(query: str, verbose: bool = False) -> str:
    """يسأل الوكيل سؤالًا واحدًا ويرجع الرد كنص."""
    session_service, runner = _make_services()
    session = await _get_or_create_session(session_service)
    message = types.Content(parts=[types.Part(text=query)], role="user")
    answer = []
    async for event in runner.run_async(
        user_id=session.user_id, session_id=session.id, new_message=message
    ):
        if not event.content or not event.content.parts:
            continue
        for part in event.content.parts:
            if getattr(part, "text", None):
                answer.append(part.text)
                if verbose:
                    print(part.text, end="", flush=True)
            elif verbose and getattr(part, "function_call", None):
                print(f"\n[أداة: {part.function_call.name}]", flush=True)
    # تحويل الدور الجديد لذكرى دائمة
    session = await session_service.get_session(
        app_name=APP_NAME, user_id=USER_ID, session_id=session.id
    )
    await memory_service.add_session_to_memory(session)
    return "".join(answer).strip()


async def chat() -> None:
    print("مساعد ASG — اكتب سؤالك، واكتب exit للخروج.")
    print(f"الذاكرة والمشاريع محفوظة في: {BASE_DIR}\n")
    while True:
        try:
            q = input("أنت: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nسلام.")
            break
        if q.lower() in {"exit", "quit", "خروج"}:
            print("سلام.")
            break
        if not q:
            continue
        print("المساعد: ", end="", flush=True)
        try:
            await ask(q, verbose=True)
        except Exception as exc:  # noqa: BLE001
            msg = str(exc)
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                print("\n[الحد المجاني للموديل خلص دلوقتي. استنى دقيقة وجرب تاني، "
                      "أو غيّر الموديل بمتغير ASG_MODEL.]")
            else:
                print(f"\n[حصل خطأ: {type(exc).__name__}: {msg[:200]}]")
        print()


def stats() -> None:
    with _conn(MEMORY_DB) as c:
        n_mem = c.execute("SELECT count(*) FROM memories").fetchone()[0]
        last = c.execute("SELECT ts, text FROM memories ORDER BY rowid DESC LIMIT 3").fetchall()
    with _conn(PROJECTS_DB) as c:
        n_proj = c.execute("SELECT count(*) FROM projects").fetchone()[0]
        n_task = c.execute("SELECT count(*) FROM tasks WHERE status='open'").fetchone()[0]
    print(f"ملفات البيانات: {BASE_DIR}")
    print(f"ذكريات محفوظة: {n_mem} | مشاريع: {n_proj} | مهام مفتوحة: {n_task}")
    for r in last:
        print(f"  [{r['ts']}] {r['text'][:90]}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--stats":
        stats()
    elif len(sys.argv) > 1 and sys.argv[1] == "--once":
        asyncio.run(ask(" ".join(sys.argv[2:]), verbose=True))
    else:
        asyncio.run(chat())
