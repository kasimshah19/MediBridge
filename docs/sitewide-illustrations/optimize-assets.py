"""Optimize generated RGBA sources; pass the session's generated-images folder."""
import json
import sys
from pathlib import Path
from PIL import Image

source_dir = Path(sys.argv[1])
root = Path(__file__).resolve().parents[2]
destination = root / 'frontend/src/assets/illustrations'
sources = {
    'pharmacy-shelf': ('exec-69acd8c1-8824-42a3-a794-6b96f4923ce6.png', (768, 512)),
    'community-network': ('exec-b74fcafb-1628-4fc7-935c-b20c488570df.png', (768, 512)),
    'clinic-intake': ('exec-bad8cf46-399e-45a1-ab90-b8e1773c1e87.png', (768, 512)),
    'review-folder': ('exec-cb6117e1-dc6e-45d2-a914-580c56d6351f.png', (384, 384)),
}
manifest = []
proof = Image.new('RGB', (800, 960), '#ffffff')
for index, (name, (filename, size)) in enumerate(sources.items()):
    original = Image.open(source_dir / filename).convert('RGBA')
    assert original.getchannel('A').getextrema()[0] == 0, 'Source must have true transparency'
    layer = original.resize(size, Image.Resampling.LANCZOS)
    output = destination / f'{name}.webp'
    layer.save(output, 'WEBP', quality=84, method=6)
    manifest.append({'file': str(output.relative_to(root)).replace('\\', '/'), 'source': filename, 'width': size[0], 'height': size[1], 'bytes': output.stat().st_size, 'alpha': True})
    thumbnail = layer.copy()
    thumbnail.thumbnail((360, 220), Image.Resampling.LANCZOS)
    for column, background in enumerate(['#f7f6f2', '#14201e']):
        tile = Image.new('RGBA', (400, 240), background)
        tile.alpha_composite(thumbnail, ((400 - thumbnail.width) // 2, (240 - thumbnail.height) // 2))
        proof.paste(tile.convert('RGB'), (column * 400, index * 240))
proof.save(root / '.tmp/sitewide-transparency.png')
(root / 'docs/sitewide-illustrations/assets.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(json.dumps(manifest))
