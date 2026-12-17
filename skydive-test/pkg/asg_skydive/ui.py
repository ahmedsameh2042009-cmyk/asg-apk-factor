import threading, os
from PySide6.QtCore import Qt, Signal, QObject
from PySide6.QtGui import QFont
from PySide6.QtWidgets import (
    QWidget, QFrame, QHBoxLayout, QLabel, QPushButton, QMenu, QInputDialog,
    QMessageBox, QApplication, QLineEdit
)
from .config import load_config, save_config
from .credentials import validate_and_store, clear_api_key, get_api_key
from .voice import VoiceEngine
from .engine import TaskEngine, TaskSignals

class UISignals(QObject):
    status = Signal(str)
    finished = Signal(str)
    confirm = Signal(str, object)

class FloatingNotch(QWidget):
    def __init__(self):
        super().__init__()
        self.cfg = load_config()
        self.signals = UISignals()
        self.signals.status.connect(self.set_status)
        self.signals.finished.connect(self.on_finished)
        self.signals.confirm.connect(self.ask_confirmation)
        self.voice = VoiceEngine(self.cfg.get("whisper_model", "base"),
                                 self.cfg.get("silence_seconds", 1.35))
        self.busy = False
        self.engine = None
        self.setWindowTitle("ASG SKYDIVE")
        self.setWindowFlags(Qt.WindowType.FramelessWindowHint |
                            Qt.WindowType.WindowStaysOnTopHint |
                            Qt.WindowType.Tool)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setFixedSize(360, 58)
        screen = QApplication.primaryScreen().availableGeometry()
        self.move(screen.x() + (screen.width()-self.width())//2, screen.y()+5)
        self.setStyleSheet("""
            QWidget { background: transparent; }
            QFrame#notch { background: #101318; border: 1px solid #303843; border-radius: 25px; }
            QLabel { color: #F4F7FA; font-size: 12px; }
            QPushButton { background: #242B34; color: white; border: 0;
                border-radius: 18px; padding: 7px 12px; font-size: 14px; }
            QPushButton:hover { background: #35404C; }
            QPushButton:disabled { color: #818A94; }
        """)
        frame = QFrame(self)
        frame.setObjectName("notch")
        layout = QHBoxLayout(frame)
        layout.setContentsMargins(12, 5, 12, 5)
        layout.setSpacing(9)
        self.brand = QLabel("ASG")
        self.brand.setFont(QFont("Arial", 11, QFont.Weight.Bold))
        self.state = QLabel("جاهز — اضغط للتحدث")
        self.mic = QPushButton("●")
        self.mic.setToolTip("ضغطة واحدة لبدء التسجيل")
        self.mic.clicked.connect(self.start_voice)
        self.stop_btn = QPushButton("■")
        self.stop_btn.setToolTip("إيقاف المهمة")
        self.stop_btn.clicked.connect(self.stop_task)
        layout.addWidget(self.brand)
        layout.addWidget(self.state, 1)
        layout.addWidget(self.mic)
        layout.addWidget(self.stop_btn)
        outer = QHBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.addWidget(frame)

    def contextMenuEvent(self, event):
        menu = QMenu(self)
        menu.addAction("تسجيل اسمك", self.set_name)
        menu.addAction("تسجيل مفتاح Gemini", self.set_key)
        menu.addSeparator()
        menu.addAction("تسجيل خروج", self.logout)
        menu.exec(event.globalPos())

    def set_name(self):
        value, ok = QInputDialog.getText(
            self, "تسجيل اسمك", "ما الاسم الذي أناديك به؟",
            QLineEdit.EchoMode.Normal, self.cfg.get("user_name", "")
        )
        if ok and value.strip():
            self.cfg["user_name"] = value.strip()[:50]
            save_config(self.cfg)
            self.set_status("أهلًا " + self.cfg["user_name"])

    def set_key(self):
        dialog = QInputDialog(self)
        dialog.setWindowTitle("تسجيل مفتاح Gemini")
        dialog.setLabelText("الصق مفتاح Gemini. سيتم اختباره قبل حفظه:")
        dialog.setTextEchoMode(QLineEdit.EchoMode.Password)
        dialog.resize(430, 130)
        if dialog.exec():
            key = dialog.textValue().strip()
            self.set_status("أتحقق من المفتاح...")
            ok, message = validate_and_store(key)
            QMessageBox.information(self, "نتيجة التحقق", message)
            self.set_status("المفتاح متصل" if ok else "المفتاح غير متصل")

    def logout(self):
        answer = QMessageBox.question(
            self, "تسجيل خروج",
            "هل تريد حذف المفتاح والاسم المحفوظين من هذا الجهاز؟"
        )
        if answer == QMessageBox.StandardButton.Yes:
            clear_api_key()
            self.cfg["user_name"] = ""
            save_config(self.cfg)
            self.set_status("تم تسجيل الخروج محليًا")

    def start_voice(self):
        if self.busy:
            return
        if not get_api_key():
            QMessageBox.information(
                self, "إعداد أولي",
                "اضغط بزر الفأرة الأيمن على الشريط وسجّل مفتاح Gemini أولًا."
            )
            return
        self.busy = True
        self.mic.setEnabled(False)
        self.set_status("أستمع إليك...")
        threading.Thread(target=self.capture_and_run, daemon=True).start()

    def capture_and_run(self):
        wav = None
        try:
            wav = self.voice.record()
            if not wav:
                self.signals.finished.emit("لم أسمع كلامًا واضحًا. اضغط وحاول مرة أخرى.")
                return
            self.signals.status.emit("أحوّل كلامك إلى نص...")
            command = self.voice.transcribe(wav)
            if not command:
                self.signals.finished.emit("لم أتمكن من فهم الكلام.")
                return
            self.signals.status.emit("فهمت: " + command[:65])
            self.engine = TaskEngine(TaskSignals(), self.cfg.get("user_name", ""))
            self.engine.signals.status.connect(self.signals.status.emit)
            self.engine.signals.finished.connect(self.signals.finished.emit)
            self.engine.signals.confirmation.connect(self.signals.confirm.emit)
            self.engine.run(command)
        except Exception as exc:
            self.signals.finished.emit("خطأ: " + str(exc)[:200])
        finally:
            if wav and os.path.exists(wav):
                try:
                    os.remove(wav)
                except OSError:
                    pass

    def stop_task(self):
        self.voice.stop_requested = True
        if self.engine:
            self.engine.stop()
        self.set_status("جارٍ الإيقاف...")

    def set_status(self, message):
        self.state.setText(message[:58])

    def on_finished(self, message):
        self.busy = False
        self.mic.setEnabled(True)
        self.set_status(message[:58])

    def ask_confirmation(self, question, payload):
        event, answer_box = payload
        answer = QMessageBox.question(
            self, "موافقة مطلوبة", question + "\n\nهل تريد المتابعة؟",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No
        )
        answer_box["approved"] = answer == QMessageBox.StandardButton.Yes
        event.set()
