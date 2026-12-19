import os, sys, glob, time, subprocess, traceback, json

def log(*a):
    try: print(*a, flush=True)
    except Exception: pass

import pyautogui
pyautogui.FAILSAFE = False
import uiautomation as auto
auto.SetGlobalSearchTimeout(3)

INT = r"C:\cgapp\ContentGenerator\_internal"
EXE = r"C:\cgapp\ContentGenerator\ContentGenerator.exe"

def tree_list():
    try:
        tops = sorted(os.listdir(INT))
        log("TOPCOUNT", len(tops))
        log("TOP", tops[:80])
        pyc = []
        for r, ds, fs in os.walk(INT):
            for f in fs:
                if f.endswith(".pyc"):
                    pyc.append(os.path.join(r, f))
            if len(pyc) > 20: break
        log("PYC_COUNT_SAMPLE", len(pyc), pyc[:10])
        cg = os.path.join(INT, "contentgenerator")
        log("CGDIR", os.path.isdir(cg))
        if os.path.isdir(cg):
            for r, ds, fs in os.walk(cg):
                log("CG", r.replace(INT, ""), sorted(fs)[:12])
                if r.count(os.sep) - cg.count(os.sep) > 1: ds[:] = []
        log("EXESIZE", os.path.getsize(EXE))
        with open(EXE, "rb") as fh:
            data = fh.read(2_000_000)
        log("HAS_PYZ_MAGIC", data.find(b"PYZ\0"))
        log("HAS_PKG_RESOURCES_STR", data.find(b"_SixMetaPathImporter"))
        log("HAS_EDGE_TTS_STR", data.find(b"edge_tts"))
    except Exception:
        log("TREEERR", traceback.format_exc())

def walk(ctrl, depth=0, maxdepth=13):
    yield ctrl, depth
    if depth >= maxdepth: return
    try: kids = ctrl.GetChildren()
    except Exception: return
    for c in kids:
        for x in walk(c, depth + 1, maxdepth):
            yield x

def norm(s): return (s or "").strip().rstrip(":").strip().lower()

def find_name(win, name, types=None):
    tgt = norm(name); best = None
    for c, d in walk(win):
        if types and c.ControlTypeName not in types: continue
        if norm(c.Name) == tgt: return c
        if best is None and norm(c.Name).startswith(tgt) and len(tgt) > 3: best = c
    return best

def shot(n):
    try:
        pyautogui.screenshot().save(n); log("SHOT", n)
    except Exception as e:
        log("SHOTERR", repr(e))

def press(win, name):
    c = find_name(win, name, types=("ButtonControl",)) or find_name(win, name)
    if c is None:
        log("NOBTN", name); return False
    try:
        win.SetActive(); win.SetFocus()
    except Exception: pass
    for i in range(120):
        auto.SendKeys("{Tab}", waitTime=0.05)
        f = auto.GetFocusedControl()
        if f and norm(f.Name) == norm(name):
            log("FOCUSED", name, i)
            auto.SendKeys("{Space}", waitTime=0.3); time.sleep(1.2); return True
    try:
        c.GetInvokePattern().Invoke(); log("INVOKED", name); time.sleep(1.2); return True
    except Exception as e:
        log("INVERR", name, repr(e))
    return False

def window():
    for i in range(60):
        w = auto.WindowControl(searchDepth=1, RegexName="Content Generator.*")
        if w.Exists(0.4): return w
        time.sleep(2)
    return None

def main():
    tree_list()
    subprocess.Popen([EXE])
    win = window()
    if win is None:
        log("NO_WINDOW"); return
    log("WIN", win.Name)
    time.sleep(4)
    # Generate tab
    tab = find_name(win, "Generate", types=("TabItemControl",))
    if tab:
        try:
            tab.GetSelectionItemPattern().Select(); time.sleep(2)
        except Exception as e:
            log("TABSELERR", repr(e))
    shot("v1-generate.png")
    for combo_name in ("Voice engine", "Voice", "Visual Source", "Video Style", "Background Music", "Caption Style"):
        c = find_name(win, combo_name, types=("ComboBoxControl",))
        if not c:
            log("NOCOMBO", combo_name); continue
        try:
            c.GetExpandCollapsePattern().Expand(); time.sleep(1.2)
            items = []
            for cc, d in walk(auto.GetRootControl(), 0, 9):
                if cc.ControlTypeName in ("ListItemControl", "DataItemControl", "MenuItemControl"):
                    nm = (cc.Name or "").strip()
                    if nm and nm not in items: items.append(nm)
            log("COMBO_ITEMS", combo_name, items[:25])
            try: c.GetExpandCollapsePattern().Collapse()
            except Exception: pass
            time.sleep(0.5)
        except Exception as e:
            log("COMBOERR", combo_name, repr(e))
        shot("v2-combo-%s.png" % combo_name.replace(" ", "_"))
    # Help -> Setup Guide
    h = find_name(win, "Help")
    if h:
        try:
            h.GetInvokePattern().Invoke(); time.sleep(1.5)
            shot("v3-help.png")
            items = [c.Name for c, d in walk(auto.GetRootControl(), 0, 9)
                     if c.ControlTypeName == "MenuItemControl" and (c.Name or "").strip()]
            log("HELP_ITEMS", items[:20])
            for nm in ("Setup Guide", "Documentation", "About"):
                m = find_name(auto.GetRootControl(), nm)
                if m:
                    try:
                        m.GetInvokePattern().Invoke(); time.sleep(2); shot("v4-setup.png")
                        log("SETUP_OPENED", nm)
                        texts = [c.Name for c, d in walk(auto.GetRootControl(), 0, 9)
                                 if c.ControlTypeName == "TextControl" and (c.Name or "").strip()]
                        log("SETUP_TEXTS", texts[:60])
                        break
                    except Exception as e:
                        log("SETUPERR", nm, repr(e))
        except Exception as e:
            log("HELPERR", repr(e))

try:
    main()
except Exception:
    log("FATAL", traceback.format_exc())
