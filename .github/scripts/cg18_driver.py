import os, sys, time, json, glob, shutil, sqlite3, subprocess, traceback

def log(*a):
    try:
        print(*a, flush=True)
    except Exception:
        pass

import pyautogui
pyautogui.FAILSAFE = False
import uiautomation as auto
auto.SetGlobalSearchTimeout(3)

LOCAL = os.path.expandvars(r"%LOCALAPPDATA%")
PKG = os.path.join(LOCAL, r"Packages\YedRox.ContentGenerator_zhsygvggdkr1t")
APPR = os.path.join(PKG, r"LocalCache\Roaming\ContentGenerator")
CROP = (0, 0, 1024, 700)
MODELSRC = r"C:\models\kokoro"
CGAPP = r"C:\cgapp\ContentGenerator\ContentGenerator.exe"

TITLE = "Why the Sky Turns Red at Sunset"
TOPIC = "why the sky turns red at sunset"
PROMPT = ("Explain in simple, calm language why the sky turns red and orange at sunset. "
          "Cover two ideas only: at sunset sunlight travels through more of the atmosphere, and air "
          "molecules scatter blue light away so mostly red and orange reaches your eyes. Add one "
          "sentence about dust and particles making the red stronger. Under 110 words. No jargon, "
          "no greetings, no call to action.")
DESC = "A short, simple explanation of why the sky turns red at sunset."
TAGS = "#sunset #science #sky #weather #shorts"
KEYS = "sunset, rayleigh scattering, sky colour, science, shorts"

MEDIA_EXT = (".mp4", ".webm", ".mov", ".mkv", ".mp3", ".wav", ".m4a")
CANDIDATES = [
    APPR,
    os.path.join(os.path.expandvars(r"%APPDATA%"), "ContentGenerator"),
    os.path.join(LOCAL, "ContentGenerator"),
    os.path.join(LOCAL, r"YedRox\ContentGenerator"),
    os.path.join(os.path.expandvars(r"%APPDATA%"), r"YedRox\ContentGenerator"),
]
DATA = APPR

def shot(n):
    try:
        pyautogui.screenshot().save(n); log("SHOT", n)
    except Exception as e:
        log("SHOTERR", n, repr(e))

def crop_sig(path=None):
    try:
        from PIL import Image
        im = Image.open(path) if path else pyautogui.screenshot()
        return im.crop(CROP)
    except Exception as e:
        log("SIGERR", repr(e)); return None

def diffpx(a, b):
    try:
        from PIL import ImageChops
        d = ImageChops.difference(a.convert("RGB"), b.convert("RGB")).convert("L")
        return sum(1 for p in d.getdata() if p > 25)
    except Exception as e:
        log("DIFFERR", repr(e)); return 999999

def walk(ctrl, depth=0, maxdepth=13):
    yield ctrl, depth
    if depth >= maxdepth: return
    try: kids = ctrl.GetChildren()
    except Exception: return
    for c in kids:
        for x in walk(c, depth + 1, maxdepth):
            yield x

def dump_tree(win, path):
    lines = []
    for c, d in walk(win):
        try:
            r = c.BoundingRectangle
            rect = "%s,%s,%s,%s" % (r.left, r.top, r.right, r.bottom)
        except Exception:
            rect = "?"
        extra = ""
        try:
            extra = " value=%r" % (c.GetValuePattern().Value,)
        except Exception:
            pass
        lines.append("%s%s | %r | rect=%s%s" % ("  " * d, c.ControlTypeName, c.Name, rect, extra))
    open(path, "w", encoding="utf-8").write("\n".join(lines))
    log("TREE", path, len(lines))

def norm(s):
    return (s or "").strip().rstrip(":").strip().lower()

def find_name(win, name, types=None):
    tgt = norm(name); best = None
    for c, d in walk(win):
        if types and c.ControlTypeName not in types: continue
        if norm(c.Name) == tgt: return c
        if best is None and norm(c.Name).startswith(tgt) and len(tgt) > 3: best = c
    return best

def find_root(name, types=None):
    try:
        root = auto.GetRootControl(); tgt = norm(name)
        for c, d in walk(root, 0, 7):
            if types and c.ControlTypeName not in types: continue
            if norm(c.Name) == tgt: return c
    except Exception as e:
        log("ROOTERR", repr(e))
    return None

def find_btn(win, name):
    c = find_name(win, name, types=("ButtonControl",))
    if c is None: c = find_root(name, types=("ButtonControl",))
    if c is None: c = find_name(win, name)
    return c

def window():
    for i in range(90):
        w = auto.WindowControl(searchDepth=1, RegexName="Content Generator.*")
        if w.Exists(0.4): return w
        time.sleep(2)
    return None

def aumid():
    ps = subprocess.run(["powershell", "-NoProfile", "-Command",
        "$p=Get-AppxPackage YedRox.ContentGenerator;$m=Get-AppxPackageManifest $p;"
        "$i=$m.Package.Applications.Application.Id;if($i -is [array]){$i=$i[0]};"
        "$p.PackageFamilyName+'!'+$i"], capture_output=True, text=True)
    return (ps.stdout or "").strip().splitlines()[-1]

def launch(mode):
    if mode == "packaged":
        a = aumid(); log("AUMID", a)
        subprocess.Popen(["cmd", "/c", "start", "", "shell:AppsFolder\\" + a])
    else:
        log("EXELAUNCH", CGAPP)
        subprocess.Popen([CGAPP])
    return window()

def select_tab(win, name):
    c = find_name(win, name, types=("TabItemControl",))
    if c is None:
        log("NOTAB", name); return False
    try:
        c.GetSelectionItemPattern().Select(); log("TABSEL", name); time.sleep(2); return True
    except Exception as e:
        log("TABSELERR", name, repr(e))
    try:
        r = c.BoundingRectangle
        pyautogui.click((r.left + r.right) // 2, (r.top + r.bottom) // 2)
        log("TABCLICK", name); time.sleep(2); return True
    except Exception as e:
        log("TABCLICKERR", name, repr(e)); return False

def set_text(win, label, value):
    c = find_name(win, label, types=("EditControl", "DocumentControl")) or find_name(win, label)
    if c is None:
        log("NOFIELD", label); return False
    ok = False
    try:
        c.GetValuePattern().SetValue(value); log("SETVAL", label); ok = True
    except Exception as e:
        log("SETVALERR", label, repr(e))
    if not ok:
        try:
            r = c.BoundingRectangle
            pyautogui.click((r.left + r.right) // 2, (r.top + r.bottom) // 2)
            time.sleep(0.4); pyautogui.hotkey("ctrl", "a"); time.sleep(0.2)
            for i, p in enumerate(value.split("\n")):
                if i: pyautogui.press("enter")
                if p: pyautogui.write(p, interval=0.004)
            log("SETTYPE", label); ok = True
        except Exception as e:
            log("SETTYPEERR", label, repr(e))
    time.sleep(0.4)
    try:
        log("READBACK", label, repr(c.GetValuePattern().Value)[:120])
    except Exception:
        pass
    return ok

def press(win, name, before=None):
    c = find_btn(win, name)
    if c is None:
        log("NOBTN", name); return False
    try:
        r = c.BoundingRectangle; log("BTNRECT", name, r.left, r.top, r.right, r.bottom)
    except Exception: pass
    try:
        win.SetActive(); win.SetFocus()
    except Exception: pass
    time.sleep(0.4)
    for i in range(120):
        auto.SendKeys("{Tab}", waitTime=0.05)
        f = auto.GetFocusedControl()
        if f and norm(f.Name) == norm(name):
            log("FOCUSED", name, i)
            auto.SendKeys("{Space}", waitTime=0.3); time.sleep(1.5)
            if before is not None:
                d = diffpx(before, crop_sig()); log("CHANGED_SPACE", name, d)
                if d > 2500: return True
            else:
                return True
            break
    try:
        c.GetInvokePattern().Invoke(); log("INVOKED", name); time.sleep(1.5)
        if before is not None:
            d = diffpx(before, crop_sig()); log("CHANGED_INVOKE", name, d)
            if d > 2500: return True
    except Exception as e:
        log("INVERR", name, repr(e))
    try:
        r = c.BoundingRectangle
        x, y = (r.left + r.right) // 2, (r.top + r.bottom) // 2
        if 0 < x < 1024 and 0 < y < 712:
            pyautogui.click(x, y); log("CLICKED", name, x, y); time.sleep(1.5)
            if before is not None:
                d = diffpx(before, crop_sig()); log("CHANGED_CLICK", name, d); return d > 2500
            return True
        log("OFFSCREEN", name, x, y)
    except Exception as e:
        log("CLICKERR", name, repr(e))
    return False

def set_combo(win, label, value):
    c = find_name(win, label, types=("ComboBoxControl",))
    if c is None:
        log("NOCOMBO", label); return False
    try:
        c.SetFocus(); time.sleep(0.4)
    except Exception:
        pass
    try:
        c.GetExpandCollapsePattern().Expand(); time.sleep(1.2)
    except Exception as e:
        log("EXPANDERR", label, repr(e))
    try:
        r = c.BoundingRectangle
        cands = []
        for cc, d in walk(auto.GetRootControl(), 0, 9):
            if cc.ControlTypeName not in ("ListItemControl", "DataItemControl"):
                continue
            nm = (cc.Name or "").strip()
            if not nm: continue
            try:
                rr = cc.BoundingRectangle
            except Exception:
                continue
            if abs(rr.left - r.left) < 260 and r.top - 40 <= rr.top <= r.bottom + 420:
                cands.append((nm, cc))
        log("POPUP_ITEMS", label, [n for n, _ in cands][:12])
        for nm, cc in cands:
            if norm(nm) == norm(value):
                try:
                    cc.GetSelectionItemPattern().Select(); log("COMBOSEL", label, value)
                except Exception as e:
                    log("COMBOSELERR", repr(e))
                    try:
                        cc.Click(); log("COMBOCLICK", label, value)
                    except Exception as e2:
                        log("COMBOCLICKERR", repr(e2))
                time.sleep(0.8)
                break
        else:
            log("ITEMNOTFOUND", label, value)
    except Exception as e:
        log("COMBOERR", label, repr(e))
    try:
        c.GetExpandCollapsePattern().Collapse()
    except Exception:
        pass
    time.sleep(0.6)
    try:
        cur = c.GetValuePattern().Value
    except Exception:
        cur = ""
    log("COMBOVALUE", label, repr(cur))
    if norm(cur) != norm(value):
        try:
            c.SetFocus(); time.sleep(0.3)
            auto.SendKeys("{Home}", waitTime=0.2)
            auto.SendKeys("{Down}", waitTime=0.2)
            auto.SendKeys("{Down}", waitTime=0.2)
            auto.SendKeys("{Enter}", waitTime=0.3)
            time.sleep(0.8)
            log("COMBO_KEYBOARD", label, repr(c.GetValuePattern().Value))
        except Exception as e:
            log("COMBO_KBD_ERR", label, repr(e))
    try:
        log("COMBOFINAL", label, repr(c.GetValuePattern().Value))
    except Exception:
        pass
    return True


def ui_text(win):
    seen = []
    for c, d in walk(win):
        try: n = (c.Name or "").strip()
        except Exception: continue
        if n and n not in seen and c.ControlTypeName in (
                "TextControl", "EditControl", "DocumentControl", "ButtonControl",
                "ComboBoxControl", "ListItemControl", "DataItemControl", "Text"):
            seen.append(n)
    return seen

def find_data_dir():
    best, bestt = None, 0
    for d in CANDIDATES:
        lp = os.path.join(d, "logs", "app.log")
        if os.path.exists(lp):
            t = os.path.getmtime(lp)
            log("DATADIR_CAND", d, time.strftime("%H:%M:%S", time.localtime(t)))
            if t > bestt: best, bestt = d, t
    return best or APPR

def ensure_models(d):
    md = os.path.join(d, "models", "kokoro")
    os.makedirs(md, exist_ok=True)
    changed = False
    for f in ("kokoro-v1.0.onnx", "voices-v1.0.bin"):
        src = os.path.join(MODELSRC, f); dst = os.path.join(md, f)
        if not os.path.exists(dst) or os.path.getsize(dst) != os.path.getsize(src):
            try:
                shutil.copy2(src, dst); changed = True; log("MODELCOPY", dst)
            except Exception as e:
                log("MODELCOPYERR", dst, repr(e))
    log("MODELDIR", md, [(f, os.path.getsize(os.path.join(md, f))) for f in os.listdir(md)])
    return changed

def tail_applog(d, n=60):
    p = os.path.join(d, "logs", "app.log")
    try:
        lines = open(p, "r", encoding="utf-8", errors="replace").read().splitlines()
        for ln in lines[-n:]: log("APPLOG", ln[:600])
    except Exception as e:
        log("APPLOGERR", p, repr(e))

def grep_applog(d, keys, n=200):
    p = os.path.join(d, "logs", "app.log")
    try:
        lines = open(p, "r", encoding="utf-8", errors="replace").read().splitlines()
    except Exception as e:
        log("APPLOGERR", repr(e)); return
    for ln in [l for l in lines if any(k in l.lower() for k in keys)][-n:]:
        log("HIT", ln[:700])

def media_files(since, d):
    out = []
    for root in [d, PKG, os.path.expandvars(r"%USERPROFILE%\Videos")]:
        if not os.path.isdir(root): continue
        for r, ds, fs in os.walk(root):
            if r.count(os.sep) - root.count(os.sep) > 6:
                ds[:] = []; continue
            for f in fs:
                if f.lower().endswith(MEDIA_EXT):
                    p = os.path.join(r, f)
                    try:
                        if os.path.getmtime(p) >= since: out.append(p)
                    except Exception: pass
    return out

def db_dump(path):
    try:
        con = sqlite3.connect("file:%s?mode=ro" % path.replace("\\", "/"), uri=True)
        cur = con.cursor()
        for t in ("generation_jobs", "library_items", "notifications"):
            try:
                cols = [d[0] for d in cur.execute("select * from %s limit 1" % t).description]
                log("DBCOLS", t, cols)
                for r in cur.execute("select * from %s order by rowid desc limit 4" % t):
                    log("DBROW", t, [str(x)[:400] for x in r])
            except Exception as e:
                log("DBERR", t, repr(e))
    except Exception as e:
        log("DBOPENERR", repr(e))

def main():
    global DATA
    t0 = time.time() - 120
    internal = os.path.join(
        (subprocess.run(["powershell", "-NoProfile", "-Command",
          "(Get-AppxPackage YedRox.ContentGenerator).InstallLocation"],
          capture_output=True, text=True).stdout or "").strip(),
        "ContentGenerator", "_internal")
    cfg = os.path.join(internal, "kokoro_onnx", "config.json")
    patched = os.path.exists(cfg)
    log("PATCHED", patched, cfg)
    mode = "packaged" if patched else "exe"
    log("LAUNCHMODE", mode, "CGAPP exists:", os.path.exists(CGAPP))

    shot("q0-desktop.png")
    win = launch(mode)
    if win is None:
        log("NO_WINDOW"); return
    log("WIN", win.Name)
    time.sleep(4)
    DATA = find_data_dir()
    log("DATADIR", DATA)
    if ensure_models(DATA):
        log("RESTART_FOR_MODELS")
        try:
            press(win, "Close")
        except Exception:
            pass
        time.sleep(3)
        win = launch(mode)
        if win is None:
            log("NO_WINDOW2"); return
        time.sleep(4)
        DATA = find_data_dir(); log("DATADIR2", DATA)
    shot("q1-open.png")
    dump_tree(win, "tree1-generate.txt")

    select_tab(win, "Settings")
    shot("q2-settings.png")
    dump_tree(win, "tree2-settings.txt")
    b = crop_sig()
    press(win, "Test Voice", before=b)
    time.sleep(10)
    shot("q2b-testvoice.png")
    log("TESTVOICE_TEXTS", [t for t in ui_text(win) if len(t) > 8][:30])
    press(win, "OK"); time.sleep(2)
    shot("q2c-after-ok.png")
    grep_applog(DATA, ["error", "warning", "kokoro", "tts", "voice"], 40)

    select_tab(win, "Generate")
    shot("q4-generate.png")
    set_combo(win, "Voice engine", "System")
    set_combo(win, "Voice", "Auto (from gender)")
    shot("q4b-voice-system.png")
    set_text(win, "Video Title", TITLE)
    set_text(win, "Video Topic", TOPIC)
    set_text(win, "Detailed Prompt", PROMPT)
    set_text(win, "Description", DESC)
    set_text(win, "Hashtags", TAGS)
    set_text(win, "Keywords", KEYS)
    for lbl in ("Voice engine", "Voice", "Visual Source", "Video Style", "Aspect Ratio", "Caption Style"):
        cc = find_name(win, lbl, types=("ComboBoxControl",))
        if cc is not None:
            try:
                log("FINALCOMBO", lbl, repr(cc.GetValuePattern().Value))
            except Exception:
                pass
    shot("q5-filled.png")
    b = crop_sig()
    ok = press(win, "Generate Video", before=b)
    log("GEN_PRESS", ok)
    shot("q6-pressed.png")

    found = []
    for i in range(24):
        time.sleep(30)
        shot("q7-run-%02d.png" % i)
        open("uitext-%02d.txt" % i, "w", encoding="utf-8").write("\n".join(ui_text(win)))
        new = media_files(t0, DATA)
        if new:
            log("MEDIA_AT", i, new)
            found = new
            if any(p.lower().endswith((".mp4", ".webm", ".mov", ".mkv")) for p in new):
                break

    log("MEDIA_FINAL", found)
    log("=== APPLOG GREP ===")
    grep_applog(DATA, ["error", "traceback", "exception", "kokoro", "tts", "voice", "image", "ffmpeg", "fail", "scene"], 120)
    dbp = os.path.join(DATA, "data.db")
    if os.path.exists(dbp):
        db_dump(dbp)
        try: shutil.copy2(dbp, "data.db")
        except Exception as e: log("DBCOPYERR", repr(e))
    try: shutil.copy2(os.path.join(DATA, "logs", "app.log"), "app.log")
    except Exception as e: log("APPLOGCOPYERR", repr(e))

    os.makedirs("media", exist_ok=True)
    probes = []
    for p in found:
        try: shutil.copy2(p, os.path.join("media", os.path.basename(p)))
        except Exception as e: log("COPYERR", p, repr(e))
        if p.lower().endswith((".mp4", ".webm", ".mov", ".mkv")):
            ff = glob.glob(os.path.join(internal, "assets", "ffmpeg", "win64", "ffprobe.exe"))
            exe = ff[0] if ff else "ffprobe"
            out = subprocess.run([exe, "-v", "error", "-show_entries",
                                  "format=duration,size,format_name:stream=codec_type,codec_name,width,height,sample_rate",
                                  "-of", "default=nw=1", p], capture_output=True, text=True)
            log("FFPROBE", p, out.stdout, out.stderr[:400])
            probes.append({"file": p, "stdout": out.stdout, "stderr": out.stderr})
    open("ffprobe.json", "w").write(json.dumps(probes, indent=2))

try:
    main()
except Exception:
    log("FATAL", traceback.format_exc())
