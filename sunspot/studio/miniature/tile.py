# 사진 질감을 이음매 없는 반복 무늬로 바꾼다: 색(평균이 회색인 곱셈값)과 노멀. 거칠기는 study.ts가 색에서 계산한다.
# blender -b --factory-startup -P tile.py -- <wood.jpg, linen.jpg, plaster.jpg가 있는 폴더> [저장할 폴더]
# 원본은 Google Flow(Nano Banana 3, 2K)로 만든 정면·고른 조명의 재질 사진이다. 크고 다시 만들 수 있어 저장소에는 넣지 않는다.
#   wood    21:9  이음매 없는 참나무 상판, 결은 가로
#   linen   1:1   약 15cm 폭의 굵은 리넨 평직, 실은 가로와 세로
#   plaster 1:1   약 1.4m 폭의 손으로 바른 회벽
import bpy, sys
import numpy as np
from pathlib import Path

args = sys.argv[sys.argv.index('--') + 1:]
SRC = Path(args[0])
OUT = Path(args[1]) if len(args) > 1 else Path(__file__).resolve().parent
# 이름: 가로, 세로, 색의 대비, 볼록한 정도
TILES = {'wood': (2048, 1024, 2.5, 1.), 'linen': (1024, 1024, .9, 1.6), 'plaster': (1024, 1024, 2.2, 1.6)}


def load(path, ratio):
    """그림을 읽어 가운데를 원하는 비율로 자른다."""
    im = bpy.data.images.load(str(path))
    W, H = im.size
    a = np.empty(W * H * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(H, W, 4)[..., :3]
    cw, ch = (W, int(W / ratio)) if W / H < ratio else (int(H * ratio), H)
    y, x = (H - ch) // 2, (W - cw) // 2
    return a[y:y + ch, x:x + cw]


def fit(a, w, h):
    """넓이 평균으로 줄인 뒤 선형 보간으로 크기를 맞춘다."""
    k = max(1, min(a.shape[1] // w, a.shape[0] // h))
    a = a[:a.shape[0] // k * k, :a.shape[1] // k * k]
    a = a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, 3).mean((1, 3))
    y, x = np.linspace(0, a.shape[0] - 1.001, h), np.linspace(0, a.shape[1] - 1.001, w)
    j, i = y.astype(int), x.astype(int)
    v, u = (y - j)[:, None, None], (x - i)[None, :, None]
    return (a[j][:, i] * (1 - u) + a[j][:, i + 1] * u) * (1 - v) + (a[j + 1][:, i] * (1 - u) + a[j + 1][:, i + 1] * u) * v


def blur(x, s):
    """가장자리를 뒤집어 이어 붙인 뒤 FFT로 흐린다."""
    p = np.concatenate([x, x[::-1]], 0)
    p = np.concatenate([p, p[:, ::-1]], 1)
    fy, fx = np.fft.fftfreq(p.shape[0])[:, None], np.fft.fftfreq(p.shape[1])[None]
    g = np.exp(-2 * (np.pi * s) ** 2 * (fx * fx + fy * fy))
    return np.stack([np.fft.ifft2(np.fft.fft2(p[..., c]) * g).real for c in range(3)], -1)[:x.shape[0], :x.shape[1]]


def wrap(a, w, h):
    """넓게 뽑은 그림의 끝을 반대쪽과 겹쳐 이음매를 없앤다."""
    mx, my = a.shape[1] - w, a.shape[0] - h
    t = np.linspace(0, 1, mx)[None, :, None]
    t = t * t * (3 - 2 * t)
    b = a[:, :w].copy()
    b[:, :mx] = a[:, w:] * (1 - t) + a[:, :mx] * t
    t = np.linspace(0, 1, my)[:, None, None]
    t = t * t * (3 - 2 * t)
    c = b[:h].copy()
    c[:my] = b[h:] * (1 - t) + b[:my] * t
    return c


def save(name, rgb, quality):
    """0~1 배열(아래 줄부터)을 그대로 8비트 WebP로 저장한다."""
    h, w = rgb.shape[:2]
    p = np.ones((h, w, 4), np.float32)
    p[..., :3] = rgb
    im = bpy.data.images.new(name, w, h)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(p.ravel())
    im.file_format = 'WEBP'
    im.save(filepath=str(OUT / (name + '.webp')), quality=quality)
    print('저장', name, w, h, (OUT / (name + '.webp')).stat().st_size)


for name, (w, h, contrast, bump) in TILES.items():
    a = fit(load(SRC / (name + '.jpg'), w / h), w + int(w * .12), h + int(h * .12))
    a = a / np.maximum(blur(a, min(w, h) * .22), .02)  # 넓은 밝기 차이(조명)를 없앤다
    a = wrap(a, w, h)
    a /= a.mean((0, 1))
    a = 1 + (a - 1) * contrast
    lum = a.mean(-1)
    gx, gy = ((np.roll(lum, -1, k) - np.roll(lum, 1, k)) * bump for k in (1, 0))
    n = np.stack([-gx, -gy, np.ones_like(lum)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # 이음매를 건너는 차이가 안쪽 이웃 차이와 비슷해야 한다 (1 안팎)
    seam = max(np.abs(lum[:, 0] - lum[:, -1]).mean() / np.abs(np.diff(lum, axis=1)).mean(),
               np.abs(lum[0] - lum[-1]).mean() / np.abs(np.diff(lum, axis=0)).mean())
    print(name, '이음매', round(float(seam), 2))
    save(name, np.clip(a * .5, 0, 1) ** (1 / 2.2), 86)
    save(name + '_n', n * .5 + .5, 84)
