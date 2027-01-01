using System.Drawing.Printing;
using System.Management;

namespace OzzylPrintingDesktop;

internal static class PrinterScanner
{
    private static readonly string[] ExcludedPatterns =
    {
        "Microsoft Print to PDF",
        "Microsoft XPS",
        "OneNote",
        "Fax",
        "Adobe PDF",
        "Foxit",
        "CutePDF",
        "PrimoPDF",
        "PDFCreator",
        "POS-",
        "Thermal",
        "Receipt",
        "Barcode",
        "Zebra"
    };

    public static string GetOsCaption()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher("SELECT Caption FROM Win32_OperatingSystem");
            foreach (var obj in searcher.Get())
            {
                var caption = obj["Caption"]?.ToString()?.Trim();
                if (!string.IsNullOrWhiteSpace(caption))
                    return caption;
            }
        }
        catch { }

        return $"Windows {Environment.OSVersion.Version}";
    }

    public static List<PrinterInfo> ScanPrinters()
    {
        var result = new List<PrinterInfo>();

        try
        {
            using var searcher = new ManagementObjectSearcher(
                "SELECT Name, DriverName, PortName, PrinterStatus, WorkOffline FROM Win32_Printer");

            foreach (var obj in searcher.Get())
            {
                var name = obj["Name"]?.ToString()?.Trim() ?? "";
                var driver = obj["DriverName"]?.ToString()?.Trim() ?? "";
                var port = obj["PortName"]?.ToString()?.Trim() ?? "";
                if (string.IsNullOrWhiteSpace(name)) continue;
                if (IsExcluded(name, driver)) continue;

                var workOffline = obj["WorkOffline"] is bool b && b;
                var statusCode = obj["PrinterStatus"]?.ToString() ?? "3";
                var statusText = workOffline ? "Offline" : MapWmiStatus(statusCode);

                var (color, duplex, paperSizes) = InspectDriverCapabilities(name);

                result.Add(new PrinterInfo
                {
                    Name = name,
                    DriverName = driver,
                    PortName = port,
                    PrinterStatus = statusText,
                    Color = color,
                    Duplex = duplex,
                    PaperSizes = paperSizes
                });
            }

            return result;
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"WMI printer scan failed, falling back to PrinterSettings: {ex.Message}");
        }

        try
        {
            foreach (string name in PrinterSettings.InstalledPrinters)
            {
                if (string.IsNullOrWhiteSpace(name) || IsExcluded(name, "")) continue;
                var (color, duplex, paperSizes) = InspectDriverCapabilities(name);
                result.Add(new PrinterInfo
                {
                    Name = name,
                    DriverName = "",
                    PortName = "",
                    PrinterStatus = "Normal",
                    Color = color,
                    Duplex = duplex,
                    PaperSizes = paperSizes
                });
            }
        }
        catch (Exception ex)
        {
            AgentLogger.Warn($"Fallback printer scan failed: {ex.Message}");
        }

        return result;
    }

    private static bool IsExcluded(string name, string driver)
    {
        foreach (var pattern in ExcludedPatterns)
        {
            if (name.Contains(pattern, StringComparison.OrdinalIgnoreCase) ||
                driver.Contains(pattern, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static string MapWmiStatus(string code) => code switch
    {
        "1" => "Other",
        "2" => "Unknown",
        "3" => "Normal",
        "4" => "Printing",
        "5" => "Warmup",
        "6" => "Stopped",
        "7" => "Offline",
        _ => "Normal"
    };

    private static (bool color, bool duplex, List<string> paperSizes) InspectDriverCapabilities(string printerName)
    {
        var sizes = new List<string>();
        bool color = false;
        bool duplex = false;

        try
        {
            var ps = new PrinterSettings { PrinterName = printerName };
            if (ps.IsValid)
            {
                color = ps.SupportsColor;
                duplex = ps.CanDuplex;
                foreach (PaperSize sz in ps.PaperSizes)
                {
                    var label = $"{sz.PaperName} {sz.Kind}".Trim();
                    if (!string.IsNullOrWhiteSpace(label) && !sizes.Contains(label, StringComparer.OrdinalIgnoreCase))
                    {
                        sizes.Add(label);
                    }
                }
            }
        }
        catch { }

        if (sizes.Count == 0)
        {
            sizes.AddRange(new[] { "A4", "A5", "Legal", "Letter" });
        }

        return (color, duplex, sizes);
    }
}
