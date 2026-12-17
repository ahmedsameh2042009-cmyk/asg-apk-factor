import sys
from PySide6.QtWidgets import QApplication
from asg_skydive.ui import FloatingNotch

def main():
    app = QApplication(sys.argv)
    app.setApplicationName("ASG SKYDIVE")
    app.setQuitOnLastWindowClosed(False)
    window = FloatingNotch()
    window.show()
    sys.exit(app.exec())

if __name__ == "__main__":
    main()
