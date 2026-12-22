/*
 * Il riquadro sopra il gioco. E' una finestra normale, separata, sempre in primo
 * piano: non entra nel processo del gioco, non ne legge la memoria e non preme
 * niente. Si vede solo mentre si tiene premuto Tab con il gioco davanti; i clic
 * le passano attraverso e non toglie mai il fuoco al gioco.
 *
 * Quello che mostra arriva da companion/server.mjs, su questo PC: una situazione
 * per riga, con i blocchi separati da 0x1E e, in ogni blocco, tono, titolo e
 * righe separati da 0x1F. Davanti a un testo possono esserci i numeri delle sue
 * icone, chiusi da 0x1D. Il blocco "tags" sono le etichette sul tabellone. Riga
 * vuota: niente da mostrare. Una riga che comincia con 0x02 e' una prova: si vede
 * subito sullo schermo, senza Tab e senza gioco. Se il programma si chiude, il collegamento cade e si
 * chiude anche il riquadro.
 *
 * Su stdout scrive, una volta per volta, com'e' andata quando si preme Tab: "!vista",
 * "!schermo" (il gioco e' a schermo intero e copre tutto), "!vuoto" (niente da
 * mostrare), "!altro" e il tipo di finestra che c'era davanti al posto del gioco,
 * "!tasto" (in partita Tab non arriva mai).
 *
 * Scritto in C# 5, quello che ogni Windows 10 e 11 sa gia' compilare.
 */
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

public class EloOverlay : Form
{
    const string GAME = "League of Legends (TM) Client";
    const string KIND = "RiotWindowClass";
    const int VK_TAB = 0x09, VK_ALT = 0x12;
    // Trasparente ai clic, mai attiva, fuori dalla barra delle applicazioni, sempre sopra.
    const int STYLE = 0x00080000 | 0x00000020 | 0x08000000 | 0x00000080 | 0x00000008;
    static readonly IntPtr TOPMOST = new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

    class Block { public string Tone = "", Title = ""; public string[] Lines = new string[0]; }

    // Un'etichetta sul tabellone: una faccia, se c'e', e un numero.
    class Mark { public RectangleF Box; public string Text; public int Face = -1; public Color Ink; public float Size; }

    List<Block> blocks = new List<Block>();
    string[] labels = new string[0];
    List<Mark> tags = new List<Mark>();
    Rectangle panel;
    bool shown, stale, trial;
    // Per capire cosa non va: da quanto si tiene Tab, da quanto il gioco e' davanti,
    // e l'ultima cosa detta.
    int held, front;
    bool pressed;
    string said = "";
    float unit = 1;
    // Fogli di icone del progetto, a 14 colonne. Se mancano si scrive solo il testo.
    const int COLS = 14;
    readonly Image items, faces;

    static Image Sheet(string folder, string name)
    {
        try { return Image.FromStream(new MemoryStream(File.ReadAllBytes(Path.Combine(folder, name)))); }
        catch (Exception) { return null; }
    }

    EloOverlay(string assets)
    {
        items = Sheet(assets, "items.jpg");
        faces = Sheet(assets, "faces.jpg");
        Text = "Elo Rip Dur1";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        BackColor = Color.FromArgb(10, 20, 40);
        Opacity = 0.93;
        System.Windows.Forms.Timer clock = new System.Windows.Forms.Timer();
        clock.Interval = 30;
        clock.Tick += delegate { Look(); };
        clock.Start();
    }

    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams
    {
        get { CreateParams p = base.CreateParams; p.ExStyle |= STYLE; return p; }
    }

    static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }

    // Tab da solo, con il gioco in primo piano. Alt+Tab serve a uscire, non a guardare.
    void Look()
    {
        bool any = blocks.Count > 0 || labels.Length > 0;
        bool tab = Down(VK_TAB) && !Down(VK_ALT);
        IntPtr top = GetForegroundWindow();
        bool playing = IsGame(top);
        IntPtr game = trial ? GetDesktopWindow() : any && tab && playing ? top : IntPtr.Zero;
        if (!trial) Explain(any, tab, playing, top);
        if (game != IntPtr.Zero && (!shown || stale)) Place(game);
        else if (game == IntPtr.Zero && shown) { ShowWindow(Handle, 0); shown = false; }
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
        Console.Out.WriteLine("!" + what);
        Console.Out.Flush();
    }

    // La finestra copre il gioco, ma esiste solo dove c'e' qualcosa da leggere: il
    // pannello a sinistra, dove il tabellone non arriva, e le etichette dell'oro.
    void Place(IntPtr game)
    {
        RECT r;
        if (!GetWindowRect(game, out r)) return;
        int wide = r.R - r.L, high = r.B - r.T;
        if (wide < 200 || high < 200) return;
        unit = high / 1080f;
        int w = (int)Math.Min(high * 0.33f, wide * 0.24f);
        int h = 0;
        if (blocks.Count > 0) using (Graphics g = CreateGraphics()) h = Draw(g, w, false);
        panel = new Rectangle((int)(14 * unit), (int)(high * 0.14f), w, Math.Min(h, (int)(high * 0.70f)));
        tags = Tags(wide);
        Region area = new Region(panel);
        foreach (Mark t in tags) area.Union(t.Box);
        Region old = Region;
        Region = area;
        if (old != null) old.Dispose();
        SetWindowPos(Handle, TOPMOST, r.L, r.T, wide, high, 0x0010 | 0x0040);
        shown = true;
        stale = false;
        Invalidate();
    }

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
            string[] f = cut < 0 ? new string[0] : s.Substring(0, cut).Split(',');
            if (f.Length < 7) continue;
            int[] n = new int[7];
            for (int i = 0; i < 7; i++) if (!int.TryParse(f[i], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out n[i])) n[i] = -1;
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
    static int Number(string s) { int n; return int.TryParse(s, out n) ? n : -1; }

    static bool Stamp(Graphics g, Image sheet, int i, float x, float y, float size)
    {
        if (sheet == null || i < 0) return false;
        int tile = sheet.Width / COLS;
        Rectangle from = new Rectangle(i % COLS * tile, i / COLS * tile, tile, tile);
        if (from.Bottom > sheet.Height) return false;
        g.DrawImage(sheet, new RectangleF(x, y, size, size), from, GraphicsUnit.Pixel);
        return true;
    }

    static Color Ink(string tone)
    {
        if (tone == "first") return Color.FromArgb(205, 250, 250);
        if (tone == "alert") return Color.FromArgb(255, 150, 140);
        return Color.FromArgb(200, 170, 110);
    }

    // Misura e disegno sono la stessa cosa, cosi' il riquadro e' alto quanto serve.
    int Draw(Graphics g, int w, bool paint)
    {
        float pad = 16 * unit, y = pad, room = w - pad * 2;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        using (Font head = new Font("Segoe UI", 18 * unit, FontStyle.Bold, GraphicsUnit.Pixel))
        using (Font body = new Font("Segoe UI", 16 * unit, FontStyle.Regular, GraphicsUnit.Pixel))
        using (SolidBrush text = new SolidBrush(Color.FromArgb(240, 230, 210)))
        {
            for (int i = 0; i < blocks.Count; i++)
            {
                Block b = blocks[i];
                if (i > 0) y += 11 * unit;
                using (SolidBrush ink = new SolidBrush(Ink(b.Tone))) y += Write(g, b.Title, head, ink, pad, y, room, 30 * unit, paint);
                foreach (string line in b.Lines) y += 3 * unit + Write(g, line, body, text, pad, y + 3 * unit, room, 26 * unit, paint);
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
                if (items == null || i < 0) continue;
                if (paint) Stamp(g, items, i, x, y, icon);
                tall = icon;
                x += icon + 5 * unit;
                room -= icon + 5 * unit;
            }
            s = s.Substring(cut + 1);
        }
        SizeF size = g.MeasureString(s, f, (int)room);
        float high = Math.Max(tall, size.Height);
        if (paint) g.DrawString(s, f, b, new RectangleF(x, y + (high - size.Height) / 2, room, size.Height + 2));
        return high;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        if (blocks.Count > 0)
        {
            GraphicsState before = g.Save();
            g.SetClip(panel);
            g.TranslateTransform(panel.X, panel.Y);
            Draw(g, panel.Width, true);
            using (Pen edge = new Pen(Color.FromArgb(120, 90, 40), Math.Max(1, unit)))
                g.DrawRectangle(edge, 0, 0, panel.Width - 1, panel.Height - 1);
            g.Restore(before);
        }
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        using (StringFormat line = new StringFormat(StringFormatFlags.NoWrap))
        using (SolidBrush back = new SolidBrush(Color.FromArgb(6, 20, 28)))
        {
            line.Alignment = StringAlignment.Center;
            line.LineAlignment = StringAlignment.Center;
            foreach (Mark t in tags)
            {
                g.FillRectangle(back, t.Box);
                RectangleF room = t.Box;
                if (Stamp(g, faces, t.Face, room.X + unit, room.Y + unit, room.Height - 2 * unit)) { room.X += room.Height; room.Width -= room.Height; }
                using (Font f = new Font("Segoe UI", t.Size * unit, FontStyle.Bold, GraphicsUnit.Pixel))
                using (SolidBrush ink = new SolidBrush(t.Ink)) g.DrawString(t.Text, f, ink, room, line);
            }
        }
    }

    void Take(string line)
    {
        trial = line.StartsWith("\x02", StringComparison.Ordinal);
        if (trial) line = line.Substring(1);
        List<Block> next = new List<Block>();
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
            b.Tone = f[0];
            b.Title = f[1];
            b.Lines = new string[f.Length - 2];
            Array.Copy(f, 2, b.Lines, 0, b.Lines.Length);
            next.Add(b);
        }
        blocks = next;
        // Se e' gia' aperto si rifa' al prossimo giro, anche nell'altezza.
        stale = true;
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
                            BeginInvoke((MethodInvoker)delegate { Take(now); });
                        }
                    }
                }
            }
        }
        catch (IOException) { }
        catch (SocketException) { }
        BeginInvoke((MethodInvoker)delegate { Application.Exit(); });
    }

    public static void Run(int port, string assets)
    {
        // Senza questo, con lo zoom di Windows al 125% il riquadro finirebbe fuori posto.
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        EloOverlay form = new EloOverlay(assets);
        IntPtr made = form.Handle;
        // Il programma parte nascosto, e Windows applica "nascosto" alla prima
        // richiesta di mostrare una finestra: meglio che sia questa.
        ShowWindow(made, 0);
        Thread reader = new Thread(delegate() { form.Listen(port); });
        reader.IsBackground = true;
        reader.Start();
        Application.Run();
        GC.KeepAlive(made);
    }
}
