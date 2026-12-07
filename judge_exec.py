"""Apply child-only limits before exec, avoiding preexec_fn in threaded handlers."""
import os
import resource
import sys

def limit(kind, value):
    _, hard = resource.getrlimit(kind)
    bound = value if hard == resource.RLIM_INFINITY else min(value, hard)
    resource.setrlimit(kind, (bound, bound))

limit(resource.RLIMIT_CPU, int(sys.argv[1]))
limit(resource.RLIMIT_NOFILE, 128)
limit(resource.RLIMIT_NPROC, 2048 if sys.platform == "darwin" else 128)
limit(resource.RLIMIT_FSIZE, 16 << 20)
limit(resource.RLIMIT_CORE, 0)
if sys.platform.startswith('linux') and sys.argv[2] not in ('java','javac'):
    limit(resource.RLIMIT_AS, 256 << 20)
os.execvp(sys.argv[2], sys.argv[2:])
