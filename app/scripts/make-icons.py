#!/usr/bin/env python3
"""Makes every app icon and splash image from three PNGs (needs Pillow):
   python3 scripts/make-icons.py resources/icon-1024.png resources/icon-foreground.png resources/icon-background.png
icon-1024: full square icon, no transparency. icon-foreground: transparent, subject inside the centre 66%."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent.parent
icon = Image.open(sys.argv[1]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
fore = Image.open(sys.argv[2]).convert('RGBA').resize((1024, 1024), Image.LANCZOS)
back = Image.open(sys.argv[3]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
NAVY = (11, 14, 36)
icon.save(root / 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
splash = Image.new('RGB', (2732, 2732), NAVY)
splash.paste(fore, (854, 854), fore)  # the launch image is the saucer on the game's navy
for n in ('', '-1', '-2'):
    splash.save(root / f'ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732{n}.png')
res = root / 'android/app/src/main/res'
for d, k in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    out = res / f'mipmap-{d}'; s = round(48 * k)
    icon.resize((s, s), Image.LANCZOS).save(out / 'ic_launcher.png')
    mask = Image.new('L', (s * 4, s * 4)); ImageDraw.Draw(mask).ellipse((0, 0, s * 4, s * 4), fill=255)
    rnd = icon.resize((s, s), Image.LANCZOS).convert('RGBA'); rnd.putalpha(mask.resize((s, s), Image.LANCZOS)); rnd.save(out / 'ic_launcher_round.png')
    f = round(108 * k); fore.resize((f, f), Image.LANCZOS).save(out / 'ic_launcher_foreground.png')
    back.resize((f, f), Image.LANCZOS).save(out / 'ic_launcher_background.png')
print('icons and splash written')
