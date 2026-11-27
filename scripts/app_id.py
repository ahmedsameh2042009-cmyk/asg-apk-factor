#!/usr/bin/env python3
"""app_id.py URL JOB_ID -> unique Android applicationId: com.asg.<slug><8hex>"""
import hashlib, re, sys, urllib.parse
host = urllib.parse.urlparse(sys.argv[1] if "//" in sys.argv[1] else "https://" + sys.argv[1]).hostname or "app"
slug = re.sub(r"[^a-z0-9]", "", re.sub(r"^www\.", "", host.lower()).split(".")[0])[:14] or "app"
if not slug[0].isalpha(): slug = "a" + slug
print(f"com.asg.{slug}{hashlib.sha1((sys.argv[2] + sys.argv[1]).encode()).hexdigest()[:8]}")
