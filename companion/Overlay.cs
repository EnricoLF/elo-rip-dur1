/*
 * I riquadri sopra il gioco. Sono finestre normali, separate, sempre in primo
 * piano: non entrano nel processo del gioco, non ne leggono la memoria e non
 * premono niente. Si vedono solo con il gioco davanti, ognuna tenendo premuto Tab
 * oppure sempre, come ha scelto chi gioca; i clic le attraversano e non tolgono
 * mai il fuoco al gioco. Dei tasti si guarda solo Tab, Alt, quello del coach e
 * Ctrl+Maiusc+H, che serve a spostare i riquadri.
 *
 * Quello che mostrano arriva da companion/server.mjs, su questo PC, una cosa per
 * riga (vedi companion/overlay.mjs, che la scrive):
 *   testo normale  i blocchi, separati da 0x1E: "riquadro/tono", titolo e righe,
 *                  separati da 0x1F. Davanti a un testo possono esserci i numeri
 *                  delle sue icone, chiusi da 0x1D; una riga che comincia con 0x1C
 *                  e' un grafico. "tags" sono le etichette sul tabellone.
 *   0x02           una prova: si vede subito, senza Tab e senza gioco
 *   0x03           la minimappa: dov'e', chi segnalare, la mappa di calore, chi non
 *                  si vede piu' e da quanti secondi
 *   0x04           le scelte di chi gioca: tasto del coach e posto dei riquadri
 *   0x05           leggi un pezzo dello schermo del gioco: solo se chi gioca ha scelto
 *                  di guardare la minimappa cosi', e solo con il gioco davanti. E' una
 *                  normale copia di quello che si vede, e va solo al programma.
 * Se il programma si chiude, il collegamento cade e si chiudono anche i riquadri.
 *
 * Su stdout scrive com'e' andata quando si preme Tab: "!vista", "!schermo" (il
 * gioco e' a schermo intero e copre tutto), "!vuoto" (niente da mostrare), "!altro"
 * e il tipo di finestra che c'era al posto del gioco, "!tasto" (in partita Tab non
 * arriva mai). E poi quello che fa chi gioca: "!chiama", "!ascolta" e "!basta" per
 * il tasto del coach, "!posto" e "!modo" quando sposta o cambia un riquadro.
 *
 * Scritto in C# 5, quello che ogni Windows 10 e 11 sa gia' compilare.
 */
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

public class EloOverlay
{
    const string GAME = "League of Legends (TM) Client";
    const string KIND = "RiotWindowClass";
    const int VK_TAB = 0x09, VK_SHIFT = 0x10, VK_CTRL = 0x11, VK_ALT = 0x12, VK_H = 0x48;
    const int EVERY = 30;       // millisecondi tra due sguardi
    const int HOLD = 350;       // sotto e' un tocco, sopra si sta parlando
    const int LONG = 10000;     // non si ascolta piu' di cosi'
    const int GLOW = 1700;      // quanto dura il bordo rosso
    // Trasparente ai clic, mai attiva, fuori dalla barra delle applicazioni, sempre sopra.
    const int LAYERED = 0x00080000, THROUGH = 0x00000020, STYLE = LAYERED | THROUGH | 0x08000000 | 0x00000080 | 0x00000008;
    static readonly IntPtr TOPMOST = new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct PAIR { public int A, B; public PAIR(int a, int b) { A = a; B = b; } }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte Op, Flags, Alpha, Format; }
    [StructLayout(LayoutKind.Sequential)] struct HEADER { public int Size, Width, Height; public short Planes, Bits; public int Compression, Image, X, Y, Used, Important; }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr w, uint which);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr w, int what);
    [DllImport("user32.dll")] static extern int SetWindowLongW(IntPtr w, int what, int value);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr w);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr w, IntPtr dc);
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr w, IntPtr screen, ref PAIR at, ref PAIR size, IntPtr from, ref PAIR start, int key, ref BLEND blend, int flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int fx, int fy, uint how);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr thing);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr thing);
    [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref HEADER info, uint usage, out IntPtr bits, IntPtr section, uint offset);

    /* ---------- una finestra disegnata punto per punto ---------- */

    // Il foglio su cui si disegna: lo stesso pezzo di memoria per GDI+ e per Windows.
    class Canvas : IDisposable
    {
        public readonly int W, H;
        public readonly IntPtr Handle;
        public readonly Bitmap Pic;
        public readonly IntPtr Bits;
        public Canvas(int w, int h)
        {
            W = Math.Max(1, w);
            H = Math.Max(1, h);
            HEADER info = new HEADER();
            info.Size = 40;
            info.Width = W;
            info.Height = -H;
            info.Planes = 1;
            info.Bits = 32;
            IntPtr bits;
            Handle = CreateDIBSection(IntPtr.Zero, ref info, 0, out bits, IntPtr.Zero, 0);
            if (Handle == IntPtr.Zero) throw new InvalidOperationException("memoria del disegno non disponibile");
            Bits = bits;
            Pic = new Bitmap(W, H, W * 4, PixelFormat.Format32bppPArgb, bits);
        }
        public void Dispose() { Pic.Dispose(); DeleteObject(Handle); }
    }

    class Glass : Form
    {
        bool shown;
        public bool Up { get { return shown; } }
        public Glass()
        {
            Text = "Elo Rip Dur1";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get { CreateParams p = base.CreateParams; p.ExStyle |= STYLE; return p; }
        }
        // Nemmeno un clic, mentre si spostano i riquadri, deve togliere il fuoco al gioco.
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0021) { m.Result = new IntPtr(3); return; }
            base.WndProc(ref m);
        }
        // Si puo' prendere con il mouse solo mentre si spostano i riquadri.
        public void Solid(bool on)
        {
            int now = GetWindowLongW(Handle, -20);
            int next = on ? now & ~THROUGH : now | THROUGH;
            if (next != now) SetWindowLongW(Handle, -20, next);
        }
        public void Put(Canvas c, int x, int y, byte alpha)
        {
            IntPtr screen = GetDC(IntPtr.Zero), memory = CreateCompatibleDC(screen), old = SelectObject(memory, c.Handle);
            PAIR at = new PAIR(x, y), size = new PAIR(c.W, c.H), start = new PAIR(0, 0);
            BLEND blend = new BLEND();
            blend.Alpha = alpha;
            blend.Format = 1;
            UpdateLayeredWindow(Handle, screen, ref at, ref size, memory, ref start, 0, ref blend, 2);
            SelectObject(memory, old);
            DeleteDC(memory);
            ReleaseDC(IntPtr.Zero, screen);
            if (!shown) Lift();
            shown = true;
        }
        void Lift() { SetWindowPos(Handle, TOPMOST, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0040); }
        // Se quella finestra e' finita sopra questa, si torna sopra. Dice se e' servito.
        public bool Over(IntPtr other)
        {
            if (!shown) return false;
            IntPtr w = Handle;
            for (int i = 0; i < 200 && (w = GetWindow(w, 3)) != IntPtr.Zero; i++) if (w == other) { Lift(); return true; }
            return false;
        }
        public void Drop()
        {
            if (shown) ShowWindow(Handle, 0);
            shown = false;
        }
    }

    /* ---------- quello che si mostra ---------- */

    class Block { public string Pane = "", Tone = "", Title = ""; public string[] Lines = new string[0]; }
    // Un'etichetta sul tabellone: una faccia, se c'e', e un numero.
    class Mark { public RectangleF Box; public string Text; public int Face = -1; public Color Ink; public float Size; }
    class Pulse { public int Kind; public float X, Y; }
    // Chi non si vede piu': la faccia, l'ultimo posto, i secondi passati, se e' in base.
    class Trail { public int Face, Ago; public float X, Y; public bool Home; }

    // Un riquadro: il suo posto e' in punti di uno schermo alto 1080, con x contato
    // dal centro. Finche' nessuno lo sposta sta in fila con gli altri: a sinistra se
    // X vale 0, a destra se vale 1.
    class Pane
    {
        public string Id, Label;
        public int Mode = 1;                // 0 spento, 1 con Tab, 2 sempre
        public bool Moved;
        public int X, Y, W = 356;
        public List<Block> Blocks = new List<Block>();
        public Glass Window = new Glass();
        public Rectangle Now;
        public bool Stale = true;
        public string Look = "";            // com'era l'ultima volta che si e' disegnato
        public Canvas Art;
        public bool Fresh;                  // disegnato, ma non ancora sullo schermo
        public int Cut, High;               // righe tolte dal fondo per starci, e quanto e' alto

        // Quante righe si possono togliere: i titoli e la prima risposta restano.
        public int Spare
        {
            get { int n = 0; foreach (Block b in Blocks) n += b.Lines.Length; return n; }
        }
    }

    readonly Dictionary<string, Pane> panes = new Dictionary<string, Pane>();
    readonly List<Pane> order = new List<Pane>();
    readonly Glass board = new Glass(), map = new Glass(), edge = new Glass(), help = new Glass();
    readonly string[] sides = new string[2];    // com'erano le due file, per rifare i conti solo se cambiano
    string[] labels = new string[0];
    bool trial, editing, chord, boardStale, mapStale;
    Rectangle game;
    float unit = 1;
    // Per capire cosa non va: da quanto si tiene Tab, da quanto il gioco e' davanti,
    // e l'ultima cosa detta.
    int held, front;
    bool pressed;
    string said = "";
    // Il tasto del coach: quale, da quando e' giu', se si sta gia' ascoltando.
    int coach;
    int downAt;
    bool down, talking, spent;
    // La minimappa: dove, i segnali, quando e' cominciato l'ultimo pericolo, il calore.
    Rectangle mini;
    int[] seen;                             // x, y, lato nello schermo condiviso, e la sua misura
    List<Pulse> pulses = new List<Pulse>();
    List<Trail> trails = new List<Trail>();
    int port;
    bool frame;
    int alarm = -1, glowing, heatForce, wait, lifts;
    string heat = "";
    bool glow;
    Canvas red;

    // Fogli di icone del progetto, a 14 colonne. Se mancano si scrive solo il testo.
    const int COLS = 14;
    readonly Image items, faces;
    readonly Control desk = new Control();

    static Image Sheet(string folder, string name)
    {
        try { return Image.FromStream(new MemoryStream(File.ReadAllBytes(Path.Combine(folder, name)))); }
        catch (Exception) { return null; }
    }

    EloOverlay(string assets)
    {
        items = Sheet(assets, "items.jpg");
        faces = Sheet(assets, "faces.jpg");
        IntPtr made = desk.Handle;
        foreach (Glass g in new Glass[] { board, map, edge, help }) made = g.Handle;
        System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer();
        clock.Interval = EVERY;
        clock.Tick += delegate { Look(); };
        clock.Start();
    }

    Pane Get(string id)
    {
        Pane p;
        if (panes.TryGetValue(id, out p)) return p;
        p = new Pane();
        p.Id = id;
        p.Label = id;
        panes[id] = p;
        order.Add(p);
        IntPtr made = p.Window.Handle;
        ShowWindow(made, 0);
        Hands(p);
        return p;
    }

    static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }

    // Tab da solo, con il gioco in primo piano. Alt+Tab serve a uscire, non a guardare.
    void Look()
    {
        bool any = labels.Length > 0;
        foreach (Pane p in order) if (p.Blocks.Count > 0 && p.Mode > 0) any = true;
        bool tab = Down(VK_TAB) && !Down(VK_ALT);
        IntPtr top = GetForegroundWindow();
        bool playing = IsGame(top);
        if (!trial) Explain(any, tab, playing, top);
        Coach(playing);
        bool keys = Down(VK_CTRL) && Down(VK_SHIFT) && Down(VK_H);
        if (keys && !chord && (playing || editing)) Edit(!editing);
        chord = keys;
        if (!playing && editing) Edit(false);
        RECT r;
        bool on = (trial || playing) && GetWindowRect(trial ? GetDesktopWindow() : top, out r) && Fit(r);
        Panels(on, tab);
        if (on && !trial && tab && labels.Length > 0) { if (!board.Up || boardStale) Board(); } else board.Drop();
        Minimap(on && !trial);
        if (!editing) help.Drop();
        Stay(on && !trial ? top : IntPtr.Zero);
    }

    // A schermo intero anche il gioco sta sempre in primo piano, e quando ci torna
    // finisce sopra i riquadri. Con le ottimizzazioni di Windows per lo schermo intero
    // basta rimettersi davanti; senza, il gioco copre tutto comunque. Se insiste lui,
    // dopo un po' si smette: due finestre che si scavalcano di continuo sfarfallano.
    void Stay(IntPtr w)
    {
        if (w == IntPtr.Zero) { wait = lifts = 0; return; }
        if (++wait < 8 || lifts >= 20) return;
        wait = 0;
        bool under = false;
        foreach (Pane p in order) under |= p.Window.Over(w);
        foreach (Glass g in new Glass[] { edge, map, board, help }) under |= g.Over(w);
        lifts = under ? lifts + 1 : 0;
    }

    // Se il gioco ha cambiato posto o misura si ridisegna tutto.
    bool Fit(RECT r)
    {
        Rectangle now = new Rectangle(r.L, r.T, r.R - r.L, r.B - r.T);
        if (now.Width < 200 || now.Height < 200) return false;
        if (now == game) return true;
        game = now;
        unit = now.Height / 1080f;
        foreach (Pane p in order) p.Stale = true;
        boardStale = mapStale = true;
        if (red != null) { red.Dispose(); red = null; }
        return true;
    }

    static bool IsGame(IntPtr w)
    {
        StringBuilder name = new StringBuilder(128);
        GetWindowTextW(w, name, name.Capacity);
        if (name.ToString() == GAME) return true;
        return Kind(w) == KIND;
    }

    static string Kind(IntPtr w)
    {
        StringBuilder name = new StringBuilder(128);
        GetClassNameW(w, name, name.Capacity);
        return name.ToString();
    }

    void Explain(bool any, bool tab, bool playing, IntPtr top)
    {
        // Circa 33 giri al secondo: un tocco di Tab sotto i due decimi non conta.
        held = tab ? held + 1 : 0;
        // Conta solo in partita: un Tab premuto prima, sul desktop, non dice niente.
        if (tab && playing) pressed = true;
        if (playing) front++;
        if (held == 7 && playing) Say(!any ? "vuoto" : Covered() ? "schermo" : "vista");
        // Tab sul desktop o nel browser non conta: si dice solo a partita in corso, e
        // solo se la finestra del gioco non si e' mai riconosciuta.
        else if (held == 7 && any && front == 0) Say("altro " + Kind(top));
        else if (!pressed && front == 33 * 180) Say("tasto");
    }

    // Un gioco che ha preso tutto lo schermo per se' non lascia vedere altre finestre.
    static bool Covered()
    {
        int state;
        try { return SHQueryUserNotificationState(out state) == 0 && state == 3; }
        catch (EntryPointNotFoundException) { return false; }
    }

    void Say(string what)
    {
        if (what == said) return;
        said = what;
        Tell(what);
    }
    static void Tell(string what)
    {
        Console.Out.WriteLine("!" + what);
        Console.Out.Flush();
    }

    // Un tocco chiede la prossima mossa; tenendolo premuto si parla. Il tasto arriva
    // lo stesso anche al gioco: qui si guarda soltanto se e' giu'.
    void Coach(bool playing)
    {
        bool now = coach > 0 && Down(coach) && (playing || down);
        if (now && !down) { down = true; downAt = Environment.TickCount; spent = false; }
        else if (now && !spent)
        {
            int age = Environment.TickCount - downAt;
            if (!talking && age >= HOLD) { talking = true; Tell("ascolta"); }
            if (talking && age >= HOLD + LONG) { talking = false; spent = true; Tell("basta"); }
        }
        else if (!now && down)
        {
            down = false;
            if (talking) { talking = false; Tell("basta"); }
            else if (!spent) Tell("chiama");
        }
    }

    /* ---------- riquadri ---------- */

    void Panels(bool on, bool tab)
    {
        List<Pane>[] rows = new List<Pane>[] { new List<Pane>(), new List<Pane>() };
        // Prima quelli sempre accesi, cosi' premendo Tab non si spostano.
        for (int turn = 2; turn >= 0; turn--)
            foreach (Pane p in order)
            {
                if (p.Mode != turn) continue;
                bool full = p.Blocks.Count > 0;
                bool show = on && (trial ? full && p.Id == "prova" : editing ? p.Id != "prova" : full && (p.Mode == 2 || p.Mode == 1 && tab));
                if (!show) p.Window.Drop();
                else if (p.Moved) { if (p.Cut > 0) { p.Cut = 0; p.Stale = true; } Place(p, (int)(game.Width / 2f + p.X * unit), (int)(p.Y * unit)); }
                else rows[p.X == 1 ? 1 : 0].Add(p);
            }
        // A destra in basso c'e' la minimappa.
        Column(0, rows[0], (int)(game.Height * 0.86f), tab);
        Column(1, rows[1], (int)(game.Height * 0.74f), tab);
    }

    int Wide(Pane p) { return (int)Math.Min(p.W * unit, game.Width * 0.6f); }
    int Tall(Pane p)
    {
        using (Canvas probe = new Canvas(8, 8))
        using (Graphics g = Ready(probe)) return Draw(g, p, Wide(p), false);
    }

    // Una fila dall'alto in basso. Se non ci sta tutta si accorcia il riquadro piu'
    // alto, una riga alla volta dal fondo, invece di farne sparire uno.
    void Column(int side, List<Pane> row, int low, bool tab)
    {
        int top = (int)(game.Height * 0.14f), gap = (int)(8 * unit);
        string ids = tab + "," + editing + "," + low;
        bool fresh = false;
        foreach (Pane p in row) { ids += "," + p.Id + Wide(p); fresh |= p.Stale; }
        if (fresh || ids != sides[side])
        {
            sides[side] = ids;
            int sum = -gap;
            int[] was = new int[row.Count];
            for (int i = 0; i < row.Count; i++)
            {
                Pane p = row[i];
                was[i] = p.Cut;
                // Sempre in vista, senza Tab, i consigli stanno in breve.
                p.Cut = p.Id == "consigli" && p.Mode == 2 && !tab && !editing ? p.Spare : 0;
                p.High = Tall(p);
                sum += p.High + gap;
            }
            while (sum > low - top)
            {
                Pane big = null;
                foreach (Pane p in row) if (p.Cut < p.Spare && (big == null || p.High > big.High)) big = p;
                if (big == null) break;
                big.Cut++;
                sum -= big.High;
                big.High = Tall(big);
                sum += big.High;
            }
            for (int i = 0; i < row.Count; i++) if (was[i] != row[i].Cut) row[i].Stale = true;
        }
        foreach (Pane p in row)
        {
            if (top + p.High > low && !editing) { p.Window.Drop(); continue; }
            Place(p, side == 1 ? game.Width - Wide(p) - (int)(14 * unit) : (int)(14 * unit), top);
            top += p.Now.Height + gap;
        }
    }

    void Place(Pane p, int x, int top)
    {
        int w = Wide(p);
        string look = w + "," + editing + "," + p.Mode;
        if (p.Stale || !p.Window.Up || look != p.Look) Render(p, w, look);
        int h = p.Now.Height;
        // Sempre dentro la finestra del gioco, anche cambiando schermo.
        x = Math.Max(0, Math.Min(game.Width - w, x));
        top = Math.Max(0, Math.Min(game.Height - Math.Min(h, game.Height), top));
        Rectangle place = new Rectangle(game.X + x, game.Y + top, w, h);
        if (place.Location != p.Now.Location || p.Fresh || !p.Window.Up) p.Window.Put(p.Art, place.X, place.Y, 255);
        p.Now = place;
        p.Fresh = false;
    }

    // Il tasto Ctrl+Maiusc+H: i riquadri si prendono con il mouse, si allargano
    // dall'angolo, e il bottone in alto decide quando si vedono.
    void Edit(bool on)
    {
        editing = on;
        foreach (Pane p in order) { p.Window.Solid(on); p.Stale = true; }
        if (!on) { Tell("fatto"); return; }
        using (Canvas c = new Canvas((int)(620 * unit), (int)(44 * unit)))
        using (Graphics g = Ready(c))
        using (Font f = new Font("Segoe UI", 16 * unit, FontStyle.Bold, GraphicsUnit.Pixel))
        using (SolidBrush back = new SolidBrush(Color.FromArgb(240, 10, 20, 40)))
        using (SolidBrush ink = new SolidBrush(Color.FromArgb(205, 250, 250)))
        using (StringFormat line = Middle())
        {
            g.FillRectangle(back, 0, 0, c.W, c.H);
            g.DrawString("Trascina i riquadri. Ctrl+Maiusc+H per finire.", f, ink, new RectangleF(0, 0, c.W, c.H), line);
            help.Put(c, game.X + (game.Width - c.W) / 2, game.Y + (int)(60 * unit), 255);
        }
    }

    float Bar { get { return 30 * unit; } }
    static readonly string[] MODES = { "Spento", "Con Tab", "Sempre" };

    void Hands(Pane p)
    {
        int how = 0;                        // 1 si sposta, 2 si allarga
        Point from = Point.Empty;
        Rectangle was = Rectangle.Empty;
        p.Window.MouseDown += delegate(object o, MouseEventArgs e)
        {
            if (!editing || e.Button != MouseButtons.Left) return;
            if (e.Y < Bar && e.X > p.Now.Width - 96 * unit)
            {
                p.Mode = (p.Mode + 2) % 3;
                p.Stale = true;
                Tell("modo " + p.Id + " " + p.Mode);
                return;
            }
            how = e.X > p.Now.Width - 22 * unit && e.Y > p.Now.Height - 22 * unit ? 2 : 1;
            from = Cursor.Position;
            was = p.Now;
        };
        p.Window.MouseMove += delegate
        {
            if (how == 0) return;
            Point at = Cursor.Position;
            int dx = at.X - from.X, dy = at.Y - from.Y;
            if (how == 2) { p.W = Math.Max(200, Math.Min(800, (int)((was.Width + dx) / unit))); return; }
            p.Moved = true;
            p.X = (int)((was.X + dx - game.X - game.Width / 2f) / unit);
            p.Y = (int)((was.Y + dy - game.Y) / unit);
        };
        p.Window.MouseUp += delegate
        {
            if (how != 0) Tell(string.Format(CultureInfo.InvariantCulture, "posto {0} {1} {2} {3} {4}", p.Id, p.Moved ? 1 : 0, p.X, p.Y, p.W));
            how = 0;
        };
    }

    static Graphics Ready(Canvas c)
    {
        Graphics g = Graphics.FromImage(c.Pic);
        g.Clear(Color.Transparent);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        return g;
    }
    static StringFormat Middle()
    {
        StringFormat f = new StringFormat(StringFormatFlags.NoWrap);
        f.Alignment = StringAlignment.Center;
        f.LineAlignment = StringAlignment.Center;
        return f;
    }

    void Render(Pane p, int w, string look)
    {
        int h;
        using (Canvas probe = new Canvas(8, 8))
        using (Graphics g = Ready(probe)) h = Draw(g, p, w, false);
        h = Math.Min(h, (int)(game.Height * 0.8f));
        Canvas c = new Canvas(w, h);
        using (Graphics g = Ready(c))
        {
            using (SolidBrush back = new SolidBrush(Color.FromArgb(236, 10, 20, 40))) g.FillRectangle(back, 0, 0, w, h);
            Draw(g, p, w, true);
            g.SmoothingMode = SmoothingMode.None;
            using (Pen line = new Pen(editing ? Color.FromArgb(200, 170, 110) : Color.FromArgb(120, 90, 40), Math.Max(1, unit)))
                g.DrawRectangle(line, 0, 0, w - 1, h - 1);
        }
        if (p.Art != null) p.Art.Dispose();
        p.Art = c;
        p.Now = new Rectangle(p.Now.Location, new Size(w, h));
        p.Look = look;
        p.Stale = false;
        p.Fresh = true;
    }

    static Color Ink(string tone)
    {
        if (tone == "first") return Color.FromArgb(205, 250, 250);
        if (tone == "alert") return Color.FromArgb(255, 150, 140);
        return Color.FromArgb(200, 170, 110);
    }

    // Misura e disegno sono la stessa cosa, cosi' il riquadro e' alto quanto serve.
    int Draw(Graphics g, Pane p, int w, bool paint)
    {
        float pad = 14 * unit, y = pad, room = w - pad * 2;
        using (Font head = new Font("Segoe UI", 18 * unit, FontStyle.Bold, GraphicsUnit.Pixel))
        using (Font body = new Font("Segoe UI", 16 * unit, FontStyle.Regular, GraphicsUnit.Pixel))
        using (Font small = new Font("Segoe UI", 14 * unit, FontStyle.Bold, GraphicsUnit.Pixel))
        using (SolidBrush text = new SolidBrush(Color.FromArgb(240, 230, 210)))
        {
            if (editing)
            {
                if (paint) using (SolidBrush bar = new SolidBrush(Color.FromArgb(255, 70, 55, 20))) using (StringFormat line = Middle())
                {
                    g.FillRectangle(bar, 0, 0, w, Bar);
                    g.DrawString(MODES[p.Mode], small, text, new RectangleF(w - 96 * unit, 0, 96 * unit, Bar), line);
                    line.Alignment = StringAlignment.Near;
                    line.Trimming = StringTrimming.EllipsisCharacter;
                    g.DrawString(p.Label, small, text, new RectangleF(pad, 0, w - 96 * unit - pad, Bar), line);
                }
                y += Bar;
                if (p.Blocks.Count == 0) y += Write(g, "Qui, durante la partita.", body, text, pad, y, room, 26 * unit, paint);
            }
            int left = p.Spare - p.Cut;
            for (int i = 0; i < p.Blocks.Count; i++)
            {
                Block b = p.Blocks[i];
                if (i > 0) y += 11 * unit;
                using (SolidBrush ink = new SolidBrush(Ink(b.Tone))) y += Write(g, b.Title, head, ink, pad, y, room, 30 * unit, paint);
                foreach (string line in b.Lines)
                {
                    if (--left < 0) break;
                    if (line.StartsWith("\x1c", StringComparison.Ordinal)) { if (paint) Graph(g, line.Substring(1), pad, y + 6 * unit, room, 70 * unit); y += 80 * unit; }
                    else y += 3 * unit + Write(g, line, body, text, pad, y + 3 * unit, room, 26 * unit, paint);
                }
            }
            if (editing && paint) using (Pen grip = new Pen(Color.FromArgb(200, 170, 110), Math.Max(1, 2 * unit)))
            {
                float low = Math.Min(y + pad, game.Height * 0.8f);
                for (int i = 1; i <= 3; i++) g.DrawLine(grip, w - i * 5 * unit, low - 3 * unit, w - 3 * unit, low - i * 5 * unit);
            }
        }
        return (int)Math.Ceiling(y + pad);
    }

    float Write(Graphics g, string s, Font f, Brush b, float x, float y, float room, float icon, bool paint)
    {
        int cut = s.IndexOf('\x1d');
        float tall = 0;
        if (cut >= 0)
        {
            foreach (string n in s.Substring(0, cut).Split(','))
            {
                int i = Number(n);
                // Da mille in su sono le facce dei campioni.
                Image sheet = i >= 1000 ? faces : items;
                if (sheet == null || i < 0) continue;
                if (paint) Stamp(g, sheet, i % 1000, x, y, icon);
                tall = icon;
                x += icon + 5 * unit;
                room -= icon + 5 * unit;
            }
            s = s.Substring(cut + 1);
        }
        SizeF size = g.MeasureString(s, f, (int)Math.Max(1, room));
        float high = Math.Max(tall, size.Height);
        if (paint) g.DrawString(s, f, b, new RectangleF(x, y + (high - size.Height) / 2, room, size.Height + 2));
        return high;
    }

    // Una linea attorno allo zero: verde sopra, rossa sotto.
    void Graph(Graphics g, string text, float x, float y, float w, float h)
    {
        string[] f = text.Split(',');
        if (f.Length < 2) return;
        float[] v = new float[f.Length];
        float most = 1;
        for (int i = 0; i < v.Length; i++) { v[i] = Signed(f[i]); most = Math.Max(most, Math.Abs(v[i])); }
        float mid = y + h / 2;
        PointF[] line = new PointF[v.Length];
        for (int i = 0; i < v.Length; i++) line[i] = new PointF(x + w * i / (v.Length - 1), mid - v[i] / most * h / 2);
        for (int side = 0; side < 2; side++)
        {
            Color ink = side == 0 ? Color.FromArgb(130, 230, 170) : Color.FromArgb(255, 150, 140);
            GraphicsState before = g.Save();
            g.SetClip(new RectangleF(x - 2, side == 0 ? y - 2 : mid, w + 4, h / 2 + 2));
            using (GraphicsPath area = new GraphicsPath())
            using (SolidBrush fill = new SolidBrush(Color.FromArgb(60, ink)))
            using (Pen pen = new Pen(ink, 2 * unit))
            {
                area.AddLine(x, mid, line[0].X, line[0].Y);
                area.AddLines(line);
                area.AddLine(line[line.Length - 1].X, line[line.Length - 1].Y, x + w, mid);
                area.CloseFigure();
                g.FillPath(fill, area);
                g.DrawLines(pen, line);
            }
            g.Restore(before);
        }
        using (Pen zero = new Pen(Color.FromArgb(120, 190, 190, 180), Math.Max(1, unit))) g.DrawLine(zero, x, mid, x + w, mid);
    }

    /* ---------- etichette sul tabellone ---------- */

    // Oro, verde, rosso, grigio.
    static readonly Color[] INKS = { Color.FromArgb(240, 215, 140), Color.FromArgb(130, 230, 170), Color.FromArgb(255, 150, 140), Color.FromArgb(190, 190, 180) };

    // Dove vanno le etichette lo decide js/overlay.js, per uno schermo alto 1080 e con
    // x contato dal centro. Qui si portano solo alla grandezza vera.
    List<Mark> Tags(int wide)
    {
        List<Mark> all = new List<Mark>();
        foreach (string s in labels)
        {
            int cut = s.IndexOf('\x1d');
            int[] n = Numbers(cut < 0 ? "" : s.Substring(0, cut), 7);
            if (n == null) continue;
            Mark t = new Mark();
            t.Box = new RectangleF((int)(wide / 2f + n[0] * unit), (int)(n[1] * unit), (int)(n[2] * unit), (int)(n[3] * unit));
            if (t.Box.Width < 1 || t.Box.Height < 1 || n[4] < 1) continue;
            t.Size = n[4];
            t.Ink = INKS[n[5] >= 0 && n[5] < INKS.Length ? n[5] : 0];
            t.Face = n[6];
            t.Text = s.Substring(cut + 1);
            all.Add(t);
        }
        return all;
    }

    void Board()
    {
        List<Mark> tags = Tags(game.Width);
        if (tags.Count == 0) { board.Drop(); return; }
        RectangleF all = tags[0].Box;
        foreach (Mark t in tags) all = RectangleF.Union(all, t.Box);
        all.Intersect(new RectangleF(0, 0, game.Width, game.Height));
        if (all.Width < 1 || all.Height < 1) { board.Drop(); return; }
        using (Canvas c = new Canvas((int)Math.Ceiling(all.Width), (int)Math.Ceiling(all.Height)))
        using (Graphics g = Ready(c))
        using (StringFormat line = Middle())
        using (SolidBrush back = new SolidBrush(Color.FromArgb(236, 6, 20, 28)))
        {
            g.SmoothingMode = SmoothingMode.None;
            foreach (Mark t in tags)
            {
                RectangleF room = t.Box;
                room.Offset(-all.X, -all.Y);
                g.FillRectangle(back, room);
                if (Stamp(g, faces, t.Face, room.X + unit, room.Y + unit, room.Height - 2 * unit)) { room.X += room.Height; room.Width -= room.Height; }
                using (Font f = new Font("Segoe UI", t.Size * unit, FontStyle.Bold, GraphicsUnit.Pixel))
                using (SolidBrush ink = new SolidBrush(t.Ink)) g.DrawString(t.Text, f, ink, room, line);
            }
            board.Put(c, game.X + (int)all.X, game.Y + (int)all.Y, 255);
        }
        boardStale = false;
    }

    static int Number(string s) { int n; return int.TryParse(s, out n) ? n : -1; }
    static int Signed(string s) { int n; return int.TryParse(s, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n) ? n : 0; }
    // Una lista di numeri con la virgola, oppure null se ne manca qualcuno.
    static int[] Numbers(string s, int least)
    {
        string[] f = s.Split(',');
        if (f.Length < least) return null;
        int[] n = new int[f.Length];
        for (int i = 0; i < n.Length; i++) if (!int.TryParse(f[i], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n[i])) return null;
        return n;
    }

    static bool Stamp(Graphics g, Image sheet, int i, float x, float y, float size)
    {
        if (sheet == null || i < 0) return false;
        int tile = sheet.Width / COLS;
        Rectangle from = new Rectangle(i % COLS * tile, i / COLS * tile, tile, tile);
        if (from.Bottom > sheet.Height) return false;
        g.DrawImage(sheet, new RectangleF(x, y, size, size), from, GraphicsUnit.Pixel);
        return true;
    }

    /* ---------- minimappa ---------- */

    // Pericolo, roaming, jungler.
    static readonly Color[] PULSE = { Color.FromArgb(255, 70, 60), Color.FromArgb(255, 170, 60), Color.FromArgb(200, 120, 255) };

    /*
     * Gli anelli stanno fuori dalle icone, e il calore e' sfumato e mai rosso: quello
     * che si disegna qui finisce anche nello schermo condiviso, e js/eye.js deve
     * continuare a riconoscere le facce che ci sono sotto. Per lo stesso motivo chi non
     * si vede piu' e' in grigio, piu' piccolo e senza rosso: non deve sembrare vero.
     */
    void Minimap(bool on)
    {
        if (on && glow && red == null) red = Border(game.Width, game.Height);
        int age = Environment.TickCount - glowing;
        bool lit = on && glow && alarm > 0 && age >= 0 && age < GLOW;
        if (lit) Edges(age); else edge.Drop();
        if (!on || seen == null || pulses.Count == 0 && trails.Count == 0 && heat.Length == 0 && !frame && !editing) { map.Drop(); return; }
        // Il calore sta fermo: si ridisegna di continuo solo se c'e' qualcosa che pulsa.
        if (map.Up && !mapStale && pulses.Count == 0 && !frame) return;
        if (seen[3] <= 0 || seen[4] <= 0 || seen[2] < 20) return;
        float kx = (float)game.Width / seen[3], ky = (float)game.Height / seen[4];
        mini = new Rectangle((int)(seen[0] * kx), (int)(seen[1] * ky), (int)(seen[2] * kx), (int)(seen[2] * ky));
        if (mini.Width > game.Height * 0.7f) return;
        int pad = (int)(14 * unit);
        using (Canvas c = new Canvas(mini.Width + pad * 2, mini.Height + pad * 2))
        using (Graphics g = Ready(c))
        {
            RectangleF area = new RectangleF(pad, pad, mini.Width, mini.Height);
            if (heat.Length > 0) Heat(g, area);
            for (int i = trails.Count - 1; i >= 0; i--) Ghost(g, trails[i], area);
            double beat = Math.Sin(Environment.TickCount % 900 / 900.0 * 2 * Math.PI) / 2 + 0.5;
            foreach (Pulse p in pulses)
            {
                Color ink = PULSE[p.Kind];
                float x = area.X + p.X * area.Width, y = area.Y + p.Y * area.Height;
                for (int i = 0; i < 2; i++)
                {
                    float r = area.Width * (0.078f + 0.022f * i + 0.018f * (float)beat);
                    using (Pen ring = new Pen(Color.FromArgb((int)((i == 0 ? 235 : 110) * (0.55 + 0.45 * beat)), ink), (i == 0 ? 2.5f : 2f) * unit))
                        g.DrawEllipse(ring, x - r, y - r, r * 2, r * 2);
                }
            }
            if (frame || editing) using (Pen line = new Pen(Color.FromArgb(frame ? (int)(90 + 165 * beat) : 200, frame ? PULSE[0] : Color.FromArgb(200, 170, 110)), 5 * unit))
                g.DrawRectangle(line, pad - 4 * unit, pad - 4 * unit, mini.Width + 8 * unit, mini.Height + 8 * unit);
            map.Put(c, game.X + mini.X - pad, game.Y + mini.Y - pad, 255);
        }
        mapStale = false;
    }

    void Ghost(Graphics g, Trail t, RectangleF area)
    {
        float d = area.Width * 0.07f, x = area.X + t.X * area.Width, y = area.Y + t.Y * area.Height;
        // Piu' passa il tempo, meno conta: sbiadisce fino a un certo punto.
        float force = Math.Max(0.45f, 0.95f - t.Ago / 240f);
        RectangleF room = new RectangleF(x - d / 2, y - d / 2, d, d);
        int side = faces == null ? 0 : faces.Width / COLS;
        if (side > 0 && t.Face >= 0 && (t.Face / COLS + 1) * side <= faces.Height)
        {
            GraphicsState old = g.Save();
            using (GraphicsPath round = new GraphicsPath())
            using (ImageAttributes gray = new ImageAttributes())
            {
                round.AddEllipse(room);
                g.SetClip(round);
                gray.SetColorMatrix(new ColorMatrix(new float[][] {
                    new float[] { 0.3f, 0.3f, 0.3f, 0, 0 }, new float[] { 0.55f, 0.55f, 0.55f, 0, 0 }, new float[] { 0.15f, 0.15f, 0.15f, 0, 0 },
                    new float[] { 0, 0, 0, force, 0 }, new float[] { 0.05f, 0.05f, 0.05f, 0, 1 } }));
                g.DrawImage(faces, Rectangle.Round(room), t.Face % COLS * side, t.Face / COLS * side, side, side, GraphicsUnit.Pixel, gray);
            }
            g.Restore(old);
        }
        using (Pen ring = new Pen(Color.FromArgb((int)(255 * force), t.Home ? Color.FromArgb(90, 200, 255) : Color.FromArgb(205, 205, 205)), Math.Max(1, (t.Home ? 2.2f : 1.4f) * unit)))
            g.DrawEllipse(ring, room);
        // I secondi sotto l'icona, con il bordo scuro: si leggono su qualunque terreno.
        string text = t.Ago < 60 ? t.Ago.ToString(CultureInfo.InvariantCulture) : t.Ago / 60 + ":" + (t.Ago % 60).ToString("00", CultureInfo.InvariantCulture);
        float tall = Math.Max(11, 13.5f * unit);
        using (GraphicsPath word = new GraphicsPath())
        using (Font kind = new Font("Segoe UI", tall, FontStyle.Bold, GraphicsUnit.Pixel))
        using (StringFormat line = Middle())
        using (Pen dark = new Pen(Color.FromArgb(230, 0, 0, 0), Math.Max(2, 3 * unit)))
        using (SolidBrush ink = new SolidBrush(t.Home ? Color.FromArgb(150, 220, 255) : Color.White))
        {
            word.AddString(text, kind.FontFamily, (int)FontStyle.Bold, tall, new RectangleF(x - d * 1.5f, y + d * 0.42f, d * 3, tall * 1.4f), line);
            dark.LineJoin = LineJoin.Round;
            g.DrawPath(dark, word);
            g.FillPath(ink, word);
        }
    }

    const string STEPS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
    void Heat(Graphics g, RectangleF area)
    {
        int n = (int)Math.Round(Math.Sqrt(heat.Length));
        if (n * n != heat.Length) return;
        using (Bitmap small = new Bitmap(n, n, PixelFormat.Format32bppArgb))
        {
            for (int i = 0; i < heat.Length; i++)
            {
                int v = Math.Max(0, STEPS.IndexOf(heat[i]));
                small.SetPixel(i % n, i / n, Color.FromArgb(Math.Min(200, v * heatForce / 40), 150, 90, 255));
            }
            using (ImageAttributes edges = new ImageAttributes())
            {
                edges.SetWrapMode(WrapMode.TileFlipXY);
                g.DrawImage(small, Rectangle.Round(area), 0, 0, n, n, GraphicsUnit.Pixel, edges);
            }
        }
    }

    // Il bordo si prepara prima che serva, un punto alla volta: farlo quando arriva
    // il pericolo fermerebbe tutto il resto proprio allora.
    static Canvas Border(int w, int h)
    {
        Canvas c = new Canvas(w, h);
        int thick = (int)(h * 0.11f);
        int[] tone = new int[thick + 1], row = new int[c.W];
        for (int i = 0; i < thick; i++)
        {
            float k = 1 - (float)i / thick;
            int a = (int)(190 * k * k);
            tone[i] = a << 24 | 230 * a / 255 << 16 | 20 * a / 255 << 8 | 20 * a / 255;
        }
        for (int y = 0; y < c.H; y++)
        {
            int far = Math.Min(thick, Math.Min(y, c.H - 1 - y));
            for (int x = 0; x < c.W; x++) row[x] = tone[Math.Min(far, Math.Min(x, c.W - 1 - x))];
            Marshal.Copy(row, 0, new IntPtr(c.Bits.ToInt64() + (long)y * c.W * 4), c.W);
        }
        return c;
    }

    // Due lampi rossi ai lati dello schermo, che non coprono il centro.
    void Edges(int age)
    {
        double wave = Math.Sin(Math.PI * 2 * age / GLOW);
        edge.Put(red, game.X, game.Y, (byte)(255 * Math.Abs(wave)));
    }

    /* ---------- quello che arriva dal programma ---------- */

    void Take(string line)
    {
        char first = line.Length > 0 ? line[0] : ' ';
        if (first == '\x03') { TakeMap(line.Substring(1)); return; }
        if (first == '\x04') { TakeSetup(line.Substring(1)); return; }
        if (first == '\x05') { Glance(Numbers(line.Substring(1), 5)); return; }
        trial = first == '\x02';
        if (trial) line = line.Substring(1);
        Dictionary<string, List<Block>> next = new Dictionary<string, List<Block>>();
        labels = new string[0];
        foreach (string part in line.Split('\x1e'))
        {
            string[] f = part.Split('\x1f');
            if (f.Length < 2) continue;
            if (f[0] == "tags")
            {
                labels = new string[f.Length - 1];
                Array.Copy(f, 1, labels, 0, labels.Length);
                continue;
            }
            Block b = new Block();
            int cut = f[0].IndexOf('/');
            b.Pane = trial ? "prova" : cut > 0 ? f[0].Substring(0, cut) : "consigli";
            b.Tone = f[0].Substring(cut + 1);
            b.Title = f[1];
            b.Lines = new string[f.Length - 2];
            Array.Copy(f, 2, b.Lines, 0, b.Lines.Length);
            if (!next.ContainsKey(b.Pane)) next[b.Pane] = new List<Block>();
            next[b.Pane].Add(b);
        }
        foreach (string id in next.Keys) Get(id);
        // Se e' gia' aperto si rifa' al prossimo giro, anche nell'altezza.
        foreach (Pane p in order)
        {
            List<Block> now = next.ContainsKey(p.Id) ? next[p.Id] : new List<Block>();
            if (Same(now, p.Blocks)) continue;
            p.Blocks = now;
            p.Stale = true;
        }
        boardStale = true;
    }
    static bool Same(List<Block> a, List<Block> b)
    {
        if (a.Count != b.Count) return false;
        for (int i = 0; i < a.Count; i++) if (a[i].Tone != b[i].Tone || a[i].Title != b[i].Title || string.Join("\n", a[i].Lines) != string.Join("\n", b[i].Lines)) return false;
        return true;
    }

    void TakeMap(string line)
    {
        string[] f = line.Split('\x1e');
        seen = f.Length >= 5 ? Numbers(f[0], 5) : null;
        pulses = new List<Pulse>();
        trails = new List<Trail>();
        frame = false;
        heat = "";
        mapStale = true;
        if (seen == null) return;
        foreach (string s in f[1].Split(';'))
        {
            int[] n = Numbers(s, 3);
            if (n == null || n[0] < 0 || n[0] >= PULSE.Length) continue;
            Pulse p = new Pulse();
            p.Kind = n[0];
            p.X = n[1] / 1000f;
            p.Y = n[2] / 1000f;
            pulses.Add(p);
        }
        frame = f[2] == "1";
        // Ogni pericolo nuovo ha un numero nuovo: il bordo lampeggia una volta sola.
        int count = Number(f[3]);
        if (count > 0 && count != alarm) glowing = Environment.TickCount;
        alarm = count;
        int cut = f[4].IndexOf(',');
        if (cut > 0) { heatForce = Math.Max(0, Math.Min(400, Number(f[4].Substring(0, cut)))); heat = f[4].Substring(cut + 1); }
        if (f.Length > 5) foreach (string s in f[5].Split(';'))
        {
            int[] n = Numbers(s, 5);
            if (n == null) continue;
            Trail t = new Trail();
            t.Face = n[0];
            t.X = n[1] / 1000f;
            t.Y = n[2] / 1000f;
            t.Ago = Math.Max(0, n[3]);
            t.Home = n[4] == 1;
            trails.Add(t);
        }
    }

    /*
     * Una copia di un pezzo della finestra del gioco, per leggerci la minimappa senza
     * condividere lo schermo. ask: il numero della richiesta, poi x, y, larghezza e
     * altezza in decimillesimi della finestra. Se il gioco non e' davanti non si copia
     * niente, e lo si dice con una risposta vuota.
     */
    void Glance(int[] ask)
    {
        if (ask == null) return;
        IntPtr top = GetForegroundWindow();
        RECT r;
        byte[] body = new byte[0];
        string at = "0,0,0,0,0,0";
        if (IsGame(top) && GetWindowRect(top, out r) && r.R - r.L >= 200 && r.B - r.T >= 200)
        {
            int W = r.R - r.L, H = r.B - r.T;
            Rectangle room = Rectangle.Intersect(new Rectangle(0, 0, W, H), new Rectangle((int)((long)W * ask[1] / 10000), (int)((long)H * ask[2] / 10000), (int)((long)W * ask[3] / 10000), (int)((long)H * ask[4] / 10000)));
            if (room.Width >= 20 && room.Height >= 20)
            {
                using (Canvas c = new Canvas(room.Width, room.Height))
                {
                    IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), old = SelectObject(dc, c.Handle);
                    bool ok = BitBlt(dc, 0, 0, c.W, c.H, screen, r.L + room.X, r.T + room.Y, 0x00CC0020);
                    SelectObject(dc, old);
                    DeleteDC(dc);
                    ReleaseDC(IntPtr.Zero, screen);
                    if (ok)
                    {
                        body = new byte[c.W * c.H * 4];
                        Marshal.Copy(c.Bits, body, 0, body.Length);
                        at = string.Join(",", new string[] { "" + W, "" + H, "" + room.X, "" + room.Y, "" + c.W, "" + c.H });
                    }
                }
            }
        }
        string head = "POST /overlay/picture?" + ask[0] + "," + at + " HTTP/1.0\r\nHost: 127.0.0.1:" + port + "\r\nContent-Length: " + body.Length + "\r\n\r\n";
        ThreadPool.QueueUserWorkItem(delegate { Post(head, body); });
    }
    void Post(string head, byte[] body)
    {
        try
        {
            using (Socket line = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp))
            {
                line.SendTimeout = line.ReceiveTimeout = 2000;
                line.Connect(new IPEndPoint(IPAddress.Loopback, port));
                using (NetworkStream net = new NetworkStream(line))
                {
                    byte[] first = Encoding.ASCII.GetBytes(head);
                    net.Write(first, 0, first.Length);
                    net.Write(body, 0, body.Length);
                    // La risposta non serve, ma chiudere prima taglierebbe l'invio.
                    net.Read(new byte[256], 0, 256);
                }
            }
        }
        catch (IOException) { }
        catch (SocketException) { }
    }

    void TakeSetup(string line)
    {
        string[] f = line.Split('\x1e');
        int[] n = Numbers(f[0], 2);
        if (n != null) { coach = n[0] > 0 && n[0] < 256 ? n[0] : 0; glow = n[1] == 1; }
        for (int i = 1; i < f.Length; i++)
        {
            string[] s = f[i].Split('\x1f');
            int[] v = s.Length < 3 ? null : Numbers(s[2], 5);
            if (v == null) continue;
            Pane p = Get(s[0]);
            p.Label = s[1];
            // Mentre si trascinano comanda la mano.
            if (!editing) { p.Mode = Math.Max(0, Math.Min(2, v[0])); p.Moved = v[1] == 1; p.X = v[2]; p.Y = v[3]; p.W = Math.Max(200, Math.Min(800, v[4])); }
            p.Stale = true;
        }
    }

    void Listen(int port)
    {
        try
        {
            using (Socket line = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp))
            {
                line.Connect(new IPEndPoint(IPAddress.Loopback, port));
                NetworkStream net = new NetworkStream(line);
                byte[] ask = Encoding.ASCII.GetBytes("GET /overlay/feed HTTP/1.0\r\nHost: 127.0.0.1:" + port + "\r\n\r\n");
                net.Write(ask, 0, ask.Length);
                using (StreamReader input = new StreamReader(net, new UTF8Encoding(false)))
                {
                    string text = input.ReadLine();
                    if (text != null && text.Contains(" 200 "))
                    {
                        while (!string.IsNullOrEmpty(text)) text = input.ReadLine();
                        while ((text = input.ReadLine()) != null)
                        {
                            string now = text;
                            desk.BeginInvoke((MethodInvoker)delegate { Take(now); });
                        }
                    }
                }
            }
        }
        catch (IOException) { }
        catch (SocketException) { }
        desk.BeginInvoke((MethodInvoker)delegate { Application.Exit(); });
    }

    public static void Run(int port, string assets)
    {
        // Senza questo, con lo zoom di Windows al 125% i riquadri finirebbero fuori posto.
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        // Un errore qui aprirebbe una finestra di Windows sopra la partita: meglio
        // scriverlo e chiudersi, cosi' lo dice la pagina.
        Application.ThreadException += delegate(object from, ThreadExceptionEventArgs e)
        {
            Console.Out.WriteLine((e.Exception.GetType().Name + ": " + e.Exception.Message).Replace("\r", " ").Replace("\n", " "));
            Application.Exit();
        };
        EloOverlay all = new EloOverlay(assets);
        all.port = port;
        // Il programma parte nascosto, e Windows applica "nascosto" alla prima
        // richiesta di mostrare una finestra: meglio che sia questa.
        ShowWindow(all.board.Handle, 0);
        Thread reader = new Thread(delegate() { all.Listen(port); });
        reader.IsBackground = true;
        reader.Start();
        Application.Run();
        GC.KeepAlive(all);
    }
}
