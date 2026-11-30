# #620: measure.mjs's window screenshots (xwd, 32 bits per pixel) as PNG, beside each file; no image library needed.
#   python3 -I xwd2png.py <shot.xwd>...
import struct, sys, zlib


def conv(src, dst):
    b = open(src, 'rb').read()
    h = struct.unpack('>25I', b[:100])
    hs, w, hh, stride, nc = h[0], h[4], h[5], h[12], h[19]
    px = b[hs + nc * 12:]
    raw = bytearray()
    for y in range(hh):
        raw.append(0)
        row = px[y * stride:y * stride + w * 4]
        for x in range(w):
            raw += bytes((row[x * 4 + 2], row[x * 4 + 1], row[x * 4]))

    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, hh, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(bytes(raw), 6)) + chunk(b'IEND', b''))
    open(dst, 'wb').write(png)


for s in sys.argv[1:]:
    conv(s, s.replace('.xwd', '.png'))
