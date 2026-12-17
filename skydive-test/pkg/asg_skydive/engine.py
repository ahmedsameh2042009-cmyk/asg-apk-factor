import time
from PySide6.QtCore import QObject, Signal
from .agent import GeminiAgent
from .computer import execute
from .store import create_task, update_task
from .config import load_config

class TaskSignals(QObject):
    status = Signal(str)
    confirmation = Signal(str, object)
    finished = Signal(str)

class TaskEngine:
    def __init__(self, signals, user_name):
        self.signals = signals
        self.user_name = user_name
        self.stop_requested = False
        self.pending_event = None

    def stop(self):
        self.stop_requested = True
        if self.pending_event:
            self.pending_event.set()

    def _ask(self, question):
        event = __import__("threading").Event()
        box = {"approved": False}
        self.pending_event = event
        self.signals.confirmation.emit(question, (event, box))
        event.wait(timeout=300)
        self.pending_event = None
        return box["approved"]

    def run(self, goal):
        task_id = create_task(goal)
        cfg = load_config()
        max_steps = int(cfg.get("max_steps", 40))
        deadline = time.monotonic() + int(cfg.get("max_minutes", 12)) * 60
        last_result = "بداية المهمة."
        try:
            agent = GeminiAgent()
            for step in range(1, max_steps + 1):
                if self.stop_requested or time.monotonic() >= deadline:
                    break
                self.signals.status.emit(f"أحلل الشاشة — خطوة {step}/{max_steps}")
                plan = agent.next_step(goal, self.user_name, step, last_result)
                action = plan["action"]
                kind = str(action.get("type", ""))
                say = str(plan.get("say", "")).strip()
                self.signals.status.emit((say or f"الخطوة {step}: {kind}")[:90])

                if plan.get("done") or kind == "finish":
                    reason = str(action.get("reason", "اكتملت المهمة وفق ما ظهر على الشاشة."))
                    update_task(task_id, "completed", step, reason)
                    self.signals.finished.emit(reason)
                    return

                if kind == "ask_user":
                    question = str(action.get("question", "أحتاج تدخلك لإكمال المهمة."))
                    if not self._ask(question):
                        update_task(task_id, "paused", step, "توقفت بانتظار المستخدم: " + question)
                        self.signals.finished.emit("توقفت المهمة وتحتاج تدخلك: " + question)
                        return
                    last_result = "المستخدم أكد المتابعة."
                    update_task(task_id, "running", step, last_result)
                    continue

                last_result = execute(action)
                update_task(task_id, "running", step, f"{kind}: {last_result}")
                time.sleep(1.1)

            msg = "تم إيقاف المهمة." if self.stop_requested else "وصلت المهمة إلى حد الخطوات أو الوقت؛ سجلها محفوظ."
            update_task(task_id, "paused", step if 'step' in locals() else 0, msg)
            self.signals.finished.emit(msg)
        except Exception as exc:
            update_task(task_id, "paused", step if 'step' in locals() else 0, "خطأ: " + str(exc))
            self.signals.finished.emit("توقفت المهمة بسبب خطأ: " + str(exc)[:220])
