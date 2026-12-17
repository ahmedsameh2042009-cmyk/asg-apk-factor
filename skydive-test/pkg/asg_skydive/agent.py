import json
from google import genai
from google.genai import types
from .credentials import get_api_key, get_model
from .vision import screen_image

SYSTEM = """
أنت وكيل كمبيوتر مرئي اسمه ASG SKYDIVE. هدفك تحقيق طلب المستخدم عبر واجهة Windows.
في كل دورة شاهد لقطة الشاشة واختر إجراءً واحدًا فقط؛ بعده ستصل لقطة جديدة.
أعد JSON صالحًا فقط:
{"thought":"سبب موجز","say":"تحديث للمستخدم","action":{"type":"..."},"done":false}
الأنواع المسموحة:
click/double_click/right_click: x,y من 0 إلى 1000 كنسبة من الشاشة.
type_text: text حتى 3000 حرف.
press_key: enter, esc, tab, space, backspace, delete, ctrl+l, ctrl+c, ctrl+v, ctrl+a, alt+tab, win.
hotkey: keys مثل ["ctrl","l"].
scroll: amount من -8 إلى 8.
open_url: رابط http/https فقط.
start_search: query للبحث في قائمة Start.
wait: seconds من 1 إلى 8.
ask_user: question لطلب تدخل المستخدم.
finish: reason.
قواعد صارمة:
- إجراء واحد في كل دورة، ولا تفترض نجاحه قبل رؤية لقطة جديدة.
- افتح التطبيقات غير المعروفة عبر start_search ولا تفترض أنها مثبتة.
- للبحث عن موقع استخدم محرك بحث ثم افحص النتائج المرئية؛ لا تخترع روابط.
- لا تتجاوز تسجيل الدخول أو CAPTCHA أو 2FA؛ اطلب من المستخدم إكمالها.
- قبل إرسال رسالة أو نشر أو حذف أو شراء أو دفع أو مشاركة بيانات، استخدم ask_user.
- لا تنفذ أوامر Terminal أو PowerShell أو شيفرات أو تنزيل ملفات تنفيذية.
- لا تغيّر إعدادات الأمان أو الحسابات أو كلمات المرور.
- لا تطلب كلمات مرور أو رموز تحقق.
- إذا لم تكن متأكدًا من عنصر الواجهة، اسأل بدل النقر العشوائي.
- لا تدّعِ اكتمال المهمة إلا إذا ظهر دليل واضح.
- عند الانتهاء أعد done=true و action.type=finish.
"""

class GeminiAgent:
    def __init__(self, model="gemini-2.5-flash"):
        key = get_api_key()
        if not key:
            raise RuntimeError("سجّل مفتاح Gemini من قائمة الشريط أولًا.")
        self.client = genai.Client(api_key=key)
        self.model = get_model() or model
        self.history = []

    def next_step(self, goal, user_name="", step_no=1, last_result=""):
        image_bytes, size = screen_image()
        prompt = (
            f"{SYSTEM}\\nاسم المستخدم: {user_name or 'المستخدم'}\\n"
            f"الهدف الأصلي: {goal}\\nرقم الخطوة: {step_no}\\n"
            f"نتيجة الإجراء السابق: {last_result}\\n"
            f"أبعاد الصورة: {size[0]}x{size[1]}\\n"
            f"ملخص الخطوات السابقة: {json.dumps(self.history[-12:], ensure_ascii=False)}\\n"
            "اختر إجراءً واحدًا فقط بناءً على الشاشة الحالية. أعد JSON فقط."
        )
        response = self.client.models.generate_content(
            model=self.model,
            contents=[types.Part.from_text(text=prompt),
                      types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")],
            config=types.GenerateContentConfig(
                response_mime_type="application/json", temperature=0.15
            )
        )
        data = json.loads(response.text)
        if not isinstance(data, dict) or not isinstance(data.get("action"), dict):
            raise ValueError("رد النموذج لا يحتوي على إجراء صالح.")
        self.history.append({
            "step": step_no,
            "thought": str(data.get("thought", ""))[:300],
            "say": str(data.get("say", ""))[:200],
            "action": data["action"]
        })
        return data
