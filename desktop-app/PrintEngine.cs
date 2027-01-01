using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace OzzylPrintingDesktop;

internal sealed class PrintEngine : IDisposable
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    private readonly HttpClient _http;
    private readonly SemaphoreSlim _wakeSignal = new(0, 1);
    private readonly object _stateLock = new();
    private readonly Dictionary<string, DateTime> _processedJobs = new();

    private AgentConfig? _config;
    private bool _hasSumatra;
    private int _printerCount;
    private string _lastPrintText = "কোনো প্রিন্ট এখনো হয়নি";
    private ConnectionState _connState = ConnectionState.Unpaired;
    private string _statusText = "পেয়ার করা হয়নি";
    private string _trayTooltip = $"Ozzyl Printing v{AppPaths.AgentVersion}";

    public event Action<AgentStatusSnapshot>? StatusChanged;

    public PrintEngine()
    {
        _http = new HttpClient
        {
            Timeout = TimeSpan.FromSeconds(120)
        };
        _http.DefaultRequestHeaders.UserAgent.ParseAdd($"OzzylPrintingDesktop/{AppPaths.AgentVersion}");

        _config = LoadConfig();
        _hasSumatra = File.Exists(AppPaths.SumatraPath);

        if (_config != null && !string.IsNullOrWhiteSpace(_config.AgentToken))
        {
            _connState = ConnectionState.Connecting;
            _statusText = "সংযুক্ত হচ্ছে...";
        }
    }

    public HttpClient HttpClient => _http;

    public string ServerUrl
    {
        get
        {
            lock (_stateLock)
            {
                return AppPaths.ResolveServerUrl(_config?.ServerUrl);
            }
        }
    }

    public bool IsPaired
    {
        get
        {
            lock (_stateLock)
            {
                return _config != null && !string.IsNullOrWhiteSpace(_config.AgentToken);
            }
        }
    }

    public AgentStatusSnapshot GetSnapshot()
    {
        lock (_stateLock)
        {
            return new AgentStatusSnapshot(
                _connState,
                _statusText,
                _trayTooltip,
                _lastPrintText,
                _config?.Hostname ?? Environment.MachineName,
                _printerCount,
                _hasSumatra,
                _config != null && !string.IsNullOrWhiteSpace(_config.AgentToken));
        }
    }

    private void UpdateStatus(ConnectionState state, string statusText, string? tooltip = null, string? lastPrint = null, int? printerCount = null)
    {
        AgentStatusSnapshot snap;
        lock (_stateLock)
        {
            _connState = state;
            _statusText = statusText;
            if (tooltip != null) _trayTooltip = tooltip;
            if (lastPrint != null) _lastPrintText = lastPrint;
            if (printerCount.HasValue) _printerCount = printerCount.Value;
            snap = new AgentStatusSnapshot(
                _connState,
                _statusText,
                _trayTooltip,
                _lastPrintText,
                _config?.Hostname ?? Environment.MachineName,
                _printerCount,
                _hasSumatra,
                _config != null && !string.IsNullOrWhiteSpace(_config.AgentToken));
        }

        StatusChanged?.Invoke(snap);
    }

    public static AgentConfig? LoadConfig()
    {
        try
        {
            if (!File.Exists(AppPaths.ConfigPath)) return null;
            var raw = File.ReadAllText(AppPaths.ConfigPath, Encoding.UTF8);
            var cfg = JsonSerializer.Deserialize<AgentConfig>(raw, JsonOpts);
            if (cfg != null)
            {
                cfg.ServerUrl = AppPaths.ResolveServerUrl(cfg.ServerUrl);
            }
            return cfg;
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"Config load failed: {ex.Message}");
            return null;
        }
    }

    public static void SaveConfig(AgentConfig cfg)
    {
        var tmp = AppPaths.ConfigPath + ".tmp";
        var json = JsonSerializer.Serialize(cfg, JsonOpts);
        File.WriteAllText(tmp, json, Encoding.UTF8);
        File.Move(tmp, AppPaths.ConfigPath, overwrite: true);
    }

    public async Task<bool> EnsureSumatraPdfAsync(CancellationToken ct)
    {
        if (File.Exists(AppPaths.SumatraPath))
        {
            SetHasSumatra(true);
            return true;
        }

        var localAdjacent = Path.Combine(AppContext.BaseDirectory, "SumatraPDF.exe");
        if (File.Exists(localAdjacent))
        {
            try
            {
                File.Copy(localAdjacent, AppPaths.SumatraPath, overwrite: true);
                SetHasSumatra(true);
                return true;
            }
            catch { }
        }

        try
        {
            AgentLogger.Info("Downloading SumatraPDF printing engine (~8 MB)...");
            var zipPath = Path.Combine(AppPaths.DataDir, "sumatra.zip");
            using var dlCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            dlCts.CancelAfter(TimeSpan.FromSeconds(60));

            using var resp = await _http.GetAsync(AppPaths.SumatraDownloadUrl, HttpCompletionOption.ResponseHeadersRead, dlCts.Token);
            resp.EnsureSuccessStatusCode();

            await using (var fs = File.Create(zipPath))
            {
                await resp.Content.CopyToAsync(fs, dlCts.Token);
            }

            using (var archive = ZipFile.OpenRead(zipPath))
            {
                var entry = archive.Entries.FirstOrDefault(e =>
                    e.Name.StartsWith("SumatraPDF", StringComparison.OrdinalIgnoreCase) &&
                    e.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase));

                if (entry != null)
                {
                    entry.ExtractToFile(AppPaths.SumatraPath, overwrite: true);
                }
            }

            try { File.Delete(zipPath); } catch { }

            var ready = File.Exists(AppPaths.SumatraPath);
            SetHasSumatra(ready);
            if (ready) AgentLogger.Info("SumatraPDF engine ready.");
            return ready;
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"Could not auto-download SumatraPDF: {ex.Message}");
            SetHasSumatra(false);
            return false;
        }
    }

    private void SetHasSumatra(bool ready)
    {
        AgentStatusSnapshot snap;
        lock (_stateLock)
        {
            _hasSumatra = ready;
            snap = new AgentStatusSnapshot(
                _connState,
                _statusText,
                _trayTooltip,
                _lastPrintText,
                _config?.Hostname ?? Environment.MachineName,
                _printerCount,
                _hasSumatra,
                _config != null && !string.IsNullOrWhiteSpace(_config.AgentToken));
        }
        StatusChanged?.Invoke(snap);
    }

    public async Task<(bool Ok, string Message)> PairAsync(string rawCode, CancellationToken ct = default)
    {
        var code = (rawCode ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code))
            return (false, "৬ অক্ষরের পেয়ারিং কোড দিন।");

        try
        {
            var printers = await Task.Run(PrinterScanner.ScanPrinters, ct);
            var osCaption = await Task.Run(PrinterScanner.GetOsCaption, ct);
            var serverUrl = ServerUrl;

            var payload = new PairRequest
            {
                Code = code,
                Hostname = Environment.MachineName,
                OsVersion = osCaption,
                AgentVersion = AppPaths.AgentVersion,
                Printers = printers
            };

            using var req = new HttpRequestMessage(HttpMethod.Post, $"{serverUrl}/api/agent/pair")
            {
                Content = new StringContent(JsonSerializer.Serialize(payload, JsonOpts), Encoding.UTF8, "application/json")
            };

            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(20));

            using var resp = await _http.SendAsync(req, cts.Token);
            if (resp.StatusCode == HttpStatusCode.PaymentRequired)
            {
                return (false, "সক্রিয় সাবস্ক্রিপশন নেই! প্রথমে ড্যাশবোর্ডের বিল ও পেমেন্ট পেজ থেকে সাবস্ক্রিপশন সক্রিয় করুন।");
            }

            if (!resp.IsSuccessStatusCode)
            {
                return (false, "পেয়ারিং ব্যর্থ হয়েছে। সঠিক ও মেয়াদযুক্ত ৬ অক্ষরের কোড দিন।");
            }

            var body = await resp.Content.ReadAsStringAsync(cts.Token);
            var parsed = JsonSerializer.Deserialize<PairResponse>(body, JsonOpts);
            if (parsed?.Computer == null || string.IsNullOrWhiteSpace(parsed.AgentToken))
            {
                return (false, "সার্ভার থেকে সঠিক পেয়ারিং তথ্য পাওয়া যায়নি।");
            }

            var newCfg = new AgentConfig
            {
                ServerUrl = serverUrl,
                ComputerId = parsed.Computer.Id,
                ShopId = parsed.Computer.ShopId,
                Hostname = string.IsNullOrWhiteSpace(parsed.Computer.Hostname) ? Environment.MachineName : parsed.Computer.Hostname,
                AgentToken = parsed.AgentToken
            };

            SaveConfig(newCfg);
            lock (_stateLock)
            {
                _config = newCfg;
                _printerCount = printers.Count;
            }

            AgentLogger.Info($"Paired successfully as {newCfg.Hostname} ({newCfg.ComputerId})");
            UpdateStatus(ConnectionState.Online, "অনলাইন", $"Ozzyl Printing v{AppPaths.AgentVersion} (অনলাইন)", printerCount: printers.Count);

            try { _wakeSignal.Release(); } catch (SemaphoreFullException) { }
            return (true, $"সফলভাবে যুক্ত হয়েছে! ({newCfg.Hostname})");
        }
        catch (Exception ex)
        {
            AgentLogger.Error($"Pairing error: {ex.Message}");
            return (false, $"পেয়ারিং করতে সমস্যা হয়েছে: {ex.Message}");
        }
    }

    public async Task RunLoopAsync(CancellationToken ct)
    {
        await EnsureSumatraPdfAsync(ct);

        AgentLogger.Info($"Ozzyl Printing Desktop Engine v{AppPaths.AgentVersion} started -> {ServerUrl}");
        var lastHeartbeat = DateTime.MinValue;
        int consecutiveErrors = 0;

        while (!ct.IsCancellationRequested)
        {
            AgentConfig? cfg;
            lock (_stateLock)
            {
                cfg = _config;
            }

            if (cfg == null || string.IsNullOrWhiteSpace(cfg.AgentToken))
            {
                UpdateStatus(ConnectionState.Unpaired, "পেয়ার করা হয়নি", "Ozzyl Printing (পেয়ার করুন)");
                await DelayOrWakeAsync(TimeSpan.FromSeconds(5), ct);
                continue;
            }

            try
            {
                PruneProcessedJobs();

                if ((DateTime.UtcNow - lastHeartbeat).TotalSeconds >= 20)
                {
                    var printers = await Task.Run(PrinterScanner.ScanPrinters, ct);
                    var hb = new HeartbeatRequest
                    {
                        ComputerId = cfg.ComputerId,
                        AgentVersion = AppPaths.AgentVersion,
                        Printers = printers
                    };

                    using var hbReq = CreateAuthRequest(HttpMethod.Post, $"{cfg.ServerUrl}/api/agent/heartbeat", cfg.AgentToken);
                    hbReq.Content = new StringContent(JsonSerializer.Serialize(hb, JsonOpts), Encoding.UTF8, "application/json");
                    using var hbCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    hbCts.CancelAfter(TimeSpan.FromSeconds(15));
                    using var hbResp = await _http.SendAsync(hbReq, hbCts.Token);
                    ThrowIfAuthOrSubError(hbResp);
                    hbResp.EnsureSuccessStatusCode();

                    lastHeartbeat = DateTime.UtcNow;
                    lock (_stateLock) { _printerCount = printers.Count; }
                }

                using var jobsReq = CreateAuthRequest(
                    HttpMethod.Get,
                    $"{cfg.ServerUrl}/api/agent/jobs?computerId={Uri.EscapeDataString(cfg.ComputerId)}",
                    cfg.AgentToken);

                using var jobsCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                jobsCts.CancelAfter(TimeSpan.FromSeconds(15));
                using var jobsResp = await _http.SendAsync(jobsReq, jobsCts.Token);
                ThrowIfAuthOrSubError(jobsResp);
                jobsResp.EnsureSuccessStatusCode();

                var jobsJson = await jobsResp.Content.ReadAsStringAsync(jobsCts.Token);
                var parsed = JsonSerializer.Deserialize<JobsResponse>(jobsJson, JsonOpts);

                consecutiveErrors = 0;
                UpdateStatus(ConnectionState.Online, "অনলাইন", $"Ozzyl Printing v{AppPaths.AgentVersion} (অনলাইন)");

                if (parsed?.Jobs != null)
                {
                    foreach (var job in parsed.Jobs)
                    {
                        if (ct.IsCancellationRequested) break;
                        if (string.IsNullOrWhiteSpace(job.Id)) continue;
                        var jobKey = $"{job.Id}::{(job.PrinterName ?? "").Trim()}";
                        if (_processedJobs.ContainsKey(jobKey)) continue;
                        _processedJobs[jobKey] = DateTime.UtcNow;

                        await ProcessJobAsync(cfg, job, jobKey, ct);
                    }
                }

                await DelayOrWakeAsync(TimeSpan.FromSeconds(3), ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch (SubscriptionLockedException)
            {
                UpdateStatus(ConnectionState.Locked, "লকড (সাবস্ক্রিপশন প্রয়োজন)", "Ozzyl Printing (সাবস্ক্রিপশন প্রয়োজন)");
                AgentLogger.Warn("Subscription required/expired. Paused.");
                await DelayOrWakeAsync(TimeSpan.FromSeconds(15), ct);
            }
            catch (AgentUnauthorizedException)
            {
                UpdateStatus(ConnectionState.Unpaired, "আনপেয়ার্ড — পুনরায় পেয়ার করুন", "Ozzyl Printing (পুনরায় পেয়ার করুন)");
                AgentLogger.Warn("Agent token rejected (HTTP 401). Waiting for re-pair.");
                await DelayOrWakeAsync(TimeSpan.FromSeconds(20), ct);
            }
            catch (Exception ex)
            {
                consecutiveErrors++;
                var backoffSec = Math.Min(30, 3 * (int)Math.Pow(2, Math.Min(3, consecutiveErrors - 1)));
                UpdateStatus(ConnectionState.Offline, "অফলাইন — পুনরায় চেষ্টা করছে", "Ozzyl Printing (অফলাইন)");
                if (consecutiveErrors <= 3 || consecutiveErrors % 10 == 0)
                {
                    AgentLogger.Warn($"Sync error (#{consecutiveErrors}): {ex.Message}");
                }
                await DelayOrWakeAsync(TimeSpan.FromSeconds(backoffSec), ct);
            }
        }
    }

    private async Task ProcessJobAsync(AgentConfig cfg, PrintJob job, string jobKey, CancellationToken ct)
    {
        var ext = Path.GetExtension(job.FileName);
        if (string.IsNullOrWhiteSpace(ext)) ext = ".pdf";
        var localPath = Path.Combine(AppPaths.TempJobDir, $"token-{job.TokenNumber}-{job.Id}{ext}");

        try
        {
            if (string.IsNullOrWhiteSpace(job.PrinterName))
                throw new InvalidOperationException("No printer assigned to this job.");

            if (job.FileAvailable.HasValue && !job.FileAvailable.Value)
                throw new InvalidOperationException("Print file is no longer available on server.");

            UpdateStatus(ConnectionState.Printing, $"প্রিন্ট হচ্ছে (#{job.TokenNumber})", $"Ozzyl Printing (প্রিন্ট হচ্ছে #{job.TokenNumber})");
            AgentLogger.Info($"Downloading Token #{job.TokenNumber}: {job.FileName}");

            using (var dlReq = CreateAuthRequest(HttpMethod.Get, $"{cfg.ServerUrl}/api/agent/jobs/{job.Id}/file", cfg.AgentToken))
            using (var dlCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
            {
                dlCts.CancelAfter(TimeSpan.FromSeconds(60));
                using var dlResp = await _http.SendAsync(dlReq, HttpCompletionOption.ResponseHeadersRead, dlCts.Token);
                dlResp.EnsureSuccessStatusCode();
                await using var fs = File.Create(localPath);
                await dlResp.Content.CopyToAsync(fs, dlCts.Token);
            }

            var fi = new FileInfo(localPath);
            if (!fi.Exists || fi.Length <= 0)
                throw new InvalidOperationException("Downloaded print file is empty (0 bytes).");

            if (!string.IsNullOrWhiteSpace(job.FileSha256))
            {
                var actualHash = ComputeSha256Hex(localPath);
                if (!string.Equals(actualHash, job.FileSha256.Trim(), StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("File integrity check (SHA-256) failed.");
            }

            var settings = BuildPrintSettings(job);
            AgentLogger.Info($"Printing -> {job.PrinterName} [{settings}]");

            await ExecutePrintAsync(job.PrinterName, settings, localPath, ct);

            await ReportJobStatusAsync(cfg, job.Id, "completed", null, ct);
            var paper = string.IsNullOrWhiteSpace(job.PaperSize) ? "A4" : job.PaperSize;
            UpdateStatus(
                ConnectionState.Online,
                "অনলাইন",
                $"Ozzyl Printing v{AppPaths.AgentVersion} (অনলাইন)",
                lastPrint: $"টোকেন #{job.TokenNumber} ({paper})");
            AgentLogger.Info($"Completed Token #{job.TokenNumber} — local file wiped.");
        }
        catch (Exception ex)
        {
            AgentLogger.Error($"Failed Token #{job.TokenNumber}: {ex.Message}");
            bool reportedFailure = false;
            try
            {
                await ReportJobStatusAsync(cfg, job.Id, "failed", ex.Message, ct);
                reportedFailure = true;
            }
            catch { }
            // Allow immediate retry from the Dashboard once the server has marked this job failed
            if (reportedFailure)
            {
                _processedJobs.Remove(jobKey);
            }
            UpdateStatus(ConnectionState.Online, "অনলাইন", $"Ozzyl Printing v{AppPaths.AgentVersion} (অনলাইন)");
        }
        finally
        {
            AgentLogger.SecureDeleteFile(localPath);
        }
    }

    private async Task ExecutePrintAsync(string printerName, string settings, string localPath, CancellationToken ct)
    {
        if (File.Exists(AppPaths.SumatraPath))
        {
            var psi = new ProcessStartInfo
            {
                FileName = AppPaths.SumatraPath,
                Arguments = $"-print-to \"{printerName}\" -print-settings \"{settings}\" -silent \"{localPath}\"",
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };

            using var proc = Process.Start(psi) ?? throw new InvalidOperationException("Failed to start SumatraPDF.");
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(120));

            try
            {
                await proc.WaitForExitAsync(timeoutCts.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                try { proc.Kill(entireProcessTree: true); } catch { }
                throw new TimeoutException("SumatraPDF timed out after 120 seconds.");
            }

            if (proc.ExitCode != 0)
                throw new InvalidOperationException($"SumatraPDF exited with code {proc.ExitCode}.");
        }
        else
        {
            var psi = new ProcessStartInfo
            {
                FileName = localPath,
                Verb = "PrintTo",
                Arguments = $"\"{printerName}\"",
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using var proc = Process.Start(psi);
            if (proc != null)
            {
                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeoutCts.CancelAfter(TimeSpan.FromSeconds(120));
                try { await proc.WaitForExitAsync(timeoutCts.Token); } catch { }
            }
        }
    }

    private async Task ReportJobStatusAsync(AgentConfig cfg, string jobId, string status, string? errorMessage, CancellationToken ct)
    {
        var payload = new JobStatusRequest
        {
            ComputerId = cfg.ComputerId,
            Status = status,
            ErrorMessage = errorMessage
        };
        using var req = CreateAuthRequest(HttpMethod.Post, $"{cfg.ServerUrl}/api/agent/jobs/{jobId}/status", cfg.AgentToken);
        req.Content = new StringContent(JsonSerializer.Serialize(payload, JsonOpts), Encoding.UTF8, "application/json");
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(15));
        using var resp = await _http.SendAsync(req, cts.Token);
        resp.EnsureSuccessStatusCode();
    }

    private static HttpRequestMessage CreateAuthRequest(HttpMethod method, string url, string token)
    {
        var req = new HttpRequestMessage(method, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        req.Headers.Add("X-Ozzyl-Agent-Token", token);
        return req;
    }

    private static void ThrowIfAuthOrSubError(HttpResponseMessage resp)
    {
        if (resp.StatusCode == HttpStatusCode.PaymentRequired)
            throw new SubscriptionLockedException();
        if (resp.StatusCode == HttpStatusCode.Unauthorized)
            throw new AgentUnauthorizedException();
    }

    private static string ResolvePaper(string? rawSize)
    {
        if (string.IsNullOrWhiteSpace(rawSize)) return "A4";
        return rawSize.Trim().ToLowerInvariant() switch
        {
            "a2" => "A2",
            "a3" => "A3",
            "a4" => "A4",
            "a5" => "A5",
            "a6" => "A6",
            "b4" => "B4",
            "b5" => "B5",
            "legal" => "legal",
            "letter" => "letter",
            "statement" => "statement",
            "tabloid" => "tabloid",
            _ => rawSize.Trim()
        };
    }

    public static string BuildPrintSettings(PrintJob job)
    {
        var parts = new List<string>();

        if (!string.IsNullOrWhiteSpace(job.PageRange) &&
            !string.Equals(job.PageRange, "all", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(job.PageRange, "সব", StringComparison.Ordinal))
        {
            var ascii = ConvertBanglaDigits(job.PageRange);
            ascii = Regex.Replace(ascii, @"\s+", "");
            if (Regex.IsMatch(ascii, @"^[0-9,\-]+$"))
            {
                parts.Add(ascii);
            }
        }

        parts.Add(string.Equals(job.PrintSide, "duplex", StringComparison.OrdinalIgnoreCase) ? "duplexlong" : "simplex");
        parts.Add(string.Equals(job.ColorMode, "color", StringComparison.OrdinalIgnoreCase) ? "color" : "monochrome");
        parts.Add($"paper={ResolvePaper(job.PaperSize)}");
        parts.Add("fit");
        parts.Add($"{Math.Max(1, job.Copies)}x");

        return string.Join(",", parts);
    }

    private static string ConvertBanglaDigits(string input)
    {
        return input
            .Replace('০', '0').Replace('১', '1').Replace('২', '2')
            .Replace('৩', '3').Replace('৪', '4').Replace('৫', '5')
            .Replace('৬', '6').Replace('৭', '7').Replace('৮', '8')
            .Replace('৯', '9');
    }

    private static string ComputeSha256Hex(string filePath)
    {
        using var sha = SHA256.Create();
        using var fs = File.OpenRead(filePath);
        var hash = sha.ComputeHash(fs);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private void PruneProcessedJobs()
    {
        if (_processedJobs.Count <= 200) return;
        var cutoff = DateTime.UtcNow.AddHours(-1);
        var stale = _processedJobs.Where(kv => kv.Value < cutoff).Select(kv => kv.Key).ToList();
        foreach (var k in stale) _processedJobs.Remove(k);
    }

    private async Task DelayOrWakeAsync(TimeSpan delay, CancellationToken ct)
    {
        try
        {
            await _wakeSignal.WaitAsync(delay, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Exit cleanly
        }
    }

    public void Dispose()
    {
        _http.Dispose();
        _wakeSignal.Dispose();
    }

    private sealed class SubscriptionLockedException : Exception { }
    private sealed class AgentUnauthorizedException : Exception { }
}
