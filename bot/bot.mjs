/*
 * Il bot Discord: entra nel canale vocale della squadra e legge i consigli della
 * partita. Gira sul PC di chi ha aperto Avvia.bat: le frasi arrivano da li', dalla
 * pagina aperta nel browser. Non ascolta nessuno e non legge i messaggi.
 */
import { chmod, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { Readable, Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, NoSubscriberBehavior, StreamType, VoiceConnectionStatus } from "@discordjs/voice";
import { say } from "./audio.mjs";

const KEY = fileURLToPath(new URL("token.txt", import.meta.url));
const COMMANDS = [
  { name: "entra", description: "Il bot entra nel tuo canale vocale e legge i consigli della partita" },
  { name: "esci", description: "Il bot esce dal canale vocale" },
  { name: "prova", description: "Il bot dice una frase di prova" },
];
// Connettersi e parlare: non serve altro.
const INVITE = (id) => `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=${(1 << 20) | (1 << 21)}`;

/*
 * Le frasi, una alla volta. Se ne arriva un'altra mentre parla, aspetta solo la piu'
 * recente: un consiglio vecchio non serve. Quelle urgenti interrompono.
 */
export function speaker({ voice = say, log = console.log } = {}) {
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop } });
  let next = null;
  let busy = false;
  player.on("error", (e) => log("  Audio non riuscito: " + e.message));
  async function run() {
    if (busy) return;
    busy = true;
    while (next) {
      const { text, at } = next;
      next = null;
      if (Date.now() - at > 12000) continue;
      try {
        const sound = await voice(text);
        // Mentre la voce si preparava e' arrivato qualcosa di urgente.
        if (next?.urgent || !sound.length) continue;
        player.play(createAudioResource(Readable.from([sound]), { inputType: StreamType.Raw }));
        await entersState(player, AudioPlayerStatus.Idle, 40000);
      } catch (e) { player.stop(true); if (e.name !== "AbortError") log("  Voce non riuscita: " + e.message); }
    }
    busy = false;
  }
  return {
    player,
    speak(text, urgent = false) {
      if (next?.urgent && !urgent) return;
      next = { text, urgent, at: Date.now() };
      if (urgent) player.stop(true);
      run();
    },
    quiet() { next = null; player.stop(true); },
  };
}

// Le frasi dal programma aperto con Avvia.bat, su questo PC. Se si chiude, riprova.
export function listen(onPhrase, { ports = Array.from({ length: 11 }, (_, i) => 4321 + i), wait = 3000, onState = () => {} } = {}) {
  let stopped = false;
  const stop = new AbortController();
  (async () => {
    while (!stopped) {
      for (const port of ports) {
        const base = `http://127.0.0.1:${port}`;
        try {
          const hi = await fetch(`${base}/live/hello`, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(1500)]) });
          if (!hi.ok || (await hi.json()).app !== "elo-rip-dur1") continue;
          const res = await fetch(`${base}/say/feed`, { signal: stop.signal });
          if (!res.ok) continue;
          onState(true);
          let text = "";
          for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
            text += part;
            for (let end; (end = text.indexOf("\n\n")) >= 0; text = text.slice(end + 2)) {
              const line = text.slice(0, end);
              if (line.startsWith("data: ")) { const p = JSON.parse(line.slice(6)); onPhrase(p.text, p.urgent); }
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

export async function start({ token, rest = {}, voice = say, log = console.log, ports, wait }) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates], rest });
  const mouth = speaker({ voice, log });
  let line = null;      // il collegamento al canale vocale
  let app = false;      // Avvia.bat e' aperto

  function leave() {
    mouth.quiet();
    const old = line;
    line = null;
    if (old && old.state.status !== VoiceConnectionStatus.Destroyed) old.destroy();
  }
  async function enter(channel) {
    leave();
    const mine = joinVoiceChannel({ channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator, selfDeaf: true });
    line = mine;
    mine.on("error", (e) => log("  Collegamento vocale: " + e.message));
    mine.on(VoiceConnectionStatus.Disconnected, async () => {
      // Spostato di canale o rete caduta un attimo: si ricollega. Cacciato: esce.
      try {
        await Promise.race([entersState(mine, VoiceConnectionStatus.Signalling, 5000), entersState(mine, VoiceConnectionStatus.Connecting, 5000)]);
      } catch { if (line === mine) leave(); }
    });
    mine.subscribe(mouth.player);
    await entersState(mine, VoiceConnectionStatus.Ready, 20000);
  }

  client.on(Events.InteractionCreate, async (ask) => {
    if (!ask.isChatInputCommand() || !ask.inCachedGuild()) return;
    try {
      const answer = (content) => ask.editReply({ content });
      // Risponde solo a chi ha scritto il comando.
      await ask.deferReply({ flags: MessageFlags.Ephemeral });
      const channel = ask.member.voice.channel;
      if (ask.commandName === "esci") { leave(); await answer("Esco. Per richiamarmi: /entra."); return; }
      if (!channel) { await answer("Entra prima in un canale vocale, poi riscrivi il comando."); return; }
      if (ask.commandName === "entra" || !line) {
        if (!channel.joinable || channel.speakable === false) { await answer(`Non ho il permesso di entrare o di parlare in ${channel.name}.`); return; }
        await enter(channel);
      }
      mouth.speak(ask.commandName === "prova" ? "Prova: mi sentite?" : "Ci sono. Vi leggo i consigli della partita.");
      await answer(app ? "Fatto. Parlo quando c'è qualcosa che riguarda tutti." : "Fatto, ma non trovo Elo Rip Dur1: apri Avvia.bat su questo stesso PC e lascia aperta la pagina.");
    } catch (e) {
      log("  Comando non riuscito: " + e.message);
      if (ask.commandName !== "esci" && line?.state.status !== VoiceConnectionStatus.Ready) leave();
      await ask.editReply({ content: "Non ci sono riuscito: il motivo è nella finestra nera del bot." }).catch(() => {});
    }
  });
  // Rimasto solo nel canale: esce anche lui.
  client.on(Events.VoiceStateUpdate, (old) => {
    if (!line || old.channelId !== line.joinConfig.channelId || old.guild.id !== line.joinConfig.guildId) return;
    if (!old.channel?.members.some((m) => !m.user.bot)) leave();
  });
  const teach = (guild) => guild.commands.set(COMMANDS).catch((e) => log(`  Comandi non aggiunti in ${guild.name}: ${e.message}`));
  client.on(Events.GuildCreate, teach);
  client.on(Events.Error, (e) => log("  Discord: " + e.message));

  const ready = new Promise((resolve) => client.once(Events.ClientReady, resolve));
  try { await client.login(token); } catch (e) { await client.destroy(); throw e; }
  await ready;
  await Promise.all(client.guilds.cache.map(teach));
  const deaf = listen((text, urgent) => { if (line) mouth.speak(text, urgent); }, { ports, wait, onState: (on) => { if (on !== app) log(on ? "  Collegato a Elo Rip Dur1." : "  Elo Rip Dur1 è chiuso: apri Avvia.bat."); app = on; } });
  return {
    name: client.user.username, invite: INVITE(client.application.id), guilds: client.guilds.cache.size,
    async close() { deaf(); leave(); await client.destroy(); },
  };
}

/* ---------- avvio ---------- */

// Il token non si vede mentre lo si incolla, e resta in un file su questo PC.
async function askToken() {
  const hush = new Writable({ write(_, __, done) { done(); } });
  process.stdout.write("\n  Incolla qui il token del bot e premi Invio (non si vede mentre lo incolli): ");
  const rl = createInterface({ input: process.stdin, output: hush, terminal: true });
  const token = (await rl.question("")).trim();
  rl.close();
  console.log("");
  return token;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let token = (await readFile(KEY, "utf8").catch(() => "")).trim();
  for (;;) {
    const fresh = !token;
    if (fresh) token = await askToken();
    if (!token) continue;
    try {
      const bot = await start({ token });
      if (fresh) { await writeFile(KEY, token, { mode: 0o600 }); await chmod(KEY, 0o600).catch(() => {}); }
      console.log(`\n  ${bot.name} è acceso in ${bot.guilds} server.\n  Per invitarlo nel tuo: ${bot.invite}\n\n  Nel server scrivi /entra mentre sei in un canale vocale. Per chiudere: Ctrl+C.\n`);
      process.on("SIGINT", () => bot.close().finally(() => process.exit(0)));
      break;
    } catch (e) {
      if (e.code !== "TokenInvalid" && e.status !== 401) { console.log("\n  Discord non risponde: " + e.message); process.exitCode = 1; break; }
      console.log("\n  Discord non riconosce questo token. Copialo di nuovo dal portale (Bot, Reset Token).");
      token = "";
    }
  }
}
