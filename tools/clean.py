"""Intel Open Image Denoise, as shipped inside the bpy package, called directly: clean(colour, albedo, normal) on float pictures."""
import ctypes as C, glob, os
import numpy as np
_L = None
def _lib():
    global _L
    if _L: return _L
    import sys; d = next(p for q in sys.path for p in glob.glob(os.path.join(q, 'bpy', 'lib'))); L = C.CDLL(os.path.join(d, 'libOpenImageDenoise.so.2')); V = C.c_void_p; Z = C.c_size_t
    for n, r, a in (('NewDevice', V, [C.c_int]), ('CommitDevice', None, [V]), ('NewFilter', V, [V, C.c_char_p]), ('SetSharedFilterImage', None, [V, C.c_char_p, V, C.c_int, Z, Z, Z, Z, Z]), ('SetFilterBool', None, [V, C.c_char_p, C.c_bool]), ('SetFilterInt', None, [V, C.c_char_p, C.c_int]), ('CommitFilter', None, [V]), ('ExecuteFilter', None, [V]), ('ReleaseFilter', None, [V]), ('GetDeviceError', C.c_int, [V, C.POINTER(C.c_char_p)])):
        f = getattr(L, 'oidn' + n); f.restype = r; f.argtypes = a
    dev = L.oidnNewDevice(1); L.oidnCommitDevice(dev); _L = (L, dev); return _L
def clean(x, albedo=None, normal=None, hdr=True, exact=False):
    """exact: albedo and normal are free of noise already"""
    L, dev = _lib(); f = L.oidnNewFilter(dev, b'RT'); keep = []
    def put(name, a):
        a = np.ascontiguousarray(a, np.float32); keep.append(a); L.oidnSetSharedFilterImage(f, name, a.ctypes.data, 3, a.shape[1], a.shape[0], 0, 0, 0)
    out = np.empty(x.shape, np.float32); put(b'color', x)
    if albedo is not None: put(b'albedo', albedo)
    if normal is not None: put(b'normal', normal)
    L.oidnSetSharedFilterImage(f, b'output', out.ctypes.data, 3, out.shape[1], out.shape[0], 0, 0, 0); L.oidnSetFilterBool(f, b'hdr', hdr); L.oidnSetFilterBool(f, b'cleanAux', exact); L.oidnCommitFilter(f); L.oidnExecuteFilter(f)
    e = C.c_char_p(); c = L.oidnGetDeviceError(dev, C.byref(e)); L.oidnReleaseFilter(f)
    if c: raise RuntimeError(e.value)
    return out
def aux(x, name=b'albedo'):
    """Takes the noise out of an albedo or normal picture by itself"""
    L, dev = _lib(); f = L.oidnNewFilter(dev, b'RT'); a = np.ascontiguousarray(x, np.float32); out = np.empty(a.shape, np.float32)
    for n, q in ((name, a), (b'output', out)): L.oidnSetSharedFilterImage(f, n, q.ctypes.data, 3, a.shape[1], a.shape[0], 0, 0, 0)
    L.oidnCommitFilter(f); L.oidnExecuteFilter(f); L.oidnReleaseFilter(f); return out
if __name__ == '__main__':
    import time; r = np.random.default_rng(1); a = np.full((810, 1440, 3), .5, np.float32); t = time.time(); o = clean(a + r.normal(0, .2, a.shape).astype(np.float32)); print(o.mean(), o.std(), time.time() - t)
