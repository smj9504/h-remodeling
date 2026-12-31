"""The last bit of reality for "Try your finishes", before tools/layers.py or tools/shapes.py cuts the pictures into layers. The same idea and the same free local model as tools/polish.py:
the model retouches a developed picture as if it had been photographed, and only what it added (picture minus render) is kept: grain, weave, small unevenness. Colour, brightness and
every outline stay those of the render, so the layers keep fitting together.
  python tools/detail.py .assets/finishes/kitchen-1600-96 [names] [--w 1024] [--seed 3]
Needs: pip install torch diffusers transformers accelerate pillow opencv-python-headless. On 4 CPU cores a picture takes about 10 minutes at 800 pixels, and about 10 GB of memory.
Reads plan.json and raw/*.npz, writes detail/<name>.npy. What is there already stays, so a stopped run goes on where it was."""
import argparse, gc, hashlib, json, os, time
import cv2, numpy as np
from PIL import Image
from film import crisp, expose, grade, opening, settings

G = lambda x, s: cv2.GaussianBlur(x, (0, 0), s)
lab = lambda x: cv2.cvtColor(np.clip(x, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)
rgb = lambda x: np.clip(cv2.cvtColor(x.astype(np.float32), cv2.COLOR_LAB2RGB), 0, 1)

def quiet(base, px):
    """Where detail belongs to the surface itself: not on an outline or a strong pattern, where the model is a pixel off here and there"""
    L = base[..., 0]; k = np.ones((3, 3)); e = (cv2.dilate(L, k) - cv2.erode(L, k) > 11).astype(np.uint8); return 1 - G(cv2.dilate(e, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1,) * 2)).astype(np.float32), 1.2)
def invented(photo, design):
    """0..1, where the model put something the render does not have. Real grain is small; a cabinet where there was a bare wall stands out by its size"""
    s = design.shape[1] / 800; d = lab(cv2.resize(photo, design.shape[1::-1], interpolation=cv2.INTER_CUBIC)) - lab(design); d = d - G(d, 45 * s); t = np.clip((G(np.abs(G(d, 3 * s)).max(-1).astype(np.float32), 8 * s) - 7) / 5, 0, 1); return t * t * (3 - 2 * t)
def added(photo, design, light=.9, colour=.95, wide=28, hue=8, most=22):
    """What the model added, without the broad changes of colour and brightness it made as well"""
    A = lab(design); D = lab(cv2.resize(photo, design.shape[1::-1], interpolation=cv2.INTER_CUBIC)) - A; s = design.shape[1] / 1024
    D[..., 0] -= light * G(D[..., 0], wide * s); D[..., 1:] -= colour * G(D[..., 1:], hue * s); D[..., 0] = np.clip(D[..., 0], -most, most); return D * (quiet(A, max(1, round(2 * s))) * (1 - invented(photo, design)))[..., None]
def moved(photo, design):
    """How many pixels of the design the model shifted the whole picture. Its lines are what counts, not its brightness"""
    line = lambda x: (lambda L: np.log1p(np.hypot(cv2.Sobel(L, cv2.CV_64F, 1, 0), cv2.Sobel(L, cv2.CV_64F, 0, 1))))(G(lab(x)[..., 0], 1)); H, W = design.shape[:2]
    return float(np.hypot(*cv2.phaseCorrelate(line(design), line(cv2.resize(photo, (W, H), interpolation=cv2.INTER_CUBIC)), cv2.createHanningWindow((W, H), cv2.CV_64F))[0]))
class Detail:
    """Detail for the pictures of a room. What a picture shares with the first one has the same detail in both, only the parts that are new have their own: so a layer differs from the room by its material and nothing else"""
    def __init__(self, folder, first): self.folder, self.first, self.got = folder, first, {}
    def get(self, n):
        f = f'{self.folder}/{n}.npy'
        if n not in self.got: self.got[n] = np.load(f).astype(np.float32) if self.folder and os.path.exists(f) else None
        return self.got[n]
    def on(self, img, parts, but=0):
        """parts: (picture whose detail it is, share of the pixels) of everything that is not as in the first picture. `but`: share that gets none"""
        d = self.get(self.first)
        if d is None: return img
        for n, c in parts:
            if n != self.first and self.get(n) is not None: d = d * (1 - c[..., None]) + self.get(n) * c[..., None]
        return rgb(lab(img) + d * (1 - np.asarray(but, np.float32)[..., None]))

HERE = os.path.dirname(os.path.abspath(__file__))
def widen(net):
    """A CPU without bf16 instructions multiplies fp32 several times faster: keep the weights small and widen them only while they are used"""
    import torch; F = torch.nn.functional
    def fast(m): return lambda x: F.linear(x.float(), m.weight.float(), None if m.bias is None else m.bias.float())
    for m in net.modules():
        if isinstance(m, torch.nn.Linear): m.forward = fast(m)
        elif next(m.children(), None) is None:
            for q in m.parameters(recurse=False): q.data = q.data.float()
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('names', nargs='*'); ap.add_argument('--model', default=os.environ.get('KLEIN', 'black-forest-labs/FLUX.2-klein-4B')); ap.add_argument('--w', type=int, default=0, help='width the model works at; 0 = as rendered'); ap.add_argument('--seed', type=int, default=3); ap.add_argument('--look', default=f'{HERE}/look.json')
    a = ap.parse_args(); C = json.load(open(f'{HERE}/finishes.json')); P = json.load(open(f'{a.dir}/plan.json')); R = C['rooms'][P['room']]; LIGHT = settings(json.load(open(a.look)), [[P['room'], 1]]) | {'grain': 0} | ({'vignette': 0} if P.get('around') else {}); t0 = time.time(); say = lambda m: print(f'{time.time() - t0:7.0f}s {m}', flush=True)
    out = f'{a.dir}/detail'; os.makedirs(out, exist_ok=True); picks = P['picks']; first = next(iter(picks))
    # Only what is in the picture: told of an oak vanity, the model builds one into an empty room
    there = lambda q, k: q.get(R.get('of', {}).get(k, k)) != 'none'; words = lambda n: C['first'].replace('…', R['room'].replace('…', ', '.join(R[k][v] for k, v in picks[n].items() if k != 'of' and there(picks[n], k) and v in R.get(k, {}))))
    tag = lambda n: hashlib.sha1(f'{words(n)}|{a.w}|{a.seed}'.encode()).hexdigest()[:16]; done = lambda n: os.path.exists(f'{out}/{n}.npy') and os.path.exists(f'{out}/{n}.{tag(n)}')  # another wording, size or seed is another picture
    def spot(q, n):
        """Where the part that is new in this picture stands, with some of the room around it. The rest need not be done again"""
        H, W = q['light'].shape[:2]; s = P['slots'].get(n)
        if not s or s not in q: return 0, H, 0, W
        # A small piece tells the model too little about the room, and a long narrow one comes back shifted by some pixels
        def reach(v, least, most):
            if not len(v): return 0, most
            m = W // 16; lo, hi = max(0, int(v[0]) - m), min(most, int(v[-1]) + m); more = max(0, min(most, round(least)) - (hi - lo)); lo = max(0, min(lo - more // 2, most - (hi - lo) - more)); return lo, max(hi, min(most, lo + round(least)))
        on = q[s] > .03; x0, x1 = reach(np.flatnonzero(on.any(0)), W * .48, W); return *reach(np.flatnonzero(on.any(1)), (x1 - x0) * .6, H), x0, x1
    names = [n for n in picks if (not a.names or n in a.names) and not done(n)]; q = np.load(f'{a.dir}/raw/{first}.npz'); full = q['light'].shape[1]; ex = expose(opening(q['light'].astype(np.float32), P.get('around')), float(q['exposure']), LIGHT['mean'], LIGHT['mean'], LIGHT)
    if not names: return say('nothing to do')
    import torch; from diffusers import Flux2KleinPipeline; slow = not torch.cuda.is_available() and not any(k in open('/proc/cpuinfo').read() for k in ('avx512_bf16', 'amx_bf16'))
    def photograph(p, d, said):
        """The model works in steps of 16 pixels: fill up with a mirrored edge, so that nothing is stretched and every edge stays where it is"""
        H, W = d.shape[:2]; w = max(256, round(W * (a.w or full) / full / 16) * 16); im = Image.fromarray((d * 255 + .5).astype(np.uint8)); h = round(H * w / W); im = np.asarray(im.resize((w, h), Image.LANCZOS)); im = Image.fromarray(np.pad(im, ((0, -h % 16), (0, 0), (0, 0)), mode='reflect'))
        r = p(image=[im], prompt_embeds=said, height=im.size[1], width=w, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(a.seed)).images[0]; return np.asarray(r.crop((0, 0, w, h))).astype(np.float32) / 255
    key = lambda n: f'{out}/words-{hashlib.sha1(words(n).encode()).hexdigest()[:16]}.pt'
    with torch.inference_mode():
        if need := [n for n in names if not os.path.exists(key(n))]:
            p = Flux2KleinPipeline.from_pretrained(a.model, transformer=None, vae=None, dtype=torch.bfloat16)
            if slow: widen(p.text_encoder)
            for n in need: torch.save(p.encode_prompt(prompt=words(n))[0].clone(), key(n))
            del p; gc.collect(); say(f'{len(need)} descriptions read')
        p = Flux2KleinPipeline.from_pretrained(a.model, text_encoder=None, tokenizer=None, dtype=torch.bfloat16); p.set_progress_bar_config(disable=True)
        if slow: p.vae.float(); widen(p.transformer)
        say(f'{len(names)} pictures to do')
        for n in names:
            q = np.load(f'{a.dir}/raw/{n}.npz'); whole = np.clip(crisp(grade(q['light'].astype(np.float32), ex, LIGHT), LIGHT), 0, 1)
            for y0, y1, x0, x1 in (spot(q, n), (0, whole.shape[0], 0, whole.shape[1])):
                d = whole[y0:y1, x0:x1]; x = photograph(p, d, torch.load(key(n))); off = moved(x, d)
                if off < 1 + full / 1000: break
                say(f'{n}: shifted by {off:.1f} pixels')
            else: x = cv2.resize(d, x.shape[1::-1], interpolation=cv2.INTER_AREA)  # better plain than doubled outlines
            Image.fromarray((x * 255 + .5).astype(np.uint8)).save(f'{out}/{n}-model.jpg', quality=92)
            new = float(invented(x, d).mean()); new > .02 and say(f'{n}: {new:.0%} of it is made up and left out'); D = np.zeros((*q['light'].shape[:2], 3), np.float16); D[y0:y1, x0:x1] = added(x, d); np.save(f'{out}/{n}.part.npy', D); os.replace(f'{out}/{n}.part.npy', f'{out}/{n}.npy'); [os.remove(f'{out}/{f}') for f in os.listdir(out) if f.startswith(n + '.') and f != n + '.npy']; open(f'{out}/{n}.{tag(n)}', 'w').close(); say(n)

if __name__ == '__main__': main()
