namespace OzzylPrintingDesktop;

internal static class AppPaths
{
    public const string AgentVersion = "2.0.1";
    public const string DefaultServerUrl = "https://printing.ozzyl.com";
    public const string SumatraDownloadUrl = "https://www.sumatrapdfreader.org/dl/rel/3.5.2/SumatraPDF-3.5.2-64.zip";
    public const string MutexName = @"Local\OzzylPrintAgent_SingleInstance";
    public const string IpcPipeName = "OzzylPrintAgent_IPC_v2";

    public static string DataDir { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "OzzylPrintAgent");

    public static string TempJobDir { get; } = Path.Combine(
        Path.GetTempPath(),
        "OzzylPrintJobs");

    public static string ConfigPath => Path.Combine(DataDir, "config.json");
    public static string LogPath => Path.Combine(DataDir, "agent.log");
    public static string PrevLogPath => Path.Combine(DataDir, "agent.prev.log");
    public static string SumatraPath => Path.Combine(DataDir, "SumatraPDF.exe");
    public static string WebViewDataDir => Path.Combine(DataDir, "WebView2");
    public static string InstalledExePath => Path.Combine(DataDir, "Ozzyl-Print-Agent.exe");

    public static void EnsureDirectories()
    {
        Directory.CreateDirectory(DataDir);
        Directory.CreateDirectory(TempJobDir);
        Directory.CreateDirectory(WebViewDataDir);
    }

    public static string ResolveServerUrl(string? configuredUrl = null)
    {
        var candidate = !string.IsNullOrWhiteSpace(configuredUrl)
            ? configuredUrl.Trim()
            : DefaultServerUrl;

        if (candidate.StartsWith("__", StringComparison.Ordinal))
            candidate = DefaultServerUrl;

        return candidate.TrimEnd('/');
    }
}
