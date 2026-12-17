import tempfile, time, wave
import numpy as np
import sounddevice as sd
from faster_whisper import WhisperModel

class VoiceEngine:
    def __init__(self, model_name="base", silence_seconds=1.35):
        self.model_name = model_name
        self.silence_seconds = silence_seconds
        self.model = None
        self.stop_requested = False

    def record(self, max_seconds=90, sample_rate=16000, threshold=0.010):
        self.stop_requested = False
        chunks = []
        speech_started = False
        silent_time = 0.0
        blocksize = int(sample_rate * 0.10)

        def callback(indata, frames, time_info, status):
            nonlocal speech_started, silent_time
            data = indata[:, 0].copy()
            chunks.append(data)
            rms = float(np.sqrt(np.mean(data * data) + 1e-12))
            if rms >= threshold:
                speech_started = True
                silent_time = 0.0
            elif speech_started:
                silent_time += frames / sample_rate

        started = time.monotonic()
        with sd.InputStream(samplerate=sample_rate, channels=1, dtype="float32",
                            blocksize=blocksize, callback=callback):
            while not self.stop_requested and time.monotonic() - started < max_seconds:
                time.sleep(0.05)
                if speech_started and silent_time >= self.silence_seconds:
                    break
        if not chunks or not speech_started:
            return None
        audio = np.concatenate(chunks)
        pcm = np.clip(audio * 32767, -32768, 32767).astype(np.int16)
        handle = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
        handle.close()
        with wave.open(handle.name, "wb") as wf:
            wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sample_rate)
            wf.writeframes(pcm.tobytes())
        return handle.name

    def transcribe(self, path):
        if self.model is None:
            self.model = WhisperModel(self.model_name, device="cpu", compute_type="int8")
        segments, info = self.model.transcribe(
            path, language="ar", beam_size=3, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400}
        )
        return " ".join(s.text.strip() for s in list(segments)).strip()
