"""Crop the generated transparent sheet into optimized, padded animation layers.

Usage: python docs/motion-artwork/prepare-assets.py path/to/generated-sheet.png
"""
import sys
from pathlib import Path
from PIL import Image

source = Image.open(sys.argv[1]).convert('RGBA')
boxes = {
    'donor': (0, 75, 506, 508),
    'inspection': (526, 70, 1018, 501),
    'clinic': (1036, 80, 1536, 485),
    'parcel': (20, 550, 500, 974),
    'record': (502, 575, 1045, 942),
    'seal': (1065, 550, 1490, 975),
}
destination = Path(__file__).resolve().parents[2] / 'frontend/src/assets/illustrations'
destination.mkdir(parents=True, exist_ok=True)
for name, box in boxes.items():
    layer = source.crop(box)
    layer.thumbnail((368, 368), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (384, 384))
    canvas.paste(layer, ((384 - layer.width) // 2, (384 - layer.height) // 2))
    canvas.save(destination / f'{name}.webp', 'WEBP', quality=86, method=4)
    print(name, (destination / f'{name}.webp').stat().st_size)
