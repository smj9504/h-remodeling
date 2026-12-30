"""Redraw the pictures of one room (tools/stills.mjs finishes) as photographs, before tools/layers.py cuts them into layers. Same free local model and wording file as tools/photo.py.
  python tools/photo_layers.py .assets/finishes/kitchen-1600-96 --room kitchen [names] [--w 1280] [--seed 1]
Needs: pip install torch diffusers transformers accelerate pillow scipy scikit-image. On 4 CPU cores a picture takes about 10 minutes at 800 pixels, and about 10 GB of memory.
Reads plan.json and raw/*.npz, writes photo/*.png. What is there already stays, so a stopped run goes on where it was. `base` comes first: every other picture gets the same light as the photograph of the base."""
import argparse, gc, hashlib, json, os, time
import numpy as np, torch
from PIL import Image, PngImagePlugin
from scipy.ndimage import gaussian_filter
from skimage.color import lab2rgb, rgb2lab
from diffusers import Flux2KleinPipeline
from film import expose, grade

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('names', nargs='*'); ap.add_argument('--room', required=True); ap.add_argument('--model', default=os.environ.get('KLEIN', 'black-forest-labs/FLUX.2-klein-4B')); ap.add_argument('--w', type=int, default=0, help='width the model works at; 0 = as rendered'); ap.add_argument('--seed', type=int, default=1); ap.add_argument('--look', default=f'{HERE}/look.json'); ap.add_argument('--out', default='photo')
a = ap.parse_args(); C = json.load(open(f'{HERE}/photo.json')); R = C['finishes'][a.room]; P = json.load(open(f'{a.dir}/plan.json')); white = json.load(open(a.look)).get('white', (.955, 1, 1.085)); t0 = time.time(); say = lambda m: print(f'{time.time() - t0:7.0f}s {m}', flush=True)
out = f'{a.dir}/{a.out}'; os.makedirs(out, exist_ok=True); first = {p['id']: p['options'][0] for p in P['parts']}
picks = {'base': first, **{f"{p['id']}-{o}": {**first, p['id']: o} for p in P['parts'] for o in p['options'][1:]}, **{f'check-{k}': v for k, v in P.get('checks', {}).items()}}
words = lambda n: ' '.join([C['start'], C['keep'], *(R[k][v] for k, v in picks[n].items()), R['room'], C['inside']])
tag = lambda n: hashlib.sha1(f'{words(n)}|{a.w}|{a.seed}'.encode()).hexdigest()[:16]  # another wording, size or seed is another picture
done = lambda n: os.path.exists(f'{out}/{n}.png') and Image.open(f'{out}/{n}.png').info.get('made') == tag(n)
names = [n for n in picks if (not a.names or n in a.names) and not done(n)]
B = np.load(f'{a.dir}/raw/base.npz'); ex = expose(B['light'].astype(np.float32), float(B['exposure']), .42, .6, white)
design = lambda n: np.clip(grade(np.load(f'{a.dir}/raw/{n}.npz')['light'].astype(np.float32), ex, white), 0, 1)

def widen(net):
    """A CPU without bf16 instructions multiplies fp32 several times faster: keep the weights small and widen them only while they are used"""
    F = torch.nn.functional
    def fast(m): return lambda x: F.linear(x.float(), m.weight.float(), None if m.bias is None else m.bias.float())
    for m in net.modules():
        if isinstance(m, torch.nn.Linear): m.forward = fast(m)
        elif next(m.children(), None) is None:
            for q in m.parameters(recurse=False): q.data = q.data.float()
slow = not torch.cuda.is_available() and not any(k in open('/proc/cpuinfo').read() for k in ('avx512_bf16', 'amx_bf16'))
def photograph(p, d, said):
    """The model works in steps of 16 pixels: fill up with a mirrored edge, so that nothing is stretched and every edge stays where it is"""
    H, W = d.shape[:2]; w = (a.w or W) // 16 * 16; im = Image.fromarray((d * 255 + .5).astype(np.uint8)); h = round(H * w / W); im = np.asarray(im.resize((w, h), Image.LANCZOS)); im = Image.fromarray(np.pad(im, ((0, -h % 16), (0, 0), (0, 0)), mode='reflect'))
    r = p(image=[im], prompt_embeds=said, height=im.size[1], width=w, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(a.seed)).images[0]
    return np.asarray(r.crop((0, 0, w, h)).resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
def match(photo, d, base, d0):
    """Broad colour and brightness of the design, changed the way the base picture changed when it became a photograph: all layers stand in the same light"""
    A, D, B, D0 = (rgb2lab(x) for x in (photo, d, base, d0)); s = photo.shape[1] / 1024
    for c, k, sg in ((0, C['lock'][0], 40), (1, C['lock'][0], 20), (2, C['lock'][0], 20)): g = lambda x: gaussian_filter(x[..., c], sg * s); A[..., c] += k * (g(D) + g(B) - g(D0) - g(A))
    return np.clip(lab2rgb(A), 0, 1)
def put(x, n): t = PngImagePlugin.PngInfo(); t.add_text('made', tag(n)); Image.fromarray((x * 255 + .5).astype(np.uint8)).save(f'{out}/{n}.part', format='PNG', pnginfo=t); os.replace(f'{out}/{n}.part', f'{out}/{n}.png')

if not names: say('nothing to do'); raise SystemExit
key = lambda n: f'{out}/words-{hashlib.sha1(words(n).encode()).hexdigest()[:16]}.pt'
with torch.inference_mode():
    if need := [n for n in names if not os.path.exists(key(n))]:
        p = Flux2KleinPipeline.from_pretrained(a.model, transformer=None, vae=None, dtype=torch.bfloat16)
        if slow: widen(p.text_encoder)
        for n in need: torch.save(p.encode_prompt(prompt=words(n))[0].clone(), key(n))
        del p; gc.collect(); say(f'{len(need)} descriptions read')
    p = Flux2KleinPipeline.from_pretrained(a.model, text_encoder=None, tokenizer=None, dtype=torch.bfloat16); p.set_progress_bar_config(disable=True)
    if slow: p.vae.float(); widen(p.transformer)
    say(f'{len(names)} pictures to do'); d0 = design('base')
    for n in names:
        d = design(n); r = photograph(p, d, torch.load(key(n)))
        if n != 'base': r = match(r, d, np.asarray(Image.open(f'{out}/base.png').convert('RGB')) / 255., d0)
        put(r, n); say(n)
