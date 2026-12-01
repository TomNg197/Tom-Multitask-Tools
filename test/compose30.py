# /usr/bin/python3 test/compose30.py <dir> [<dest>]: paste <name>.view.png into <name>.ui.png at the view bounds -> <dest>/<name>.png
# (capturePage only sees one webContents: the app frame and the web page are captured separately)
import json, os, sys
from PIL import Image
d = sys.argv[1]; dest = sys.argv[2] if len(sys.argv) > 2 else d
os.makedirs(dest, exist_ok=True)
shots = json.load(open(os.path.join(d, 'shots.json')))
for name, m in shots.items():
    img = Image.open(os.path.join(d, name + '.ui.png')).convert('RGB')
    b = m.get('view')
    if b:
        v = Image.open(os.path.join(d, name + '.view.png')).convert('RGB')
        sx = img.width / float(m['w'])
        v = v.resize((round(b['width'] * sx), round(b['height'] * sx)))
        img.paste(v, (round(b['x'] * sx), round(b['y'] * sx)))
    img.save(os.path.join(dest, name + '.png'))
print('composed', len(shots))
