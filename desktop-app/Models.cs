using System.Text.Json.Serialization;

namespace OzzylPrintingDesktop;

internal sealed class AgentConfig
{
    [JsonPropertyName("serverUrl")]
    public string ServerUrl { get; set; } = AppPaths.DefaultServerUrl;

    [JsonPropertyName("computerId")]
    public string ComputerId { get; set; } = "";

    [JsonPropertyName("shopId")]
    public string ShopId { get; set; } = "";

    [JsonPropertyName("hostname")]
    public string Hostname { get; set; } = Environment.MachineName;

    [JsonPropertyName("agentToken")]
    public string AgentToken { get; set; } = "";
}

internal sealed class PrinterInfo
{
    [JsonPropertyName("Name")]
    public string Name { get; set; } = "";

    [JsonPropertyName("DriverName")]
    public string DriverName { get; set; } = "";

    [JsonPropertyName("PortName")]
    public string PortName { get; set; } = "";

    [JsonPropertyName("PrinterStatus")]
    public string PrinterStatus { get; set; } = "Normal";

    [JsonPropertyName("Color")]
    public bool Color { get; set; }

    [JsonPropertyName("Duplex")]
    public bool Duplex { get; set; }

    [JsonPropertyName("PaperSizes")]
    public List<string> PaperSizes { get; set; } = new();
}

internal sealed class PairRequest
{
    [JsonPropertyName("code")]
    public string Code { get; set; } = "";

    [JsonPropertyName("hostname")]
    public string Hostname { get; set; } = Environment.MachineName;

    [JsonPropertyName("osVersion")]
    public string OsVersion { get; set; } = "Windows 10/11 64-bit";

    [JsonPropertyName("agentVersion")]
    public string AgentVersion { get; set; } = AppPaths.AgentVersion;

    [JsonPropertyName("printers")]
    public List<PrinterInfo> Printers { get; set; } = new();
}

internal sealed class PairComputerInfo
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("shopId")]
    public string ShopId { get; set; } = "";

    [JsonPropertyName("hostname")]
    public string Hostname { get; set; } = "";
}

internal sealed class PairResponse
{
    [JsonPropertyName("computer")]
    public PairComputerInfo? Computer { get; set; }

    [JsonPropertyName("agentToken")]
    public string AgentToken { get; set; } = "";
}

internal sealed class HeartbeatRequest
{
    [JsonPropertyName("computerId")]
    public string ComputerId { get; set; } = "";

    [JsonPropertyName("agentVersion")]
    public string AgentVersion { get; set; } = AppPaths.AgentVersion;

    [JsonPropertyName("printers")]
    public List<PrinterInfo> Printers { get; set; } = new();
}

internal sealed class PrintJob
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "";

    [JsonPropertyName("tokenNumber")]
    public int TokenNumber { get; set; }

    [JsonPropertyName("printerName")]
    public string? PrinterName { get; set; }

    [JsonPropertyName("fileName")]
    public string FileName { get; set; } = "document.pdf";

    [JsonPropertyName("fileSha256")]
    public string? FileSha256 { get; set; }

    [JsonPropertyName("fileAvailable")]
    public bool? FileAvailable { get; set; }

    [JsonPropertyName("copies")]
    public int Copies { get; set; } = 1;

    [JsonPropertyName("paperSize")]
    public string? PaperSize { get; set; }

    [JsonPropertyName("printSide")]
    public string? PrintSide { get; set; }

    [JsonPropertyName("colorMode")]
    public string? ColorMode { get; set; }

    [JsonPropertyName("pageRange")]
    public string? PageRange { get; set; }
}

internal sealed class JobsResponse
{
    [JsonPropertyName("jobs")]
    public List<PrintJob>? Jobs { get; set; }
}

internal sealed class JobStatusRequest
{
    [JsonPropertyName("computerId")]
    public string ComputerId { get; set; } = "";

    [JsonPropertyName("status")]
    public string Status { get; set; } = "";

    [JsonPropertyName("errorMessage")]
    public string? ErrorMessage { get; set; }
}

internal enum ConnectionState
{
    Unpaired,
    Connecting,
    Online,
    Printing,
    Offline,
    Locked
}

internal sealed record AgentStatusSnapshot(
    ConnectionState State,
    string StatusText,
    string TrayTooltip,
    string LastPrintText,
    string Hostname,
    int PrinterCount,
    bool HasSumatra,
    bool IsPaired
);
