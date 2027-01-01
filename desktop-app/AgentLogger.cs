using System.Text;

namespace OzzylPrintingDesktop;

internal static class AgentLogger
{
    private static readonly object LogLock = new();
    private const long MaxLogBytes = 2 * 1024 * 1024;

    public static void Info(string message) => Write("INFO", message);
    public static void Warn(string message) => Write("WARN", message);
    public static void Error(string message) => Write("ERROR", message);

    private static void Write(string level, string message)
    {
        try
        {
            lock (LogLock)
            {
                if (File.Exists(AppPaths.LogPath))
                {
                    var fi = new FileInfo(AppPaths.LogPath);
                    if (fi.Length > MaxLogBytes)
                    {
                        if (File.Exists(AppPaths.PrevLogPath))
                            File.Delete(AppPaths.PrevLogPath);
                        File.Move(AppPaths.LogPath, AppPaths.PrevLogPath);
                    }
                }

                var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] [{level}] {message}{Environment.NewLine}";
                File.AppendAllText(AppPaths.LogPath, line, Encoding.UTF8);
            }
        }
        catch
        {
            // Never crash on logging failure
        }
    }

    public static void SecureDeleteFile(string path)
    {
        if (!File.Exists(path)) return;
        try
        {
            var info = new FileInfo(path);
            if (info.Length > 0 && info.Length < 25 * 1024 * 1024)
            {
                var wipeLen = (int)Math.Min(info.Length, 1024 * 1024);
                var zeros = new byte[wipeLen];
                using var stream = File.OpenWrite(path);
                stream.Write(zeros, 0, zeros.Length);
                stream.Flush();
            }
        }
        catch { }

        try
        {
            File.Delete(path);
        }
        catch { }
    }

    public static void WipeOrphanTempFiles()
    {
        try
        {
            if (!Directory.Exists(AppPaths.TempJobDir)) return;
            foreach (var file in Directory.GetFiles(AppPaths.TempJobDir))
            {
                SecureDeleteFile(file);
            }
        }
        catch { }
    }
}
