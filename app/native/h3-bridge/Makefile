# Build sky-h3-bridge — link libh3.a from the pinned h3 build cache (NEVER clone another h3).
#
# H3_SRC points at the prebuilt cache (~/Library/Caches/SKYEngine/h3-metal/src). The bridge only
# RELINKS libh3.a + h3.h from there — reuse, do not duplicate. If the cache is gone, run
# `bash app/dong-goi-h3.sh` to rebuild it from the pin, then make here again.
#
# Frameworks: EXACTLY the set upstream h3 uses (see otool -L in BUILD-INFO.txt).
H3_SRC ?= $(HOME)/Library/Caches/SKYEngine/h3-metal/src

CC := clang
CFLAGS := -O2 -std=c11 -Wall -Wextra -I$(H3_SRC) -I.
FRAMEWORKS = -framework Foundation -framework Metal \
             -framework MetalPerformanceShaders \
             -framework MetalPerformanceShadersGraph \
             -framework Accelerate
LDLIBS = $(FRAMEWORKS) -licucore -lm

OBJS := main.o protocol.o jsmn.o h3_adapter.o ffmpeg_shim.o

sky-h3-bridge: $(OBJS) $(H3_SRC)/libh3.a
	$(CC) -o $@ $(OBJS) $(H3_SRC)/libh3.a $(LDLIBS)

main.o: main.c protocol.h h3_adapter.h ffmpeg_shim.h $(H3_SRC)/h3.h
ffmpeg_shim.o: ffmpeg_shim.c ffmpeg_shim.h
protocol.o: protocol.c protocol.h
jsmn.o: jsmn.c jsmn.h
h3_adapter.o: h3_adapter.c h3_adapter.h protocol.h jsmn.h $(H3_SRC)/h3.h

%.o: %.c
	$(CC) $(CFLAGS) -c $< -o $@

clean:
	rm -f $(OBJS) sky-h3-bridge

.PHONY: clean
