/*
 * Per i programmi a parte (il bot Discord, il coach con Claude): trovano da soli
 * Elo Rip Dur1 aperto con Avvia.bat su questo PC e ne ascoltano una linea. Se si
 * chiude, riprovano.
 */
import { setTimeout as sleep } from "node:timers/promises";

const PORTS = Array.from({ length: 11 }, (_, i) => 4321 + i);

export function listen(path, onData, { ports = PORTS, wait = 3000, onState = () => {} } = {}) {
  let stopped = false;
  const stop = new AbortController();
  (async () => {
    while (!stopped) {
      for (const port of ports) {
        const base = `http://127.0.0.1:${port}`;
        try {
          const hi = await fetch(`${base}/live/hello`, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(1500)]) });
          if (!hi.ok || (await hi.json()).app !== "elo-rip-dur1") continue;
          const res = await fetch(base + path, { signal: stop.signal });
          if (!res.ok) continue;
          onState(true);
          let text = "";
          for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
            text += part;
            for (let end; (end = text.indexOf("\n\n")) >= 0; text = text.slice(end + 2)) {
              const line = text.slice(0, end);
              if (line.startsWith("data: ")) onData(JSON.parse(line.slice(6)), base);
            }
          }
        } catch { /* chiuso, oppure un altro programma su quella porta */ }
        if (stopped) return;
        onState(false);
      }
      await sleep(wait, null, { signal: stop.signal }).catch(() => {});
    }
  })();
  return () => { stopped = true; stop.abort(); };
}
