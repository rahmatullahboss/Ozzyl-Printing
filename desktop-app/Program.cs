using System.IO.Pipes;
using System.Text;

namespace OzzylPrintingDesktop;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        AppPaths.EnsureDirectories();

        // Stop any legacy PowerShell/old-path agent before claiming single-instance mutex
        SelfInstaller.TakeoverLegacyAgents();

        bool createdNew = false;
        Mutex? singleInstanceMutex = null;

        for (int attempt = 0; attempt < 6; attempt++)
        {
            singleInstanceMutex = new Mutex(true, AppPaths.MutexName, out createdNew);
            if (createdNew) break;
            singleInstanceMutex.Dispose();
            singleInstanceMutex = null;
            Thread.Sleep(200);
        }

        if (!createdNew)
        {
            // Another instance is already running -> tell it to open/focus the Dashboard window
            NotifyRunningInstanceToShow();
            return;
        }

        try
        {
            AgentLogger.WipeOrphanTempFiles();
            SelfInstaller.EnsureInstalledAndStartup();

            bool startMinimized = args.Any(a =>
                string.Equals(a, "--minimized", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(a, "-minimized", StringComparison.OrdinalIgnoreCase));

            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm(startMinimized));
        }
        finally
        {
            try
            {
                singleInstanceMutex?.ReleaseMutex();
                singleInstanceMutex?.Dispose();
            }
            catch { }
        }
    }

    private static void NotifyRunningInstanceToShow()
    {
        try
        {
            using var client = new NamedPipeClientStream(".", AppPaths.IpcPipeName, PipeDirection.Out);
            client.Connect(1200);
            using var writer = new StreamWriter(client, Encoding.UTF8) { AutoFlush = true };
            writer.WriteLine("SHOW");
        }
        catch
        {
            // Ignore if existing instance is still starting up
        }
    }
}
