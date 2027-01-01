using System.Diagnostics;
using System.Management;
using Microsoft.Win32;

namespace OzzylPrintingDesktop;

internal static class SelfInstaller
{
    private const string RunRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValueName = "OzzylPrinting";

    public static void TakeoverLegacyAgents()
    {
        try
        {
            var currentPid = Environment.ProcessId;
            var currentExe = Environment.ProcessPath ?? "";

            using var searcher = new ManagementObjectSearcher(
                "SELECT ProcessId, Name, ExecutablePath, CommandLine FROM Win32_Process");

            foreach (var proc in searcher.Get())
            {
                var pidObj = proc["ProcessId"];
                if (pidObj == null) continue;
                var pid = Convert.ToInt32(pidObj);
                if (pid == currentPid) continue;

                var name = proc["Name"]?.ToString() ?? "";
                var exePath = proc["ExecutablePath"]?.ToString() ?? "";
                var cmdLine = proc["CommandLine"]?.ToString() ?? "";

                bool isOzzylAgent =
                    name.Contains("Ozzyl-Print-Agent", StringComparison.OrdinalIgnoreCase) ||
                    cmdLine.Contains("ozzyl-agent.ps1", StringComparison.OrdinalIgnoreCase);

                if (!isOzzylAgent) continue;

                bool isSameExe =
                    !string.IsNullOrWhiteSpace(currentExe) &&
                    !string.IsNullOrWhiteSpace(exePath) &&
                    string.Equals(currentExe, exePath, StringComparison.OrdinalIgnoreCase);

                if (!isSameExe)
                {
                    try
                    {
                        Process.GetProcessById(pid).Kill(entireProcessTree: true);
                        AgentLogger.Info($"Stopped legacy agent process PID={pid} ({name})");
                    }
                    catch { }
                }
            }
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"Legacy agent check skipped: {ex.Message}");
        }
    }

    public static void EnsureInstalledAndStartup()
    {
        try
        {
            var currentExe = Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(currentExe) || !File.Exists(currentExe)) return;

            var targetExe = AppPaths.InstalledExePath;
            if (!string.Equals(currentExe, targetExe, StringComparison.OrdinalIgnoreCase))
            {
                for (int attempt = 0; attempt < 4; attempt++)
                {
                    try
                    {
                        File.Copy(currentExe, targetExe, overwrite: true);
                        break;
                    }
                    catch (IOException) when (attempt < 3)
                    {
                        Thread.Sleep(250);
                    }
                    catch
                    {
                        break;
                    }
                }
            }

            var launchExe = File.Exists(targetExe) ? targetExe : currentExe;

            // Register Windows Startup in HKCU\...\Run with --minimized so it starts silently in tray
            try
            {
                using var key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, writable: true);
                key?.SetValue(RunValueName, $"\"{launchExe}\" --minimized");
            }
            catch (Exception ex)
            {
                AgentLogger.Warn($"Registry startup registration failed: {ex.Message}");
            }

            // Remove legacy Startup folder .lnk so Windows never launches two instances on boot
            try
            {
                var legacyStartupLnk = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Startup),
                    "OzzylPrintAgent.lnk");
                if (File.Exists(legacyStartupLnk))
                    File.Delete(legacyStartupLnk);
            }
            catch { }

            // Create/refresh Desktop shortcut pointing to the installed EXE
            CreateDesktopShortcut(launchExe, AppPaths.DataDir);
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"Self-install shortcut sync skipped: {ex.Message}");
        }
    }

    private static void CreateDesktopShortcut(string targetExe, string workDir)
    {
        try
        {
            var desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            var shortcutPath = Path.Combine(desktopDir, "Ozzyl Printing.lnk");
            var escapedShortcut = shortcutPath.Replace("'", "''");
            var escapedTarget = targetExe.Replace("'", "''");
            var escapedWorkDir = workDir.Replace("'", "''");

            var psCmd =
                $"$ws = New-Object -ComObject WScript.Shell; " +
                $"$s = $ws.CreateShortcut('{escapedShortcut}'); " +
                $"$s.TargetPath = '{escapedTarget}'; " +
                $"$s.WorkingDirectory = '{escapedWorkDir}'; " +
                $"$s.Description = 'Ozzyl Printing Desktop Software'; " +
                $"$s.Save();";

            var psi = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = $"-NoProfile -NonInteractive -WindowStyle Hidden -Command \"{psCmd}\"",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            proc?.WaitForExit(5000);
        }
        catch { }
    }

    public static async Task<(bool Ok, string Error)> StartSelfUpdateAsync(string serverUrl, HttpClient http)
    {
        var targetExe = AppPaths.InstalledExePath;
        var newExe = Path.Combine(AppPaths.DataDir, "Ozzyl-Print-Agent.new.exe");
        var updaterBat = Path.Combine(Path.GetTempPath(), "ozzyl-agent-selfupdate.bat");

        try
        {
            AgentLogger.Info($"Starting 1-click self-update from {serverUrl}/api/agent/download/exe ...");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(120));
            using var resp = await http.GetAsync($"{serverUrl}/api/agent/download/exe", HttpCompletionOption.ResponseHeadersRead, cts.Token);
            resp.EnsureSuccessStatusCode();

            await using (var fs = File.Create(newExe))
            {
                await resp.Content.CopyToAsync(fs, cts.Token);
            }

            var info = new FileInfo(newExe);
            if (info.Length < 50 * 1024)
            {
                File.Delete(newExe);
                return (false, $"ডাউনলোড করা ফাইলটি অসম্পূর্ণ ({info.Length} bytes)।");
            }

            var header = new byte[2];
            using (var fs = File.OpenRead(newExe))
            {
                var read = fs.Read(header, 0, 2);
                if (read < 2 || header[0] != 0x4D || header[1] != 0x5A)
                {
                    fs.Close();
                    File.Delete(newExe);
                    return (false, "ডাউনলোড করা ফাইলটি বৈধ Windows EXE নয়।");
                }
            }

            var pid = Environment.ProcessId;
            var bat = string.Join("\r\n", new[]
            {
                "@echo off",
                "timeout /t 2 /nobreak >nul",
                $"taskkill /F /PID {pid} >nul 2>&1",
                "taskkill /F /IM Ozzyl-Print-Agent.exe >nul 2>&1",
                "taskkill /F /IM Ozzyl-Print-Agent-v1.0.0.exe >nul 2>&1",
                "set tries=0",
                ":retry_move",
                "timeout /t 1 /nobreak >nul",
                $"move /Y \"{newExe}\" \"{targetExe}\" >nul 2>&1",
                "if errorlevel 1 (",
                "  set /a tries+=1",
                "  if %tries% lss 6 goto retry_move",
                ")",
                $"start \"\" \"{targetExe}\"",
                "del \"%~f0\""
            });

            File.WriteAllText(updaterBat, bat, System.Text.Encoding.ASCII);

            Process.Start(new ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = $"/c \"{updaterBat}\"",
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            });

            return (true, "");
        }
        catch (Exception ex)
        {
            AgentLogger.Error($"Self-update failed: {ex.Message}");
            try { if (File.Exists(newExe)) File.Delete(newExe); } catch { }
            return (false, ex.Message);
        }
    }
}
