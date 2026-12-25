"""Prints the smoke screenshots as small JPEGs in base64, so they can be read from the build log."""
import base64, glob, io
from PIL import Image

for path in sorted(glob.glob('smoke/*.png')):
    image = Image.open(path).convert('RGB')
    image.thumbnail((420, 940))
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=70)
    print(f'SHOT {path} {base64.b64encode(out.getvalue()).decode()}')
