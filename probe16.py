import sys, os, glob, json, traceback, subprocess

INT = r"C:\cgapp\ContentGenerator\_internal"
print("PY", sys.version, sys.executable, flush=True)
try:
    names = os.listdir(INT)
    print("KEYDIRS", [d for d in names if d.lower() in (
        "pkg_resources", "setuptools", "_distutils_hack", "edge_tts", "phonemizer",
        "kokoro_onnx", "language_tags", "espeakng_loader", "contentgenerator")], flush=True)
    print("DISTINFO", [d for d in names if d.endswith(".dist-info") and any(
        k in d.lower() for k in ("edge", "kokoro", "phonem", "lang", "espeak", "setuptools"))], flush=True)
except Exception:
    traceback.print_exc()

for md in glob.glob(os.path.join(INT, "edge_tts-*.dist-info", "METADATA")):
    try:
        for ln in open(md, encoding="utf-8", errors="replace").read().splitlines()[:6]:
            if ln.lower().startswith(("name:", "version:")):
                print("EDGETTS_META", ln, flush=True)
    except Exception:
        pass

sys.path.insert(0, INT)
for mod in ("edge_tts", "phonemizer", "language_tags", "espeakng_loader", "kokoro_onnx"):
    try:
        m = __import__(mod)
        print("IMPORT_OK", mod, getattr(m, "__file__", None), flush=True)
    except Exception:
        print("IMPORT_FAIL", mod, flush=True)
        traceback.print_exc()

try:
    import importlib.resources as ir
    print("FILES_PHONEMIZER", ir.files("phonemizer"), flush=True)
except Exception:
    print("FILES_FAIL", flush=True)
    traceback.print_exc()

try:
    import importlib.metadata as im
    print("META_VERSION", im.version("kokoro-onnx"), flush=True)
except Exception:
    print("META_FAIL", flush=True)
    traceback.print_exc()

try:
    import kokoro_onnx
    k = kokoro_onnx.Kokoro(r"C:\models\kokoro\kokoro-v1.0.onnx", r"C:\models\kokoro\voices-v1.0.bin")
    print("KOKORO_INIT_OK", flush=True)
    audio, sr = k.create("Hello from the test machine.", voice="af_heart", speed=1.0, lang="en-us")
    print("KOKORO_SYNTH_OK", sr, len(audio), flush=True)
except Exception:
    print("KOKORO_FAIL", flush=True)
    traceback.print_exc()

try:
    import asyncio, edge_tts
    async def go():
        c = edge_tts.Communicate("Hello from the test machine.", "en-US-AriaNeural")
        await c.save(r"C:\et_bundled.mp3")
    asyncio.run(go())
    print("EDGE_BUNDLED_OK", os.path.getsize(r"C:\et_bundled.mp3"), flush=True)
except Exception:
    print("EDGE_BUNDLED_FAIL", flush=True)
    traceback.print_exc()
