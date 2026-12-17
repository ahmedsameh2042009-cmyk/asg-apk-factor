"""Second run: the task loop, with the signals delivered directly so the log is real."""
import os, sys, time, ctypes, threading, traceback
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
            m = sct.grab(sct.monitors[1])
            Image.frombytes("RGB", m.size, m.rgb).save(str(ART / (name + ".png")))
        log("   [screenshot:", name + ".png]")
    except Exception as e:
        log("   [screenshot failed:", e, "]")

def wins():
    from ctypes import wintypes
    u = ctypes.windll.user32
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        if u.IsWindowVisible(h):
            n = u.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1); u.GetWindowTextW(h, b, n + 1)
                out.append((h, b.value))
        return True
    u.EnumWindows(cb, 0)
    return out

def notepads():
    return [(h, t) for h, t in wins() if "notepad" in t.lower()]

def text_of(hwnd):
    try:
        from pywinauto import Application
        app = Application(backend="win32").connect(handle=hwnd, timeout=5)
        dlg = app.window(handle=hwnd)
        for c in dlg.children():
            if c.class_name().lower() in ("edit", "richedit50w", "richeditd2d100"):
                return c.window_text()
    except Exception as e:
        return "<win32 read failed: %s>" % str(e)[:100]
    return "<no edit control found>"

def focus(hwnd):
    ctypes.windll.user32.ShowWindow(hwnd, 9)
    ctypes.windll.user32.SetForegroundWindow(hwnd)
    time.sleep(0.7)

def fg():
    h = ctypes.windll.user32.GetForegroundWindow()
    for x, t in wins():
        if x == h:
            return t
    return "?"

section("A. STORING THE KEY")
from asg_skydive.credentials import validate_and_store, get_api_key
real = os.environ.get("GEMINI_KEY", "").strip()
log("   key provided:", bool(real))
if real:
    t0 = time.time()
    ok, msg = validate_and_store(real)
    log("   ->", ok, "|", msg, "| %.1fs" % (time.time() - t0))
log("   key readable:", bool(get_api_key()))

section("B. WHICH WINDOW RECEIVES TYPING")
from asg_skydive import computer
try:
    p1 = __import__("subprocess").Popen(["notepad.exe"]); time.sleep(6)
    p2 = __import__("subprocess").Popen(["notepad.exe"]); time.sleep(6)
    np = notepads()
    log("   notepad windows:", np)
    if len(np) >= 2:
        hA, hB = np[0][0], np[1][0]
        focus(hA); log("   focused A; foreground now:", fg())
        computer.execute({"type": "type_text", "text": "AAA"})
        time.sleep(1)
        focus(hB); log("   focused B; foreground now:", fg())
        computer.execute({"type": "type_text", "text": "BBB"})
        time.sleep(1)
        log("   A holds:", repr(text_of(hA)))
        log("   B holds:", repr(text_of(hB)))
        log("   -> typing follows whatever window has focus; the package never sets focus itself")
    for p in (p1, p2):
        try: p.terminate()
        except Exception: pass
except Exception:
    log(traceback.format_exc())

section("C. THE REAL TASK LOOP")
GOAL = os.environ.get("SKYDIVE_GOAL") or "افتح Notepad واكتب فيه: ASG SKYDIVE TEST"
try:
    from PySide6.QtWidgets import QApplication
    from PySide6.QtCore import Qt
    app = QApplication(sys.argv)
    from asg_skydive.engine import TaskEngine, TaskSignals
    sig = TaskSignals()
    D = Qt.ConnectionType.DirectConnection
    t_start = time.time()
    sig.status.connect(lambda s: log("   [%5.1fs] STATUS: %s" % (time.time() - t_start, s)), D)
    sig.finished.connect(lambda s: log("   [%5.1fs] FINISHED: %s" % (time.time() - t_start, s)), D)
    def on_confirm(q, payload):
        log("   [%5.1fs] CONFIRMATION ASKED: %s" % (time.time() - t_start, q))
        payload[1]["approved"] = False
        payload[0].set()
    sig.confirmation.connect(on_confirm, D)
    eng = TaskEngine(sig, "أحمد")
    log("   goal:", GOAL)
    log("   foreground before the loop:", fg())
    th = threading.Thread(target=eng.run, args=(GOAL,), daemon=True)
    th.start()
    th.join(timeout=280)
    if th.is_alive():
        log("   still running after 280s -> stopping")
        eng.stop(); th.join(timeout=60)
    log("   total %.1fs" % (time.time() - t_start))
    shot("C_after_loop")
    np = notepads()
    log("   notepad windows now:", np)
    for h, t in np:
        log("   ", t, "holds:", repr(text_of(h))[:200])
    log("   windows on screen:", [t for _, t in wins()][:20])
except Exception:
    log(traceback.format_exc())

section("DONE")
