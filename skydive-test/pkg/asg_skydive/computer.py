import webbrowser
import pyautogui, pyperclip
from pywinauto.keyboard import send_keys

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.35

ALLOWED_KEYS = {
    "enter":"{ENTER}", "esc":"{ESC}", "tab":"{TAB}", "space":" ",
    "backspace":"{BACKSPACE}", "delete":"{DELETE}",
    "ctrl+l":"^l", "ctrl+c":"^c", "ctrl+v":"^v", "ctrl+a":"^a",
    "alt+tab":"%{TAB}", "win":"{VK_LWIN}"
}

def _point(x, y):
    size = pyautogui.size()
    x = max(0, min(1000, int(x))); y = max(0, min(1000, int(y)))
    return int(size.width * x / 1000), int(size.height * y / 1000)

def execute(action):
    kind = action.get("type")
    if kind in ("click", "double_click", "right_click"):
        x, y = _point(action.get("x", 0), action.get("y", 0))
        if kind == "click": pyautogui.click(x, y)
        elif kind == "double_click": pyautogui.doubleClick(x, y)
        else: pyautogui.rightClick(x, y)
        return "تم تنفيذ النقرة."
    if kind == "type_text":
        text = str(action.get("text", ""))
        if len(text) > 3000: raise ValueError("النص أطول من الحد المسموح.")
        pyperclip.copy(text)
        pyautogui.hotkey("ctrl", "v")
        return "تم إدخال النص عبر الحافظة."
    if kind == "press_key":
        key = str(action.get("key", "")).lower()
        if key not in ALLOWED_KEYS: raise ValueError("زر لوحة المفاتيح غير مسموح.")
        send_keys(ALLOWED_KEYS[key])
        return f"تم ضغط {key}."
    if kind == "hotkey":
        keys = action.get("keys", [])
        allowed = {"ctrl","alt","shift","win","l","c","v","a","tab","enter"}
        if not isinstance(keys, list) or not 1 <= len(keys) <= 3:
            raise ValueError("اختصار لوحة المفاتيح غير صالح.")
        if any(str(k).lower() not in allowed for k in keys):
            raise ValueError("يحتوي الاختصار على زر غير مسموح.")
        pyautogui.hotkey(*[str(k).lower() for k in keys])
        return "تم تنفيذ الاختصار."
    if kind == "scroll":
        pyautogui.scroll(max(-8, min(8, int(action.get("amount", 0)))))
        return "تم التمرير."
    if kind == "open_url":
        url = str(action.get("url", "")).strip()
        if not (url.startswith("https://") or url.startswith("http://")):
            raise ValueError("الرابط يجب أن يبدأ بـ https:// أو http://")
        webbrowser.open(url)
        return "تم فتح الرابط."
    if kind == "start_search":
        query = str(action.get("query", "")).strip()
        if not query or len(query) > 120: raise ValueError("اسم البحث غير صالح.")
        pyautogui.press("win")
        pyperclip.copy(query)
        pyautogui.sleep(0.4)
        pyautogui.hotkey("ctrl", "v")
        pyautogui.sleep(0.8)
        pyautogui.press("enter")
        return "تم البحث من قائمة Start."
    if kind == "wait":
        pyautogui.sleep(max(1, min(8, int(action.get("seconds", 2)))))
        return "انتهى الانتظار."
    if kind in ("ask_user", "finish"):
        return str(action.get("question") or action.get("reason") or kind)
    raise ValueError(f"إجراء غير مدعوم: {kind}")
