"""Builds tiling asphalt normal and roughness maps (run offline: needs numpy and scipy, Pillow)."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(7)
noise = lambda s: gaussian_filter(rng.standard_normal((512, 512)), s, mode='wrap')
unit = lambda a: (a - a.mean()) / a.std()
height = unit(noise(1.2)) + 0.5 * unit(noise(4))
dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.35
dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.35
n = np.dstack([-dx, dy, np.ones_like(dx)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save('public/textures/asphalt_normal.png', optimize=True)
rough = np.clip(225 + 18 * unit(noise(2)), 0, 255).astype(np.uint8)
Image.fromarray(np.dstack([rough] * 3)).save('public/textures/asphalt_rough.png', optimize=True)
