/* The ONLY translation unit that holds the jsmn function bodies.
 *
 * jsmn.h is vendored VERBATIM from zserge/jsmn (MIT, see the licence at the top of that file) —
 * a single-header library: including it without JSMN_HEADER defined brings in the function
 * bodies. This file is the only place that does so; every other .c file of the bridge must
 * `#define JSMN_HEADER` before including it to get only the prototypes — two translation units
 * with the bodies are a duplicate-symbol error at link time.
 */
#include "jsmn.h"
