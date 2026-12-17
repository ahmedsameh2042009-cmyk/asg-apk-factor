def speak(text):
    try:
        import pyttsx3
        engine = pyttsx3.init()
        voices = engine.getProperty("voices") or []
        arabic_voice = None
        for voice in voices:
            info = (str(getattr(voice, "name", "")) + " " +
                    str(getattr(voice, "id", ""))).lower()
            if "arab" in info or "ar-" in info:
                arabic_voice = voice.id
                break
        if arabic_voice:
            engine.setProperty("voice", arabic_voice)
        engine.setProperty("rate", 175)
        engine.say(str(text)[:500])
        engine.runAndWait()
        engine.stop()
        return True
    except Exception:
        return False
