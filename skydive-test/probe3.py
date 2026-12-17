"""Third run: pin down the model the agent actually asks for, then run the task loop."""
import os, sys, time, ctypes, threading, traceback, subprocess
from pathlib import Path
HERE = Path(__file__).resolve().parent
PKG = HERE / "pkg"
ART = HERE / "artifacts"; ART.mkdir(exist_ok=True)
sys.path.insert(0, str(PKG))
def log(*a): print(" ".join(str(x) for x in a), flush=True)
def section(t): log("\n===== " + t)
def shot(name):
    try:
        import mss
        from PIL import Image
        with mss.mss() as sct:
            m = sct.grab(sct.monitors[1]); Image.frombytes("RGB", m.size, m.rgb).save(str(ART / (name + ".png")))
        log("   [screenshot:", name + ".png]")
    except Exception as e: log("   [shot failed:", e, "]")
def wins():
    from ctypes import wintypes
    u = ctypes.windll.user32; out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        if u.IsWindowVisible(h):
            n = u.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1); u.GetWindowTextW(h, b, n + 1); out.append((h, b.value))
        return True
    u.EnumWindows(cb, 0); return out
def text_of(hwnd):
    try:
        from pywinauto import Application
        dlg = Application(backend="win32").connect(handle=hwnd, timeout=5).window(handle=hwnd)
        for c in dlg.children():
            if c.class_name().lower().startswith(("edit", "richedit")):
                return c.window_text()
    except Exception as e: return "<read failed %s>" % str(e)[:80]
    return "<no edit>"

section("1. THE MODEL THE AGENT WILL ASK FOR")
from asg_skydive import credentials
real = os.environ.get("GEMINI_KEY", "").strip()
t0 = time.time(); ok, msg = credentials.validate_and_store(real)
log("   validate_and_store ->", ok, "|", msg, "| %.1fs" % (time.time() - t0))
log("   get_api_key present:", bool(credentials.get_api_key()))
log("   get_model() returns:", repr(credentials.get_model()))
from asg_skydive.agent import GeminiAgent
try:
    a = GeminiAgent()
    log("   GeminiAgent.model ->", repr(a.model))
except Exception:
    log(traceback.format_exc())

section("2. ONE REAL STEP OF THE LOOP")
GOAL = "افتح Notepad واكتب فيه: ASG SKYDIVE TEST"
try:
    p = subprocess.Popen(["notepad.exe"]); time.sleep(5)
    from PySide6.QtWidgets import QApplication
    from PySide6.QtCore import Qt
    app = QApplication(sys.argv)
    from asg_skydive.engine import TaskEngine, TaskSignals
    sig = TaskSignals(); D = Qt.ConnectionType.DirectConnection
    t_start = time.time()
    sig.status.connect(lambda s: log("   [%5.1fs] STATUS: %s" % (time.time() - t_start, s)), D)
    sig.finished.connect(lambda s: log("   [%5.1fs] FINISHED: %s" % (time.time() - t_start, s)), D)
    def on_confirm(q, payload):
        log("   [%5.1fs] CONFIRM: %s" % (time.time() - t_start, q))
        payload[1]["approved"] = False; payload[0].set()
    sig.confirmation.connect(on_confirm, D)
    eng = TaskEngine(sig, "أحمد")
    log("   goal:", GOAL)
    th = threading.Thread(target=eng.run, args=(GOAL,), daemon=True); th.start()
    th.join(timeout=240)
    if th.is_alive():
        log("   still running at 240s -> stop()"); eng.stop(); th.join(timeout=60)
    log("   total %.1fs" % (time.time() - t_start))
    shot("3_after_loop")
    np = [(h, t) for h, t in wins() if "notepad" in t.lower()]
    log("   notepad windows:", np)
    for h, t in np:
        log("   ", t, "holds:", repr(text_of(h))[:200])
    log("   windows now:", [t for _, t in wins()][:15])
except Exception:
    log(traceback.format_exc())
section("DONE")
