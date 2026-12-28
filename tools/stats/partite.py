"""
Le partite da uno o piu' archivi, una per riga, senza doppioni.

    python3 -I tools/stats/partite.py [--da 16.10] [--a 16.17] FILE.jsonl.gz [ALTRI...]

--da e --a tengono solo certe patch. Serve a rifare i conti quando si scaricano
partite nuove: gli archivi vecchi e nuovi si danno insieme, e una patch che ha
cambiato molto si puo' studiare da sola. Le righe restano come sono: qui si leggono
solo la patch e il numero della partita.
"""
import sys, gzip, re

args, files, span = sys.argv[1:], [], {"--da": (0, 0), "--a": (999, 99)}
while args:
    a = args.pop(0)
    if a in span: span[a] = tuple(int(x) for x in args.pop(0).split(".")[:2])
    else: files.append(a)
low, high = span["--da"], span["--a"]
if not files: sys.exit(__doc__)
VERSION, GAME = re.compile(rb'"gameVersion"\s*:\s*"(\d+)\.(\d+)'), re.compile(rb'"matchId"\s*:\s*"([A-Z0-9]+_\d+)"')
seen, total, kept, count, out = set(), 0, 0, {}, sys.stdout.buffer
try:
    for name in files:
        with (gzip.open if name.endswith(".gz") else open)(name, "rb") as fh:
            for line in fh:
                total += 1; v, g = VERSION.search(line), GAME.search(line)
                if not v or not g: continue
                patch = (int(v[1]), int(v[2]))
                if not low <= patch <= high or g[1] in seen: continue
                seen.add(g[1]); kept += 1; count[patch] = count.get(patch, 0) + 1; out.write(line if line.endswith(b"\n") else line + b"\n")
except BrokenPipeError: sys.stderr.close(); sys.exit(0)   # chi legge ne voleva solo una parte
print("partite lette", total, "tenute", kept, {f"{a}.{b}": n for (a, b), n in sorted(count.items())}, file=sys.stderr)
