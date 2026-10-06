Build (arm64 only, ad-hoc signed):
    cc -O2 -shared -fPIC -o libmmapalloc.dylib mmap_alloc.c && codesign -s - -f libmmapalloc.dylib
    cc -O2 -shared -fPIC -o libheal.dylib heal_pixels.c && codesign -s - -f libheal.dylib

libmmapalloc (why: docstring of mmap_alloc.c). Not loadable: retouch/mmapalloc.install() returns False and only
RAM release after export is lost. Test: engine/.venv/bin/python tests/test_ram_xuat.py

libheal (HM-RT-12; MIT notice in heal_pixels.c). Rebuild after EVERY edit of heal_pixels.c: tests/test_heal_van.py
check 9 requires a bit-exact match (check:retouch:heal:content). Not loadable: heal_van.kha_dung() is False,
/health omits `healVan`, the button is disabled, saved `van` strokes fall back to `quick`.
