/*
 * Il riquadro sopra il gioco. E' una finestra normale, separata, sempre in primo
 * piano: non entra nel processo del gioco, non ne legge la memoria e non preme
 * niente. Si vede solo mentre si tiene premuto Tab con il gioco davanti; i clic
 * le passano attraverso e non toglie mai il fuoco al gioco.
 *
 * Quello che mostra arriva da companion/server.mjs, su questo PC: una situazione
 * per riga, con i blocchi separati da 0x1E e, in ogni blocco, tono, titolo e
 * righe separati da 0x1F. Riga vuota: niente da mostrare. Se il programma si
 * chiude, il collegamento cade e si chiude anche il riquadro.
 *
 * Scritto in C# 5, quello che ogni Windows 10 e 11 sa gia' compilare.
 */
using System;
using System.Collections.Generic;
using System.Drawing;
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

    List<Block> blocks = new List<Block>();
    bool shown, stale;
    float unit = 1;

    EloOverlay()
    {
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
        if (blocks.Count > 0 && Down(VK_TAB) && !Down(VK_ALT))
        {
            IntPtr front = GetForegroundWindow();
            StringBuilder name = new StringBuilder(128);
            GetWindowTextW(front, name, name.Capacity);
            if (name.ToString() == GAME) game = front;
        }
        if (game != IntPtr.Zero && (!shown || stale)) Place(game);
        else if (game == IntPtr.Zero && shown) { ShowWindow(Handle, 0); shown = false; }
    }

    // A sinistra, dove il tabellone non arriva e la minimappa non c'e'.
    void Place(IntPtr game)
    {
        RECT r;
        if (!GetWindowRect(game, out r)) return;
        int wide = r.R - r.L, high = r.B - r.T;
        if (wide < 200 || high < 200) return;
        unit = high / 1080f;
        int w = (int)Math.Min(high * 0.33f, wide * 0.24f);
        int h;
        using (Graphics g = CreateGraphics()) h = Draw(g, w, false);
        h = Math.Min(h, (int)(high * 0.62f));
        SetWindowPos(Handle, TOPMOST, r.L + (int)(14 * unit), r.T + (int)(high * 0.14f), w, h, 0x0010 | 0x0040);
        shown = true;
        stale = false;
        Invalidate();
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
                using (SolidBrush ink = new SolidBrush(Ink(b.Tone))) y += Write(g, b.Title, head, ink, pad, y, room, paint);
                foreach (string line in b.Lines) y += 3 * unit + Write(g, line, body, text, pad, y + 3 * unit, room, paint);
            }
        }
        return (int)Math.Ceiling(y + pad);
    }
    static float Write(Graphics g, string s, Font f, Brush b, float x, float y, float room, bool paint)
    {
        SizeF size = g.MeasureString(s, f, (int)room);
        if (paint) g.DrawString(s, f, b, new RectangleF(x, y, room, size.Height + 2));
        return size.Height;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Draw(e.Graphics, ClientSize.Width, true);
        using (Pen edge = new Pen(Color.FromArgb(120, 90, 40), Math.Max(1, unit)))
            e.Graphics.DrawRectangle(edge, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
    }

    void Take(string line)
    {
        List<Block> next = new List<Block>();
        foreach (string part in line.Split('\x1e'))
        {
            string[] f = part.Split('\x1f');
            if (f.Length < 2) continue;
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

    public static void Run(int port)
    {
        // Senza questo, con lo zoom di Windows al 125% il riquadro finirebbe fuori posto.
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        EloOverlay form = new EloOverlay();
        IntPtr made = form.Handle;
        Thread reader = new Thread(delegate() { form.Listen(port); });
        reader.IsBackground = true;
        reader.Start();
        Application.Run();
        GC.KeepAlive(made);
    }
}
