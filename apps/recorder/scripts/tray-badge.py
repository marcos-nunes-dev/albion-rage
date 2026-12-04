# Makes resources/icon-update.png: the app icon with a notification badge (an amber dot with "!") in the
# top-right corner, shown in the tray next to the clock while an update waits (main.ts syncTray).
# Big on purpose: Windows draws the tray icon at 16-24 px. Run again if icon.png changes:
#   python apps/recorder/scripts/tray-badge.py
from pathlib import Path

from PIL import Image, ImageDraw

here = Path(__file__).resolve().parent.parent / 'resources'
S = 4  # drawn 4x and scaled down: smooth edges
base = Image.open(here / 'icon.png').convert('RGBA').resize((64 * S, 64 * S), Image.LANCZOS)
d = ImageDraw.Draw(base)
r = 15 * S
cx, cy = 64 * S - r - 1 * S, r + 1 * S
# a dark ring cuts the badge off the logo, then the amber dot
d.ellipse((cx - r - 3 * S, cy - r - 3 * S, cx + r + 3 * S, cy + r + 3 * S), fill=(14, 16, 21, 255))
d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(251, 191, 36, 255))
# "!" in the dark of the ring
w = 4 * S
d.rounded_rectangle((cx - w // 2, cy - 9 * S, cx + w // 2, cy + 3 * S), radius=w // 2, fill=(14, 16, 21, 255))
d.ellipse((cx - w // 2, cy + 5 * S, cx + w // 2, cy + 5 * S + w), fill=(14, 16, 21, 255))
base.resize((64, 64), Image.LANCZOS).save(here / 'icon-update.png')
print('ok', here / 'icon-update.png')
