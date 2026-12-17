import keyring
from google import genai

SERVICE = "ASG_SKYDIVE_GEMINI"
USERNAME = "primary"
MODEL_SERVICE = "ASG_SKYDIVE_MODEL"

def get_api_key():
    try:
        return keyring.get_password(SERVICE, USERNAME) or ""
    except Exception:
        return ""

def get_model():
    try:
        return keyring.get_password(MODEL_SERVICE, USERNAME) or "gemini-2.5-flash"
    except Exception:
        return "gemini-2.5-flash"

def clear_api_key():
    try:
        keyring.delete_password(SERVICE, USERNAME)
    except Exception:
        pass
    try:
        keyring.delete_password(MODEL_SERVICE, USERNAME)
    except Exception:
        pass

def _friendly_error(exc):
    code = getattr(exc, "code", None)
    msg = str(getattr(exc, "message", "") or exc).lower()
    if code in (400, 401) or "api key not valid" in msg or "invalid api key" in msg:
        return "المفتاح غير صحيح. راجع المفتاح وحاول مرة أخرى."
    if code == 403 or "permission" in msg or "not authorized" in msg:
        return "المفتاح موجود، لكن ليس لديه صلاحية الوصول إلى الخدمة أو النموذج."
    if code == 429 or "quota" in msg or "resource exhausted" in msg:
        return "المفتاح مقبول، لكن الحصة الحالية مستنفدة أو يوجد حد للطلبات."
    return f"تعذر التحقق من المفتاح: {str(exc)[:220]}"

def validate_and_store(api_key):
    api_key = api_key.strip()
    if len(api_key) < 20:
        return False, "المفتاح قصير أو غير مكتمل."
    client = genai.Client(api_key=api_key)
    candidates = ["gemini-2.5-flash", "gemini-2.0-flash"]
    last_error = None
    for model in candidates:
        try:
            client.models.generate_content(model=model, contents="Reply with OK.")
            keyring.set_password(SERVICE, USERNAME, api_key)
            keyring.set_password(MODEL_SERVICE, USERNAME, model)
            return True, f"تم التحقق من المفتاح وحفظه. النموذج: {model}"
        except Exception as exc:
            last_error = exc
            code = getattr(exc, "code", None)
            msg = str(exc).lower()
            if code in (400, 401, 403) or "api key not valid" in msg or "permission" in msg:
                return False, _friendly_error(exc)
    # Try discovering another available Flash model.
    try:
        for item in client.models.list():
            name = (getattr(item, "name", "") or "").replace("models/", "")
            if "flash" not in name.lower():
                continue
            try:
                client.models.generate_content(model=name, contents="Reply with OK.")
                keyring.set_password(SERVICE, USERNAME, api_key)
                return True, f"تم التحقق من المفتاح وحفظه. النموذج: {name}"
            except Exception as exc:
                last_error = exc
    except Exception as exc:
        last_error = exc
    return False, _friendly_error(last_error or RuntimeError("لم يتم العثور على نموذج متاح."))
