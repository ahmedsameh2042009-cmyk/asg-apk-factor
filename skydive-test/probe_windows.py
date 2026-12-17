"""Runs the ASG SKYDIVE package exactly as delivered, on a real Windows desktop.

Nothing in pkg/ is edited. This file only imports it, calls it, and records
what happened. Every section is independent: one failing does not stop the rest.
"""
import os, sys, re, json, time, wave, ctypes, subprocess, threading, traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
PKG = HERE / "pkg"
ART = HERE / "artifacts"
ART.mkdir(exist_ok=True)
sys.path.insert(0, str(PKG))

def log(*a):
    print(" ".join(str(x) for x in a), flush=True)

def section(t):
    log("\n===== " + t)

def shot(name):
    try:
        import mss
        from PIL import Image
        with mss.mss() as sct:
            m = sct.grab(sct.monitors[1])
            Image.frombytes("RGB", m.size, m.rgb).save(str(ART / (name + ".png")))
        log("   [screenshot saved:", name + ".png]")
    except Exception as e:
        log("   [screenshot failed:", e, "]")

def top_windows():
    from ctypes import wintypes
    u = ctypes.windll.user32
    res = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        if u.IsWindowVisible(h):
            n = u.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1)
                u.GetWindowTextW(h, b, n + 1)
                c = ctypes.create_unicode_buffer(256)
                u.GetClassNameW(h, c, 256)
                res.append((h, b.value, c.value))
        return True
    u.EnumWindows(cb, 0)
    return res

def find_hwnd(word):
    for h, t, c in top_windows():
        if word.lower() in t.lower():
            return h, t, c
    return None, None, None

def focus(hwnd):
    try:
        ctypes.windll.user32.ShowWindow(hwnd, 9)
        ctypes.windll.user32.SetForegroundWindow(hwnd)
        time.sleep(0.6)
    except Exception as e:
        log("   [focus failed:", e, "]")

def read_field(hwnd):
    try:
        from pywinauto import Application
        app = Application(backend="uia").connect(handle=hwnd, timeout=10)
        win = app.window(handle=hwnd)
        for ct in ("Edit", "Document"):
            try:
                for e in win.descendants(control_type=ct):
                    for getter in ("get_value", "window_text"):
                        try:
                            v = getattr(e, getter)()
                            if isinstance(v, str):
                                return v
                        except Exception:
                            pass
            except Exception:
                pass
    except Exception as e:
        log("   [uia read failed:", str(e)[:160], "]")
    try:
        import pyperclip
        pyperclip.copy("<<empty>>")
        focus(hwnd)
        import pyautogui
        pyautogui.hotkey("ctrl", "a"); time.sleep(0.2)
        pyautogui.hotkey("ctrl", "c"); time.sleep(0.4)
        return pyperclip.paste()
    except Exception as e:
        return "<clipboard read failed: %s>" % str(e)[:120]

GOAL = os.environ.get("SKYDIVE_GOAL", "افتح Notepad واكتب فيه: ASG SKYDIVE TEST")

# ---------------------------------------------------------------- 1
section("1. WHAT THE PACKAGE CAN DO, READ FROM ITS OWN CODE")
try:
    agent_src = (PKG / "asg_skydive" / "agent.py").read_text(encoding="utf-8")
    comp_src = (PKG / "asg_skydive" / "computer.py").read_text(encoding="utf-8")
    types = sorted(set(re.findall(r"^\s*([a-z_]+)(?:/[a-z_]+)*:", agent_src, re.M)))
    allowed = re.findall(r"^(click|double_click|right_click|type_text|press_key|hotkey|scroll|open_url|start_search|wait|ask_user|finish)", agent_src, re.M)
    log("   action types the model may choose:", sorted(set(allowed)))
    log("   files:", sorted(p.name for p in (PKG / "asg_skydive").glob("*.py")))
    whole = "\n".join(p.read_text(encoding="utf-8", errors="ignore") for p in PKG.rglob("*.py"))
    for needle in ("uia", "AutomationElement", "ElementFromHandle", "GetWindowText", "control_type",
                   "descendants(", "SetForegroundWindow", "pywinauto", "dpi", "DpiAwareness"):
        log("   package mentions %-18s : %d" % (needle, len(re.findall(re.escape(needle), whole, re.I))))
    log("   click implementation:", [l.strip() for l in comp_src.splitlines() if "pyautogui.click" in l])
    log("   typing implementation:", [l.strip() for l in comp_src.splitlines() if "pyperclip.copy" in l or "hotkey(\"ctrl\", \"v\")" in l])
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 2
section("2. SCREEN, DPI AND THE COORDINATE MAPPING")
try:
    import ctypes
    aw = ctypes.c_int(0)
    ctypes.windll.shcore.GetProcessDpiAwareness(None, ctypes.byref(aw))
    log("   process DPI awareness before Qt:", aw.value)
    from PySide6.QtWidgets import QApplication
    app = QApplication(sys.argv)
    ctypes.windll.shcore.GetProcessDpiAwareness(None, ctypes.byref(aw))
    log("   process DPI awareness after Qt:", aw.value, "(2 = per monitor)")
    import pyautogui, mss
    log("   pyautogui.size() (what clicks are computed from):", pyautogui.size())
    with mss.mss() as sct:
        log("   mss monitor 1 (what the model sees):", sct.monitors[1]["width"], "x", sct.monitors[1]["height"])
    from asg_skydive.computer import _point
    log("   _point(500,500) ->", _point(500, 500), " _point(1000,1000) ->", _point(1000, 1000))
    log("   system DPI:", ctypes.windll.user32.GetDpiForSystem())
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 3
section("3. DOES THE APP OPEN, AS WRITTEN")
proc = None
try:
    proc = subprocess.Popen([sys.executable, "main.py"], cwd=str(PKG),
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(15)
    h, t, c = find_hwnd("ASG SKYDIVE")
    log("   process alive:", proc.poll() is None, " pid:", proc.pid)
    log("   window found:", bool(h), " title:", t, " class:", c)
    if h:
        log("   VISIBLE:", bool(ctypes.windll.user32.IsWindowVisible(h)))
        shot("3_app_window")
    if proc.poll() is not None:
        log("   stdout:", proc.stdout.read().decode("utf-8", "replace")[-1500:])
        log("   stderr:", proc.stderr.read().decode("utf-8", "replace")[-3000:])
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 4
section("4. TYPING INTO A REAL FIELD, AND WHERE THE TEXT ACTUALLY LANDS")
try:
    from asg_skydive import computer
    n1 = subprocess.Popen(["notepad.exe"]); time.sleep(5)
    h1, t1, c1 = find_hwnd("Notepad") if find_hwnd("Notepad")[0] else find_hwnd("مفكرة")
    log("   first notepad window:", bool(h1), t1)
    focus(h1)
    t0 = time.time()
    res = computer.execute({"type": "type_text", "text": "MARKER-ONE-111"})
    log("   execute(type_text) ->", res, " in %.1fs" % (time.time() - t0))
    time.sleep(1)
    log("   notepad #1 now holds:", repr(read_field(h1))[:200])
    shot("4_after_typing")

    n2 = subprocess.Popen(["notepad.exe"]); time.sleep(5)
    cands = [x for x in top_windows() if "notepad" in x[1].lower()]
    log("   notepad windows open:", [(x[0], x[1]) for x in cands])
    if len(cands) >= 2:
        h2 = cands[-1][0]
        focus(h2)
        log("   focus is now on the SECOND window:", find_hwnd("Notepad")[1])
        res = computer.execute({"type": "type_text", "text": "MARKER-TWO-222"})
        time.sleep(1)
        log("   window #1 holds:", repr(read_field(h1))[:200])
        log("   window #2 holds:", repr(read_field(h2))[:200])
        shot("4_focus_test")
    for p in (n1, n2):
        try: p.terminate()
        except Exception: pass
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 5
section("5. CLICKING: WHAT THE PACKAGE CAN AND CANNOT EXPRESS")
try:
    from asg_skydive import computer
    log("   the only click actions take x,y as 0..1000 screen ratios; there is no target name in the schema")
    log("   execute(click at 50%,50%) ->", computer.execute({"type": "click", "x": 500, "y": 500}))
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 6
section("6. THE KEY: BAD KEY AND REAL KEY")
try:
    from asg_skydive.credentials import validate_and_store, get_api_key
    ok, msg = validate_and_store("AIza" + "B" * 35)
    log("   bad key ->", ok, "|", msg)
    real = os.environ.get("GEMINI_KEY", "").strip()
    log("   a real key was provided to this run:", bool(real))
    if real:
        t0 = time.time()
        ok, msg = validate_and_store(real)
        log("   real key ->", ok, "|", msg, " in %.1fs" % (time.time() - t0))
        log("   key now readable back from Windows credential store:", bool(get_api_key()))
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 7
section("7. THE REAL TASK LOOP, END TO END")
try:
    from asg_skydive.engine import TaskEngine, TaskSignals
    got = {"approved_asked": 0}
    sig = TaskSignals()
    sig.status.connect(lambda s: log("   STATUS:", s))
    sig.finished.connect(lambda s: log("   FINISHED:", s))
    def on_confirm(q, payload):
        got["approved_asked"] += 1
        log("   CONFIRMATION ASKED:", q)
        payload[1]["approved"] = False
        payload[0].set()
    sig.confirmation.connect(on_confirm)
    eng = TaskEngine(sig, "أحمد")
    log("   goal:", GOAL)
    th = threading.Thread(target=eng.run, args=(GOAL,), daemon=True)
    t0 = time.time()
    th.start()
    th.join(timeout=300)
    if th.is_alive():
        log("   still running after 300s -> stopping")
        eng.stop(); th.join(timeout=60)
    log("   loop took %.1fs" % (time.time() - t0))
    shot("7_after_loop")
    h, t, c = find_hwnd("Notepad")
    if h:
        log("   notepad window after the loop:", t)
        log("   notepad holds:", repr(read_field(h))[:300])
    log("   windows on screen now:", [x[1] for x in top_windows()][:25])
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- 8
section("8. THE VOICE STACK ON THIS MACHINE")
try:
    from faster_whisper import WhisperModel
    wav = ART / "silence.wav"
    with wave.open(str(wav), "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(16000)
        wf.writeframes(b"\x00\x00" * 16000 * 2)
    t0 = time.time()
    m = WhisperModel("base", device="cpu", compute_type="int8")
    log("   model loaded in %.1fs" % (time.time() - t0))
    t0 = time.time()
    segs = list(m.transcribe(str(wav), language="ar", vad_filter=True)[0])
    log("   2s clip transcribed in %.1fs -> segments:" % (time.time() - t0), len(segs))
except Exception:
    log(traceback.format_exc())

# ---------------------------------------------------------------- end
section("DONE")
try:
    if proc and proc.poll() is None:
        proc.terminate()
except Exception:
    pass
log("artifacts:", [p.name for p in ART.iterdir()])
