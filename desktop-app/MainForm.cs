using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace OzzylPrintingDesktop;

internal sealed class MainForm : Form
{
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool DestroyIcon(IntPtr hIcon);

    private readonly PrintEngine _engine;
    private readonly CancellationTokenSource _cts = new();
    private readonly bool _startMinimized;

    private WebView2? _webView;
    private Panel? _fallbackPanel;
    private NotifyIcon _trayIcon = null!;
    private ToolStripMenuItem _trayStatusItem = null!;
    private ToolStripMenuItem _trayLastPrintItem = null!;
    private ToolStripMenuItem _trayEngineItem = null!;
    private ToolStripMenuItem _trayUpdateItem = null!;

    private Panel _statusDot = null!;
    private Label _statusLabel = null!;
    private Label _lastPrintLabel = null!;
    private Button _pairBtn = null!;
    private Button _updateBtn = null!;

    private Icon? _windowIcon;
    private Icon? _currentTrayIcon;
    private ConnectionState? _lastTrayIconState;

    private bool _allowExit;
    private bool _trayHintShown;
    private bool _firstShowHandled;
    private bool _webViewInitialized;
    private bool _webViewNeedsReloadOnOnline;
    private Color _dotColor = Color.FromArgb(245, 158, 11);

    public MainForm(bool startMinimized)
    {
        _startMinimized = startMinimized;
        _engine = new PrintEngine();
        _engine.StatusChanged += OnEngineStatusChanged;

        Text = $"ওজিল প্রিন্টিং (Ozzyl Printing) v{AppPaths.AgentVersion}";
        Size = new Size(1280, 820);
        MinimumSize = new Size(960, 620);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(247, 248, 246);
        _windowIcon = CreateBrandIcon(Color.FromArgb(13, 122, 95));
        Icon = _windowIcon;

        BuildTopToolbar();
        BuildWebViewHost();
        BuildTrayIcon();

        ApplySnapshot(_engine.GetSnapshot());

        // Start background print engine and IPC listener immediately (even if minimized at startup)
        _ = Task.Run(() => _engine.RunLoopAsync(_cts.Token));
        _ = Task.Run(() => RunIpcListenerAsync(_cts.Token));

        Load += async (_, _) =>
        {
            if (!_startMinimized)
            {
                await InitializeWebViewOnceAsync();
            }
        };

        FormClosing += OnFormClosing;
    }

    protected override void SetVisibleCore(bool value)
    {
        if (_startMinimized && !_firstShowHandled)
        {
            _firstShowHandled = true;
            ShowInTaskbar = false;
            base.SetVisibleCore(false);
            return;
        }
        base.SetVisibleCore(value);
    }

    private void BuildTopToolbar()
    {
        var bar = new TableLayoutPanel
        {
            Dock = DockStyle.Top,
            Height = 44,
            ColumnCount = 3,
            RowCount = 1,
            BackColor = Color.FromArgb(15, 31, 27),
            Padding = new Padding(10, 0, 10, 0)
        };
        bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        bar.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
        bar.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));

        var leftPanel = new FlowLayoutPanel
        {
            AutoSize = true,
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.LeftToRight,
            WrapContents = false,
            Padding = new Padding(0, 10, 8, 0),
            Margin = Padding.Empty,
            BackColor = Color.Transparent
        };

        _statusDot = new Panel
        {
            Size = new Size(10, 10),
            Margin = new Padding(2, 6, 8, 0),
            BackColor = Color.Transparent
        };
        _statusDot.Paint += (_, e) =>
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using var brush = new SolidBrush(_dotColor);
            e.Graphics.FillEllipse(brush, 0, 0, 9, 9);
        };

        _statusLabel = new Label
        {
            AutoSize = true,
            ForeColor = Color.White,
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
            Margin = new Padding(0, 1, 0, 0),
            Text = "ওজিল প্রিন্টিং — সংযুক্ত হচ্ছে..."
        };

        leftPanel.Controls.Add(_statusDot);
        leftPanel.Controls.Add(_statusLabel);

        _lastPrintLabel = new Label
        {
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleLeft,
            AutoEllipsis = true,
            ForeColor = Color.FromArgb(180, 212, 200),
            Font = new Font("Segoe UI", 8.8f),
            Padding = new Padding(10, 0, 10, 0),
            Text = ""
        };

        var rightButtons = new FlowLayoutPanel
        {
            AutoSize = true,
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.LeftToRight,
            WrapContents = false,
            Padding = new Padding(0, 7, 0, 0),
            Margin = Padding.Empty,
            BackColor = Color.Transparent
        };

        var reloadBtn = CreateToolbarButton("রিলোড", Color.FromArgb(30, 56, 49));
        reloadBtn.Click += async (_, _) =>
        {
            if (_webView?.CoreWebView2 != null)
            {
                _webViewNeedsReloadOnOnline = false;
                _webView.CoreWebView2.Navigate($"{_engine.ServerUrl}/?view=dashboard");
            }
            else
            {
                await InitializeWebViewOnceAsync();
            }
        };

        _pairBtn = CreateToolbarButton("পেয়ার করুন", Color.FromArgb(13, 122, 95));
        _pairBtn.Click += async (_, _) => await ShowManualPairingAsync();

        var logBtn = CreateToolbarButton("লগ", Color.FromArgb(30, 56, 49));
        logBtn.Click += (_, _) => OpenLogFile();

        _updateBtn = CreateToolbarButton("আপডেট", Color.FromArgb(30, 56, 49));
        _updateBtn.Click += async (_, _) => await RunSelfUpdateAsync();

        rightButtons.Controls.Add(reloadBtn);
        rightButtons.Controls.Add(_pairBtn);
        rightButtons.Controls.Add(logBtn);
        rightButtons.Controls.Add(_updateBtn);

        bar.Controls.Add(leftPanel, 0, 0);
        bar.Controls.Add(_lastPrintLabel, 1, 0);
        bar.Controls.Add(rightButtons, 2, 0);
        Controls.Add(bar);
    }

    private static Button CreateToolbarButton(string text, Color backColor)
    {
        var btn = new Button
        {
            Text = text,
            AutoSize = true,
            MinimumSize = new Size(64, 28),
            Height = 28,
            Padding = new Padding(8, 0, 8, 0),
            Margin = new Padding(6, 0, 0, 0),
            BackColor = backColor,
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
            Cursor = Cursors.Hand
        };
        btn.FlatAppearance.BorderSize = 0;
        return btn;
    }

    private void BuildWebViewHost()
    {
        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.FromArgb(247, 248, 246)
        };
        Controls.Add(_webView);
        _webView.BringToFront();
    }

    private async Task InitializeWebViewOnceAsync()
    {
        if (_webViewInitialized || _webView == null) return;
        _webViewInitialized = true;

        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, AppPaths.WebViewDataDir);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;

            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                $"window.__OZZYL_DESKTOP__ = {{ isDesktop: true, version: '{AppPaths.AgentVersion}', hostname: '{Environment.MachineName.Replace("'", "\\'")}' }};");

            core.WebMessageReceived += async (_, args) =>
            {
                if (!IsTrustedServerOrigin(core.Source))
                {
                    AgentLogger.Warn($"Blocked WebMessage from untrusted origin: {core.Source}");
                    return;
                }
                await HandleWebMessageAsync(args.WebMessageAsJson);
            };

            core.NavigationCompleted += (_, args) =>
            {
                if (!args.IsSuccess)
                {
                    _webViewNeedsReloadOnOnline = true;
                    AgentLogger.Warn($"Dashboard navigation failed ({args.WebErrorStatus}); will auto-reload when online.");
                }
                else
                {
                    _webViewNeedsReloadOnOnline = false;
                }
            };

            core.NewWindowRequested += (_, args) =>
            {
                args.Handled = true;
                var target = args.Uri;
                if (string.IsNullOrWhiteSpace(target)) return;

                if (IsTrustedServerOrigin(target))
                {
                    core.Navigate(target);
                }
                else
                {
                    OpenExternalUrl(target);
                }
            };

            core.Navigate($"{_engine.ServerUrl}/?view=dashboard");
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"WebView2 init failed: {ex.Message}");
            ShowWebViewFallback(ex.Message);
        }
    }

    private bool IsTrustedServerOrigin(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        if (!Uri.TryCreate(_engine.ServerUrl, UriKind.Absolute, out var serverUri)) return false;
        return string.Equals(uri.Host, serverUri.Host, StringComparison.OrdinalIgnoreCase);
    }

    private void ShowWebViewFallback(string errorDetail)
    {
        if (_webView != null) _webView.Visible = false;
        if (_fallbackPanel != null) return;

        _fallbackPanel = new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White,
            Padding = new Padding(40)
        };

        var title = new Label
        {
            Text = "ড্যাশবোর্ড উইন্ডো লোড করতে Microsoft WebView2 Runtime প্রয়োজন",
            Font = new Font("Segoe UI", 14f, FontStyle.Bold),
            ForeColor = Color.FromArgb(15, 31, 27),
            AutoSize = true,
            Location = new Point(40, 40)
        };

        var body = new Label
        {
            Text = "চিন্তার কিছু নেই — আপনার ব্যাকগ্রাউন্ড অটো-প্রিন্ট ইঞ্জিন স্বাভাবিকভাবেই চালু আছে।\n" +
                   "ইন-অ্যাপ ড্যাশবোর্ড দেখতে WebView2 Runtime ইনস্টল করুন অথবা ব্রাউজারে ড্যাশবোর্ড খুলুন।\n\n" +
                   $"ত্রুটি: {errorDetail}",
            Font = new Font("Segoe UI", 10f),
            ForeColor = Color.FromArgb(75, 91, 86),
            Size = new Size(760, 110),
            Location = new Point(40, 82)
        };

        var openBrowserBtn = new Button
        {
            Text = "ব্রাউজারে ড্যাশবোর্ড খুলুন",
            Location = new Point(40, 200),
            Size = new Size(210, 40),
            BackColor = Color.FromArgb(13, 122, 95),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            Cursor = Cursors.Hand
        };
        openBrowserBtn.FlatAppearance.BorderSize = 0;
        openBrowserBtn.Click += (_, _) => OpenExternalUrl($"{_engine.ServerUrl}/?view=dashboard");

        var downloadWv2Btn = new Button
        {
            Text = "WebView2 Runtime ডাউনলোড",
            Location = new Point(265, 200),
            Size = new Size(220, 40),
            BackColor = Color.FromArgb(243, 244, 246),
            ForeColor = Color.FromArgb(17, 19, 24),
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            Cursor = Cursors.Hand
        };
        downloadWv2Btn.FlatAppearance.BorderSize = 0;
        downloadWv2Btn.Click += (_, _) => OpenExternalUrl("https://go.microsoft.com/fwlink/p/?LinkId=2124703");

        _fallbackPanel.Controls.Add(title);
        _fallbackPanel.Controls.Add(body);
        _fallbackPanel.Controls.Add(openBrowserBtn);
        _fallbackPanel.Controls.Add(downloadWv2Btn);

        Controls.Add(_fallbackPanel);
        _fallbackPanel.BringToFront();
    }

    private async Task HandleWebMessageAsync(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;
            var msgType = typeProp.GetString();

            if (string.Equals(msgType, "pair", StringComparison.OrdinalIgnoreCase) &&
                root.TryGetProperty("code", out var codeProp))
            {
                var code = codeProp.GetString() ?? "";
                var (ok, message) = await _engine.PairAsync(code, _cts.Token);

                var escapedMsg = JsonSerializer.Serialize(message);
                var okLiteral = ok ? "true" : "false";
                if (_webView?.CoreWebView2 != null)
                {
                    await _webView.CoreWebView2.ExecuteScriptAsync(
                        $"window.dispatchEvent(new CustomEvent('ozzyl-desktop-paired', {{ detail: {{ ok: {okLiteral}, message: {escapedMsg} }} }}));");
                }

                ShowTrayBalloon(ok ? "ওজিল প্রিন্টিং — যুক্ত হয়েছে" : "পেয়ারিং ব্যর্থ", message);
            }
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"WebMessage handling error: {ex.Message}");
        }
    }

    private void BuildTrayIcon()
    {
        var menu = new ContextMenuStrip();

        var openItem = new ToolStripMenuItem("ড্যাশবোর্ড খুলুন")
        {
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
        };
        openItem.Click += async (_, _) => await RestoreFromTrayAsync();

        _trayStatusItem = new ToolStripMenuItem("স্ট্যাটাস: সংযুক্ত হচ্ছে...") { Enabled = false };
        _trayLastPrintItem = new ToolStripMenuItem("সর্বশেষ: কোনো প্রিন্ট এখনো হয়নি") { Enabled = false };
        _trayEngineItem = new ToolStripMenuItem("ইঞ্জিন: SumatraPDF প্রস্তুত") { Enabled = false };

        var repairItem = new ToolStripMenuItem("পুনরায় পেয়ার করুন");
        repairItem.Click += async (_, _) =>
        {
            await RestoreFromTrayAsync();
            await ShowManualPairingAsync();
        };

        _trayUpdateItem = new ToolStripMenuItem("আপডেট চেক ও ইনস্টল করুন");
        _trayUpdateItem.Click += async (_, _) => await RunSelfUpdateAsync();

        var logItem = new ToolStripMenuItem("লগ দেখুন");
        logItem.Click += (_, _) => OpenLogFile();

        var exitItem = new ToolStripMenuItem("সম্পূর্ণ বন্ধ করুন");
        exitItem.Click += (_, _) => ExitApplication();

        menu.Items.Add(openItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_trayStatusItem);
        menu.Items.Add(_trayLastPrintItem);
        menu.Items.Add(_trayEngineItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(repairItem);
        menu.Items.Add(_trayUpdateItem);
        menu.Items.Add(logItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exitItem);

        _currentTrayIcon = CreateBrandIcon(Color.FromArgb(245, 158, 11));
        _trayIcon = new NotifyIcon
        {
            Icon = _currentTrayIcon,
            Text = SafeTrayText($"Ozzyl Printing v{AppPaths.AgentVersion}"),
            ContextMenuStrip = menu,
            Visible = true
        };

        _trayIcon.MouseUp += async (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
                await RestoreFromTrayAsync();
        };
    }

    private void OnEngineStatusChanged(AgentStatusSnapshot snap)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(() => ApplySnapshot(snap)); } catch { }
        }
        else
        {
            ApplySnapshot(snap);
        }
    }

    private void ApplySnapshot(AgentStatusSnapshot snap)
    {
        _dotColor = snap.State switch
        {
            ConnectionState.Online => Color.FromArgb(16, 185, 129),
            ConnectionState.Printing => Color.FromArgb(245, 158, 11),
            ConnectionState.Connecting => Color.FromArgb(59, 130, 246),
            ConnectionState.Unpaired => Color.FromArgb(245, 158, 11),
            ConnectionState.Locked => Color.FromArgb(239, 68, 68),
            _ => Color.FromArgb(239, 68, 68)
        };
        _statusDot.Invalidate();

        if (_lastTrayIconState != snap.State)
        {
            _lastTrayIconState = snap.State;
            var newIcon = CreateBrandIcon(_dotColor);
            var oldIcon = _currentTrayIcon;
            _currentTrayIcon = newIcon;
            _trayIcon.Icon = newIcon;
            oldIcon?.Dispose();
        }

        if (snap.State == ConnectionState.Online && _webViewNeedsReloadOnOnline && _webView?.CoreWebView2 != null)
        {
            _webViewNeedsReloadOnOnline = false;
            _webView.CoreWebView2.Navigate($"{_engine.ServerUrl}/?view=dashboard");
        }

        var printerPart = snap.PrinterCount > 0 ? $" · {snap.PrinterCount} প্রিন্টার" : "";
        _statusLabel.Text = $"ওজিল প্রিন্টিং v{AppPaths.AgentVersion} · {snap.StatusText} ({snap.Hostname}{printerPart})";
        _lastPrintLabel.Text = snap.IsPaired ? $"সর্বশেষ: {snap.LastPrintText}" : "ডিভাইস ট্যাব থেকে ১-ক্লিকে পেয়ার করুন";
        _pairBtn.Text = snap.IsPaired ? "পুনরায় পেয়ার" : "পেয়ার করুন";

        _trayStatusItem.Text = $"স্ট্যাটাস: {snap.StatusText}";
        _trayLastPrintItem.Text = $"সর্বশেষ: {snap.LastPrintText}";
        _trayEngineItem.Text = snap.HasSumatra ? "ইঞ্জিন: SumatraPDF প্রস্তুত" : "ইঞ্জিন: SumatraPDF ডাউনলোড হচ্ছে";
        _trayIcon.Text = SafeTrayText(snap.TrayTooltip);
    }

    private async Task ShowManualPairingAsync()
    {
        using var dlg = new PairingDialog();
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        var code = dlg.PairingCode;
        if (string.IsNullOrWhiteSpace(code)) return;

        _pairBtn.Enabled = false;
        _pairBtn.Text = "যুক্ত হচ্ছে...";
        try
        {
            var (ok, message) = await _engine.PairAsync(code, _cts.Token);
            MessageBox.Show(
                this,
                message,
                ok ? "ওজিল প্রিন্টিং — যুক্ত হয়েছে" : "ওজিল প্রিন্টিং — পেয়ারিং ব্যর্থ",
                MessageBoxButtons.OK,
                ok ? MessageBoxIcon.Information : MessageBoxIcon.Warning);

            if (ok && _webView?.CoreWebView2 != null)
            {
                _webView.CoreWebView2.Reload();
            }
        }
        finally
        {
            _pairBtn.Enabled = true;
            ApplySnapshot(_engine.GetSnapshot());
        }
    }

    private async Task RunSelfUpdateAsync()
    {
        _updateBtn.Enabled = false;
        _trayUpdateItem.Enabled = false;
        _updateBtn.Text = "আপডেট হচ্ছে...";
        _trayUpdateItem.Text = "আপডেট ডাউনলোড হচ্ছে...";

        ShowTrayBalloon("ওজিল প্রিন্টিং আপডেট", "নতুন ভার্সন ডাউনলোড হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...");

        var (ok, error) = await SelfInstaller.StartSelfUpdateAsync(_engine.ServerUrl, _engine.HttpClient);
        if (ok)
        {
            ExitApplication();
            return;
        }

        _updateBtn.Enabled = true;
        _trayUpdateItem.Enabled = true;
        _updateBtn.Text = "আপডেট";
        _trayUpdateItem.Text = "আপডেট চেক ও ইনস্টল করুন";

        MessageBox.Show(
            this,
            $"আপডেট ডাউনলোড করা যায়নি:\n{error}",
            "ওজিল প্রিন্টিং — আপডেট ব্যর্থ",
            MessageBoxButtons.OK,
            MessageBoxIcon.Warning);
    }

    private async Task RestoreFromTrayAsync()
    {
        ShowInTaskbar = true;
        Show();
        if (WindowState == FormWindowState.Minimized)
            WindowState = FormWindowState.Normal;
        Activate();
        BringToFront();
        await InitializeWebViewOnceAsync();
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (_allowExit || e.CloseReason == CloseReason.WindowsShutDown || e.CloseReason == CloseReason.ApplicationExitCall)
        {
            CleanupBeforeExit();
            return;
        }

        // Minimize to System Tray instead of closing so auto-print stays alive
        e.Cancel = true;
        Hide();
        ShowInTaskbar = false;

        if (!_trayHintShown)
        {
            _trayHintShown = true;
            ShowTrayBalloon(
                "ওজিল প্রিন্টিং ব্যাকগ্রাউন্ডে চালু আছে",
                "নতুন অর্ডার এলেই অটো প্রিন্ট হবে। ড্যাশবোর্ড খুলতে ট্রে আইকনে ক্লিক করুন।");
        }
    }

    private void ExitApplication()
    {
        _allowExit = true;
        CleanupBeforeExit();
        Application.Exit();
    }

    private void CleanupBeforeExit()
    {
        try { _cts.Cancel(); } catch { }
        try
        {
            _trayIcon.Visible = false;
            _trayIcon.Dispose();
        }
        catch { }
        try { _currentTrayIcon?.Dispose(); _currentTrayIcon = null; } catch { }
        try { _windowIcon?.Dispose(); _windowIcon = null; } catch { }
        try { _engine.Dispose(); } catch { }
    }

    private async Task RunIpcListenerAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await using var server = new NamedPipeServerStream(
                    AppPaths.IpcPipeName,
                    PipeDirection.In,
                    1,
                    PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous);

                await server.WaitForConnectionAsync(ct);
                using var reader = new StreamReader(server, Encoding.UTF8);
                var cmd = await reader.ReadLineAsync(ct);
                if (string.Equals(cmd, "SHOW", StringComparison.OrdinalIgnoreCase) && !IsDisposed)
                {
                    try { BeginInvoke(async () => await RestoreFromTrayAsync()); } catch { }
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch
            {
                await Task.Delay(500, ct).ContinueWith(_ => { });
            }
        }
    }

    private void ShowTrayBalloon(string title, string text)
    {
        try
        {
            _trayIcon.BalloonTipTitle = title;
            _trayIcon.BalloonTipText = text;
            _trayIcon.ShowBalloonTip(3500);
        }
        catch { }
    }

    private static void OpenLogFile()
    {
        try
        {
            if (File.Exists(AppPaths.LogPath))
            {
                Process.Start(new ProcessStartInfo("notepad.exe", $"\"{AppPaths.LogPath}\"") { UseShellExecute = true });
            }
        }
        catch { }
    }

    private static void OpenExternalUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch { }
    }

    private static string SafeTrayText(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "Ozzyl Printing";
        return text.Length > 63 ? text[..60] + "..." : text;
    }

    private static Icon CreateBrandIcon(Color statusColor)
    {
        try
        {
            using var bmp = new Bitmap(32, 32);
            using var g = Graphics.FromImage(bmp);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.Clear(Color.Transparent);

            var drawnLogo = false;
            var asm = typeof(MainForm).Assembly;
            var resName = asm.GetManifestResourceNames()
                .FirstOrDefault(n => n.EndsWith("ozzyl-printing.png", StringComparison.OrdinalIgnoreCase));
            if (resName != null)
            {
                using var stream = asm.GetManifestResourceStream(resName);
                if (stream != null)
                {
                    using var logoImg = Image.FromStream(stream);
                    using var path = new GraphicsPath();
                    path.AddArc(1, 1, 10, 10, 180, 90);
                    path.AddArc(21, 1, 10, 10, 270, 90);
                    path.AddArc(21, 21, 10, 10, 0, 90);
                    path.AddArc(1, 21, 10, 10, 90, 90);
                    path.CloseFigure();
                    g.SetClip(path);
                    g.DrawImage(logoImg, 1, 1, 30, 30);
                    g.ResetClip();
                    drawnLogo = true;
                }
            }

            if (!drawnLogo)
            {
                using var bgBrush = new SolidBrush(statusColor);
                g.FillEllipse(bgBrush, 1, 1, 30, 30);
                using var pen = new Pen(Color.White, 3.2f);
                g.DrawEllipse(pen, 8, 8, 16, 16);
            }
            else
            {
                using var ringBrush = new SolidBrush(Color.White);
                g.FillEllipse(ringBrush, 20, 20, 12, 12);
                using var dotBrush = new SolidBrush(statusColor);
                g.FillEllipse(dotBrush, 22, 22, 8, 8);
            }

            var hIcon = bmp.GetHicon();
            try
            {
                using var tempIcon = Icon.FromHandle(hIcon);
                return (Icon)tempIcon.Clone();
            }
            finally
            {
                DestroyIcon(hIcon);
            }
        }
        catch
        {
            return (Icon)SystemIcons.Application.Clone();
        }
    }
}
