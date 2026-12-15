using System.Buffers.Binary;
using System.IO.Compression;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using WinDriver;

// win-driver 시작점. 쓰는 법: WinDriver [--check-fixtures <protocol/fixtures/win 폴더>]
// pipe cubespace-win(-태그)을 열고 core가 붙기를 기다린다. 메시지는 JSON 한 줄씩(protocol/src/win.ts).

const int Version = 1;
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);

if (args.Length == 2 && args[0] == "--check-fixtures") return CheckFixtures(args[1]);

var tag = Environment.GetEnvironmentVariable("CUBESPACE_PIPE_TAG");
var name = "cubespace-win" + (string.IsNullOrEmpty(tag) ? "" : $"-{tag}");
NamedPipeServerStream pipe;
try
{
    // 한 개만 받는다. 이미 다른 win-driver가 열고 있으면 끝낸다
    pipe = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
}
catch (IOException)
{
    Console.Error.WriteLine($"[win] 이미 실행 중: {name}");
    return 0;
}

StreamWriter? writer = null;
var writeLock = new object();

void Send(string type, object? payload, string? id = null)
{
    var e = new JsonObject { ["v"] = Version, ["type"] = type };
    if (id != null) e["id"] = id;
    e["ts"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    e["payload"] = JsonSerializer.SerializeToNode(payload, json);
    lock (writeLock)
    {
        try { writer?.Write(e.ToJsonString() + "\n"); writer?.Flush(); }
        catch (IOException) { } // 끊김은 읽는 쪽에서 처리한다
    }
}

object? Handle(string type, JsonNode payload)
{
    switch (type)
    {
        case "ping": return null;
        case "listWindows":
            // monitor가 없으면(옛 core) 주 모니터 기준
            var list = Windows.List((int?)payload["monitor"] ?? 0);
            Watcher.Know(list);
            return list;
        case "listMonitors": return Windows.Monitors();
        case "cancelPlacement": return null; // Windows 배치는 지연 보정이 없다
        case "applyLayout":
            return Layout.Apply((int)payload["monitor"]!, payload["items"].Deserialize<List<LayoutItem>>(json)!,
                payload["raise"]?.Deserialize<string[]>(json));
        case "command":
            Layout.Command((string)payload["hwnd"]!, (string)payload["cmd"]!, (int)payload["monitor"]!);
            return null;
        case "launch":
            Layout.Launch((string)payload["exe"]!, payload["args"].Deserialize<string[]>(json) ?? []);
            return null;
        case "appIcon":
            // 숫자가 아니거나 사라진 창, 관리자 권한 창(경로 "")은 null
            var target = Windows.Parse((string?)payload["hwnd"] ?? "");
            return target == IntPtr.Zero ? null : AppIcons.Large(Windows.IconPath(target))?.Png;
        default: throw new InvalidOperationException($"모르는 요청: {type}");
    }
}

// core와 주고받는 스레드. 끊기면 다음 core를 기다린다
new Thread(() =>
{
    var utf8 = new UTF8Encoding(false);
    while (true)
    {
        pipe.WaitForConnection();
        var reader = new StreamReader(pipe, utf8, false, 4096, leaveOpen: true);
        lock (writeLock) writer = new StreamWriter(pipe, utf8, 4096, leaveOpen: true);
        Send("hello", new { role = "win" });
        try
        {
            string? line;
            while ((line = reader.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                JsonNode e;
                try { e = JsonNode.Parse(line)!; } catch (JsonException) { continue; } // 틀린 줄은 버린다
                if ((int?)e["v"] != Version) break; // 규약 버전이 다르면 끊는다
                var id = (string?)e["id"];
                try { Send("result", new { ok = true, value = Handle((string)e["type"]!, e["payload"] ?? new JsonObject()) }, id); }
                catch (Exception ex) { Send("result", new { ok = false, error = ex.Message }, id); }
            }
        }
        catch (IOException) { }
        lock (writeLock) writer = null;
        if (pipe.IsConnected) pipe.Disconnect();
    }
}) { IsBackground = true }.Start();

// 이 스레드는 창 열림 · 닫힘 알림을 받는다(메시지 루프)
Watcher.Run(w => Send("windowOpened", w), hwnd => Send("windowClosed", new { hwnd }));
return 0;

// 견본(protocol/fixtures/win)을 우리 형식으로 읽을 수 있는지 확인한다
int CheckFixtures(string dir)
{
    int bad = 0;
    // Windows 기본 아이콘을 실제로 읽어, 추출이나 알파 처리가 실패해 빈 그림이 되는 경우도 잡는다.
    var systemIcon = AppIcons.Read(Path.Combine(Environment.SystemDirectory, "shell32.dll"));
    if (systemIcon?.Length != 512 || !systemIcon.All(Uri.IsHexDigit) ||
        Convert.FromHexString(systemIcon).Where((_, i) => i % 4 == 3).All(alpha => alpha == 0) ||
        AppIcons.Read("") != null)
    {
        Console.WriteLine("FAIL OS 아이콘 읽기");
        bad++;
    }
    // 창 고르기 칸용 큰 아이콘. 32px를 키운 것이 아니라 48px 이상 원본에서 뽑은 128px PNG여야 한다.
    var largeIcon = AppIcons.Large(Path.Combine(Environment.SystemDirectory, "shell32.dll"));
    var emptyIcon = AppIcons.Large("");
    if (largeIcon == null || largeIcon.Value.Source < 48 || !IsIconPng(largeIcon.Value.Png) || emptyIcon != null)
    {
        // 어느 단계에서 틀렸는지 CI 로그로 알 수 있게 남긴다
        Console.WriteLine($"FAIL OS 큰 아이콘 읽기 (null={largeIcon == null}, source={largeIcon?.Source}, emptyNull={emptyIcon == null})");
        bad++;
    }
    foreach (var f in Directory.GetFiles(dir, "*.json").Order())
    {
        try
        {
            var e = JsonNode.Parse(File.ReadAllText(f))!;
            if ((int?)e["v"] != Version) throw new InvalidDataException("v");
            var p = e["payload"] ?? throw new InvalidDataException("payload 없음");
            var v = p["value"];
            _ = (string)e["type"]! switch
            {
                "cancelPlacement" => p["hwnds"].Deserialize<string[]>(json)!.Length,
                "applyLayout" => p["items"].Deserialize<List<LayoutItem>>(json)!.Count + (int)p["monitor"]!,
                "command" => ((string)p["hwnd"]! + (string)p["cmd"]! + (int)p["monitor"]!).Length,
                "launch" => ((string)p["exe"]!).Length + p["args"].Deserialize<string[]>(json)!.Length,
                "appIcon" => ((string)p["hwnd"]!).Length,
                "listWindows" => (int)p["monitor"]!,
                "listMonitors" => 0,
                "windowOpened" => CheckWindow(p),
                "windowClosed" => ((string)p["hwnd"]!).Length,
                "attention" => p["apps"]!.AsArray().Sum(a => ((string)a!["exe"]!).Length + (int)a["badge"]!),
                "banner" => ((string)p["exe"]!).Length,
                "result" when (bool)p["ok"]! == false => ((string)p["error"]!).Length,
                "result" when f.Contains("appIcon") => ((string?)v)?.Length ?? 0,
                "result" when f.Contains("listWindows") => v!.AsArray().Sum(w => CheckWindow(w!)),
                "result" when f.Contains("listMonitors") => v.Deserialize<List<MonitorInfo>>(json)!.Count,
                "result" when f.Contains("applyLayout") => v.Deserialize<List<ItemResult>>(json)!.Count,
                var t => throw new InvalidDataException($"모르는 type: {t}"),
            };
            Console.WriteLine($"ok   {Path.GetFileName(f)}");
        }
        catch (Exception ex)
        {
            bad++;
            Console.WriteLine($"FAIL {Path.GetFileName(f)}: {ex.Message}");
        }
    }
    return bad == 0 ? 0 : 1;

    // AppIcons.Png가 쓰는 모양(서명, IHDR, IDAT 하나, IEND)을 풀어 128×128이고 알파가 모두 0은 아닌지 본다
    bool IsIconPng(string base64)
    {
        var png = Convert.FromBase64String(base64);
        if (png.Length < 41 || !png.Take(8).SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }) ||
            BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16)) != 128 || BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(20)) != 128)
            return false;
        int length = BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(33));
        if (length <= 0 || 41 + length > png.Length) return false;
        using var z = new ZLibStream(new MemoryStream(png, 41, length), CompressionMode.Decompress);
        using var rows = new MemoryStream();
        z.CopyTo(rows);
        var raw = rows.ToArray();
        // 줄마다 필터 1바이트 + RGBA 128개. 알파는 줄 안 4, 8, … 번째
        return raw.Length == 128 * 513 && raw.Where((a, i) => i % 513 != 0 && i % 513 % 4 == 0 && a != 0).Any();
    }

    int CheckWindow(JsonNode raw)
    {
        var w = raw.Deserialize<WinInfo>(json)!;
        if (w.IconRgba != (string?)raw["iconRgba"] ||
            (w.IconRgba != null && (w.IconRgba.Length != 512 || !w.IconRgba.All(Uri.IsHexDigit))))
            throw new InvalidDataException("iconRgba");
        return w.Hwnd.Length;
    }
}
