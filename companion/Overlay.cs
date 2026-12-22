/*
 * Il riquadro sopra il gioco. E' una finestra normale, separata, sempre in primo
 * piano: non entra nel processo del gioco, non ne legge la memoria e non preme
 * niente. Si vede solo mentre si tiene premuto Tab con il gioco davanti; i clic
 * le passano attraverso e non toglie mai il fuoco al gioco.
 *
 * Quello che mostra arriva da companion/server.mjs, su questo PC: una situazione
 * per riga, con i blocchi separati da 0x1E e, in ogni blocco, tono, titolo e
 * righe separati da 0x1F. Davanti a un testo puo' esserci il numero della sua
 * icona, chiuso da 0x1D. Il blocco "board" e' l'oro sul tabellone. Riga vuota:
 * niente da mostrare. Se il programma si chiude, il collegamento cade e si chiude
 * anche il riquadro.
 *
 * Scritto in C# 5, quello che ogni Windows 10 e 11 sa gia' compilare.
 */
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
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
    const int VK_TAB = 0x09, VK_ALT = 0x12;
    // Trasparente ai clic, mai attiva, fuori dalla barra delle applicazioni, sempre sopra.
    const int STYLE = 0x00080000 | 0x00000020 | 0x08000000 | 0x00000080 | 0x00000008;
    static readonly IntPtr TOPMOST = new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

    class Block { public string Tone = "", Title = ""; public string[] Lines = new string[0]; }

    // Un'etichetta sul tabellone: una faccia, se c'e', e un numero.
    class Mark { public RectangleF Box; public string Text; public int Face = -1; public Color Ink; public float Size; }

    List<Block> blocks = new List<Block>();
    string[] board;
    List<Mark> tags = new List<Mark>();
    Rectangle panel;
    bool shown, stale;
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
        IntPtr game = IntPtr.Zero;
        if ((blocks.Count > 0 || board != null) && Down(VK_TAB) && !Down(VK_ALT))
        {
            IntPtr front = GetForegroundWindow();
            StringBuilder name = new StringBuilder(128);
            GetWindowTextW(front, name, name.Capacity);
            if (name.ToString() == GAME) game = front;
        }
        if (game != IntPtr.Zero && (!shown || stale)) Place(game);
        else if (game == IntPtr.Zero && shown) { ShowWindow(Handle, 0); shown = false; }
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

    static Color Sign(string n)
    {
        if (n.StartsWith("+")) return Color.FromArgb(130, 230, 170);
        if (n.StartsWith("-")) return Color.FromArgb(255, 150, 140);
        return Color.FromArgb(190, 190, 180);
    }

    // Misure prese da un tabellone vero a 1920x1080: centrato, righe ogni 76 punti.
    // Tutto cresce con l'altezza dello schermo.
    List<Mark> Tags(int wide)
    {
        List<Mark> all = new List<Mark>();
        if (board == null) return all;
        float mid = wide / 2f;
        Color gold = Color.FromArgb(240, 215, 140);
        Put(all, mid, -562, 248, 116, 24, board[0] + " oro", gold, 18, -1);
        Put(all, mid, 446, 248, 116, 24, board[1] + " oro", gold, 18, -1);
        Put(all, mid, -562, 273, 116, 22, board[2], Sign(board[2]), 17, -1);
        for (int i = 3; i < board.Length && i < 8; i++)
        {
            string[] f = board[i].Split('\x1d');
            if (f.Length < 5) continue;
            float y = 312 + (i - 3) * 76;
            if (f[1] != "") Put(all, mid, -136, y, 74, 20, f[1], gold, 15, Number(f[0]));
            if (f[2] != "") Put(all, mid, -58, y, 64, 20, f[2], Sign(f[2]), 16, -1);
            if (f[3] != "") Put(all, mid, 455, y, 74, 20, f[3], gold, 15, Number(f[4]));
        }
        return all;
    }
    void Put(List<Mark> all, float mid, float x, float y, float w, float h, string text, Color ink, float size, int face)
    {
        Mark t = new Mark();
        t.Box = new RectangleF((int)(mid + x * unit), (int)(y * unit), (int)(w * unit), (int)(h * unit));
        t.Text = text; t.Ink = ink; t.Size = size; t.Face = face;
        all.Add(t);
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
        using (Font head = new Font("Segoe UI", 19 * unit, FontStyle.Bold, GraphicsUnit.Pixel))
        using (Font body = new Font("Segoe UI", 16 * unit, FontStyle.Regular, GraphicsUnit.Pixel))
        using (SolidBrush text = new SolidBrush(Color.FromArgb(240, 230, 210)))
        {
            for (int i = 0; i < blocks.Count; i++)
            {
                Block b = blocks[i];
                if (i > 0) y += 13 * unit;
                using (SolidBrush ink = new SolidBrush(Ink(b.Tone))) y += Write(g, b.Title, head, ink, pad, y, room, 34 * unit, paint);
                foreach (string line in b.Lines) y += 3 * unit + Write(g, line, body, text, pad, y + 3 * unit, room, 24 * unit, paint);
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
            int i = Number(s.Substring(0, cut));
            s = s.Substring(cut + 1);
            if (items != null && i >= 0)
            {
                if (paint) Stamp(g, items, i, x, y, icon);
                tall = icon;
                x += icon + 7 * unit;
                room -= icon + 7 * unit;
            }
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
        List<Block> next = new List<Block>();
        board = null;
        foreach (string part in line.Split('\x1e'))
        {
            string[] f = part.Split('\x1f');
            if (f.Length < 2) continue;
            if (f[0] == "board" && f.Length >= 4)
            {
                board = new string[f.Length - 1];
                Array.Copy(f, 1, board, 0, board.Length);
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
        Thread reader = new Thread(delegate() { form.Listen(port); });
        reader.IsBackground = true;
        reader.Start();
        Application.Run();
        GC.KeepAlive(made);
    }
}
