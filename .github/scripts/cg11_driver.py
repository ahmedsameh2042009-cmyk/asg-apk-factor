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

PKG = os.path.expandvars(r"%LOCALAPPDATA%\Packages\YedRox.ContentGenerator_zhsygvggdkr1t")
APPR = os.path.join(PKG, r"LocalCache\Roaming\ContentGenerator")
CROP = (0, 0, 1024, 700)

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

MEDIA_EXT = (".mp4", ".webm", ".mov", ".mkv", ".mp3", ".wav", ".m4a", ".jpg", ".png")

def shot(n):
    try:
        pyautogui.screenshot().save(n)
        log("SHOT", n)
    except Exception as e:
        log("SHOTERR", n, repr(e))

def crop_sig(path=None):
    try:
        from PIL import Image, ImageChops
        im = Image.open(path) if path else pyautogui.screenshot()
        return im.crop(CROP)
    except Exception as e:
        log("SIGERR", repr(e))
        return None

def diffpx(a, b):
    try:
        from PIL import ImageChops
        d = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
        bbox = d.getbbox()
        if not bbox:
            return 0
        return sum(1 for p in d.convert("L").getdata() if p > 25)
    except Exception as e:
        log("DIFFERR", repr(e))
        return 999999

def walk(ctrl, depth=0, maxdepth=13):
    yield ctrl, depth
    if depth >= maxdepth:
        return
    try:
        kids = ctrl.GetChildren()
    except Exception:
        return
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
            vp = c.GetValuePattern()
            extra = " value=%r" % (vp.Value,)
        except Exception:
            pass
        try:
            if not extra and c.ControlTypeName in ("ComboBoxControl", "TabItemControl"):
                extra = " sel=%r" % (c.GetSelectionPattern().GetSelection()[0].Name,)
        except Exception:
            pass
        lines.append("%s%s | %r | rect=%s%s" % ("  " * d, c.ControlTypeName, c.Name, rect, extra))
    open(path, "w", encoding="utf-8").write("\n".join(lines))
    log("TREE", path, len(lines))

def norm(s):
    return (s or "").strip().rstrip(":").strip().lower()

def find_name(win, name, types=None):
    tgt = norm(name)
    best = None
    for c, d in walk(win):
        if types and c.ControlTypeName not in types:
            continue
        if norm(c.Name) == tgt:
            return c
        if best is None and norm(c.Name).startswith(tgt) and len(tgt) > 3:
            best = c
    return best

def find_btn(win, name):
    c = find_name(win, name, types=("ButtonControl",))
    if c is None:
        c = find_name(win, name)
    return c

def window():
    for i in range(90):
        w = auto.WindowControl(searchDepth=1, RegexName="Content Generator.*")
        if w.Exists(0.4):
            return w
        time.sleep(2)
    return None

def launch():
    ps = subprocess.run(["powershell", "-NoProfile", "-Command",
        "$p=Get-AppxPackage YedRox.ContentGenerator;$m=Get-AppxPackageManifest $p;"
        "$i=$m.Package.Applications.Application.Id;if($i -is [array]){$i=$i[0]};"
        "$p.PackageFamilyName+'!'+$i"], capture_output=True, text=True)
    aumid = (ps.stdout or "").strip().splitlines()[-1]
    log("AUMID", aumid)
    log("INSTALL", subprocess.run(["powershell", "-NoProfile", "-Command",
        "(Get-AppxPackage YedRox.ContentGenerator).InstallLocation"], capture_output=True, text=True).stdout.strip())
    subprocess.Popen(["cmd", "/c", "start", "", "shell:AppsFolder\\" + aumid])
    return window()

def select_tab(win, name):
    c = find_name(win, name, types=("TabItemControl",))
    if c is None:
        log("NOTAB", name)
        return False
    try:
        c.GetSelectionItemPattern().Select()
        log("TABSEL", name)
        time.sleep(2)
        return True
    except Exception as e:
        log("TABSELERR", name, repr(e))
    try:
        r = c.BoundingRectangle
        pyautogui.click((r.left + r.right) // 2, (r.top + r.bottom) // 2)
        log("TABCLICK", name)
        time.sleep(2)
        return True
    except Exception as e:
        log("TABCLICKERR", name, repr(e))
        return False

def set_text(win, label, value):
    c = find_name(win, label, types=("EditControl", "DocumentControl"))
    if c is None:
        c = find_name(win, label)
    if c is None:
        log("NOFIELD", label)
        return False
    ok = False
    try:
        c.GetValuePattern().SetValue(value)
        log("SETVAL", label)
        ok = True
    except Exception as e:
        log("SETVALERR", label, repr(e))
    if not ok:
        try:
            r = c.BoundingRectangle
            pyautogui.click((r.left + r.right) // 2, (r.top + r.bottom) // 2)
            time.sleep(0.4)
            pyautogui.hotkey("ctrl", "a")
            time.sleep(0.2)
            parts = value.split("\n")
            for i, p in enumerate(parts):
                if i:
                    pyautogui.press("enter")
                if p:
                    pyautogui.write(p, interval=0.004)
            log("SETTYPE", label)
            ok = True
        except Exception as e:
            log("SETTYPEERR", label, repr(e))
    time.sleep(0.4)
    try:
        got = c.GetValuePattern().Value
        log("READBACK", label, repr(got)[:120])
    except Exception:
        pass
    return ok

def press(win, name, before=None):
    c = find_btn(win, name)
    if c is None:
        log("NOBTN", name)
        return False
    try:
        r = c.BoundingRectangle
        log("BTNRECT", name, r.left, r.top, r.right, r.bottom)
    except Exception:
        pass
    # 1) focus-loop: Tab until the focused control is the target, then Space
    try:
        win.SetActive()
        win.SetFocus()
    except Exception:
        pass
    time.sleep(0.4)
    for i in range(120):
        auto.SendKeys("{Tab}", waitTime=0.05)
        f = auto.GetFocusedControl()
        fn = norm(f.Name) if f else ""
        if fn == norm(name):
            log("FOCUSED", name, i)
            auto.SendKeys("{Space}", waitTime=0.3)
            time.sleep(1.5)
            if before is not None:
                after = crop_sig()
                d = diffpx(before, after)
                log("CHANGED_SPACE", name, d)
                if d > 2500:
                    return True
            else:
                return True
            break
    # 2) invoke pattern
    try:
        c.GetInvokePattern().Invoke()
        log("INVOKED", name)
        time.sleep(1.5)
        if before is not None:
            d = diffpx(before, crop_sig())
            log("CHANGED_INVOKE", name, d)
            if d > 2500:
                return True
    except Exception as e:
        log("INVERR", name, repr(e))
    # 3) coordinate click
    try:
        r = c.BoundingRectangle
        x, y = (r.left + r.right) // 2, (r.top + r.bottom) // 2
        if 0 < x < 1024 and 0 < y < 712:
            pyautogui.click(x, y)
            log("CLICKED", name, x, y)
            time.sleep(1.5)
            if before is not None:
                d = diffpx(before, crop_sig())
                log("CHANGED_CLICK", name, d)
                return d > 2500
            return True
        log("OFFSCREEN", name, x, y)
    except Exception as e:
        log("CLICKERR", name, repr(e))
    return False

def ui_text(win):
    seen = []
    for c, d in walk(win):
        try:
            n = (c.Name or "").strip()
        except Exception:
            continue
        if n and n not in seen and c.ControlTypeName in (
                "TextControl", "EditControl", "DocumentControl", "ButtonControl",
                "ComboBoxControl", "ListItemControl", "DataItemControl", "Text"):
            seen.append(n)
    return seen

def media_files(since):
    out = []
    roots = [APPR, PKG, os.path.expandvars(r"%USERPROFILE%\Videos"),
             os.path.expandvars(r"%USERPROFILE%\Documents"),
             os.path.expandvars(r"%USERPROFILE%\Desktop")]
    for root in roots:
        if not os.path.isdir(root):
            continue
        for r, ds, fs in os.walk(root):
            if r.count(os.sep) - root.count(os.sep) > 6:
                ds[:] = []
                continue
            for f in fs:
                if f.lower().endswith(MEDIA_EXT):
                    p = os.path.join(r, f)
                    try:
                        if os.path.getmtime(p) >= since:
                            out.append(p)
                    except Exception:
                        pass
    return out

def db_dump(path):
    try:
        con = sqlite3.connect("file:%s?mode=ro" % path.replace("\\", "/"), uri=True)
        cur = con.cursor()
        tabs = [r[0] for r in cur.execute("select name from sqlite_master where type='table'")]
        log("DBTABLES", tabs)
        for t in tabs:
            try:
                rows = cur.execute("select * from %s limit 12" % t).fetchall()
                cols = [d[0] for d in cur.description]
                log("DBROW", t, cols)
                for r in rows:
                    log("DBROW", t, [str(x)[:300] for x in r])
            except Exception as e:
                log("DBERR", t, repr(e))
    except Exception as e:
        log("DBOPENERR", repr(e))

def main():
    t0 = time.time() - 120
    shot("q0-desktop.png")
    win = launch()
    if win is None:
        log("NO_WINDOW")
        return
    log("WIN", win.Name)
    shot("q1-open.png")
    time.sleep(3)
    dump_tree(win, "tree1-generate.txt")
    log("TEXTS1", ui_text(win))

    # ---- Settings: download the Kokoro voice model ----
    select_tab(win, "Settings")
    shot("q2-settings.png")
    dump_tree(win, "tree2-settings.txt")
    b = crop_sig()
    ok = press(win, "Download Kokoro Model", before=b)
    log("KOKORO_PRESS", ok)
    shot("q3-kokoro-after.png")
    for i in range(10):
        time.sleep(30)
        shot("q3-kokoro-%02d.png" % i)
        txt = ui_text(win)
        for t in txt:
            if any(k in t.lower() for k in ("kokoro", "download", "voice model", "mb", "%", "error", "fail")):
                log("KOKOROTXT", i, t[:200])
        got = [p for p in glob.glob(os.path.join(PKG, "**", "*.onnx"), recursive=True)]
        got += [p for p in glob.glob(os.path.join(PKG, "**", "*voices*"), recursive=True)]
        if got:
            log("KOKOROFILES", [(p, os.path.getsize(p)) for p in got][:10])
            if any(os.path.getsize(p) > 50_000_000 for p in got):
                log("KOKORO_DONE")
                break

    # ---- Generate tab: fill and press Generate ----
    select_tab(win, "Generate")
    shot("q4-generate.png")
    dump_tree(win, "tree3-generate.txt")
    set_text(win, "Video Title", TITLE)
    set_text(win, "Video Topic", TOPIC)
    set_text(win, "Detailed Prompt", PROMPT)
    set_text(win, "Description", DESC)
    set_text(win, "Hashtags", TAGS)
    set_text(win, "Keywords", KEYS)
    shot("q5-filled.png")
    dump_tree(win, "tree4-filled.txt")
    b = crop_sig()
    ok = press(win, "Generate Video", before=b)
    log("GEN_PRESS", ok)
    shot("q6-pressed.png")
    dump_tree(win, "tree5-pressed.txt")

    found = []
    for i in range(22):
        time.sleep(30)
        shot("q7-run-%02d.png" % i)
        txt = ui_text(win)
        open("uitext-%02d.txt" % i, "w", encoding="utf-8").write("\n".join(txt))
        new = media_files(t0)
        if new:
            log("MEDIA_AT", i, new)
            found = new
            if any(p.lower().endswith((".mp4", ".webm", ".mov", ".mkv")) for p in new):
                break

    log("MEDIA_FINAL", found)
    # inventory + db + ffprobe
    log("PKGFILES")
    for r, ds, fs in os.walk(PKG):
        for f in fs:
            p = os.path.join(r, f)
            try:
                if os.path.getsize(p) > 20000:
                    log("  BIG", p.replace(PKG, ""), os.path.getsize(p))
            except Exception:
                pass
    if os.path.isdir(APPR):
        db_dump(os.path.join(APPR, "data.db"))
    logs = glob.glob(os.path.join(PKG, "**", "*.log"), recursive=True)
    log("LOGFILES", logs)
    for lp in logs[:5]:
        try:
            log("LOGTAIL", lp, open(lp, "r", encoding="utf-8", errors="replace").read()[-3000:])
        except Exception as e:
            log("LOGERR", lp, repr(e))
    os.makedirs("media", exist_ok=True)
    probes = []
    for p in found:
        try:
            shutil.copy2(p, os.path.join("media", os.path.basename(p)))
        except Exception as e:
            log("COPYERR", p, repr(e))
        if p.lower().endswith((".mp4", ".webm", ".mov", ".mkv")):
            ff = glob.glob(os.path.expandvars(
                r"%ProgramFiles%\WindowsApps\YedRox.ContentGenerator*\ContentGenerator\_internal\assets\ffmpeg\win64\ffprobe.exe"))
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
