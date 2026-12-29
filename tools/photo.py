"""Redraw the path-traced pictures as photographs with a free local image model (FLUX.2 klein 4B, Apache 2.0). Runs on the CPU, a few minutes a picture, about 9 GB of memory.
  pip install torch diffusers transformers accelerate pillow scipy scikit-image
  python tools/photo.py [names] [--src .assets/stills] [--out public/renders] [--model <folder or Hugging Face id>] [--w 1280] [--seed 1] [--force]
Wording lives in tools/photo.json. An "x-before" picture borrows every part that did not change from the finished "x-after" photograph, so the pair lines up exactly."""
import argparse, gc, hashlib, json, os, sys, tempfile, time
import numpy as np, torch
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter
from skimage.color import lab2rgb, rgb2lab
from diffusers import Flux2KleinPipeline

ap = argparse.ArgumentParser(); ap.add_argument('names', nargs='*'); ap.add_argument('--src', default='.assets/stills'); ap.add_argument('--out', default='public/renders'); ap.add_argument('--model', default=os.environ.get('KLEIN', 'black-forest-labs/FLUX.2-klein-4B')); ap.add_argument('--w', type=int, default=1280); ap.add_argument('--seed', type=int, default=1); ap.add_argument('--force', action='store_true')
a = ap.parse_args(); C = json.load(open(os.path.join(os.path.dirname(__file__), 'photo.json'))); t0 = time.time(); say = lambda m: print(f'{time.time() - t0:7.0f}s {m}', flush=True); os.makedirs(a.out, exist_ok=True)

def lock(photo, design, colour, light):
    """Keep the photograph's detail, but pull broad colour and brightness back to the 3D design"""
    A, B, s = rgb2lab(np.asarray(photo) / 255.), rgb2lab(np.asarray(design) / 255.), photo.size[0] / 1024
    for c, k, sg in ((0, light, 60), (1, colour, 14), (2, colour, 14)): A[..., c] += k * (gaussian_filter(B[..., c], sg * s) - gaussian_filter(A[..., c], sg * s))
    return Image.fromarray((np.clip(lab2rgb(A), 0, 1) * 255 + .5).astype(np.uint8))

def unchanged(d0, d1):
    """1 where two registered 3D pictures show the same thing"""
    e = np.linalg.norm(rgb2lab(np.asarray(d0) / 255.) - rgb2lab(np.asarray(d1) / 255.), axis=-1); return gaussian_filter(1. - (maximum_filter(gaussian_filter(e, 2), 9) > 5), 3)[..., None]

words = lambda n: ' '.join([C['start'], C['keep'], C['stills'][n], C['outside' if n.startswith(('decking', 'powerwash')) else 'inside']])
names = sorted((n for n in (a.names or C['stills']) if os.path.exists(f'{a.src}/{n}.png') and (a.force or not os.path.exists(f'{a.out}/{n}.webp'))), key=lambda n: (n.rsplit('-', 1)[0], n))  # "after" sorts before "before"
if not names: say('nothing to do'); sys.exit()
with torch.inference_mode():
    p = Flux2KleinPipeline.from_pretrained(a.model, transformer=None, vae=None, dtype=torch.bfloat16); said = {n: p.encode_prompt(prompt=words(n))[0].clone() for n in names}; del p; gc.collect()
    p = Flux2KleinPipeline.from_pretrained(a.model, text_encoder=None, tokenizer=None, dtype=torch.bfloat16); p.set_progress_bar_config(disable=True); say(f'{len(names)} pictures to do')
    for n in names:
        d = Image.open(f'{a.src}/{n}.png').convert('RGB'); w, h = a.w // 16 * 16, round(a.w * d.size[1] / d.size[0] / 16) * 16; d = d.resize((w, h), Image.LANCZOS)
        r = lock(p(image=[d], prompt_embeds=said[n], height=h, width=w, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(a.seed)).images[0], d, *C['lock'])
        if n.endswith('-before') and os.path.exists(f'{a.out}/{n[:-7]}-after.webp'):
            m = unchanged(d, Image.open(f'{a.src}/{n[:-7]}-after.png').convert('RGB').resize((w, h), Image.LANCZOS)); r = Image.fromarray((np.asarray(r) * (1 - m) + np.asarray(Image.open(f'{a.out}/{n[:-7]}-after.webp').convert('RGB').resize((w, h))) * m + .5).astype(np.uint8))
        r.save(f'{a.out}/{n}.webp', quality=86, method=6); say(n)
