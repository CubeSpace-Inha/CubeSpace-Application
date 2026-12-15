using System.Text;
using System.Text.Json.Serialization;
using static WinDriver.Native;

namespace WinDriver;

public sealed record WinInfo(string Hwnd, string Exe, string Title, bool Minimized, bool Elevated, bool Top, double[] Rect, int Z,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? IconRgba = null);
public sealed record MonitorInfo(int No, bool Primary, int[] Work);

// 창 · 모니터 목록. 사용자가 옮길 만한 창만 고른다.
internal static class Windows
{
    // 보이고, 제목이 있고, 자식 창 · 툴윈도우(트레이 팝업 등) · 딸린 창 · 숨겨진(cloaked) UWP 창이 아닌 것
    public static bool IsUserWindow(IntPtr hwnd)
    {
        // 창 감시는 자식 창 알림도 받는다(Chromium의 "Chrome Legacy Window" 등)
        if ((GetWindowLong(hwnd, GWL_STYLE) & WS_CHILD) != 0) return false;
        if (!IsWindowVisible(hwnd) || GetWindowTextLength(hwnd) == 0) return false;
        if ((GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return false;
        if (GetWindow(hwnd, GW_OWNER) != IntPtr.Zero) return false;
        return DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out int cloaked, sizeof(int)) != 0 || cloaked == 0;
    }

    // monitor = 고른 모니터 번호(Monitors()와 같은 번호). rect는 그 작업 영역 기준이라 다른 모니터의 창은 0~1을 벗어난다.
    // 0이나 없는 번호면 주 모니터
    public static List<WinInfo> List(int monitor = 0)
    {
        var list = new List<WinInfo>();
        var work = WorkOf(monitor);
        // EnumWindows는 앞에서부터 준다 → 사용자 창만 센 순번이 z
        EnumWindows((hwnd, _) =>
        {
            if (IsUserWindow(hwnd)) list.Add(Info(hwnd, work, list.Count));
            return true;
        }, IntPtr.Zero);
        return list;
    }

    // 창 하나만 볼 때(열림 알림)는 맨 앞(z 0)으로 친다. 다음 목록 읽기가 바로잡는다
    public static WinInfo Info(IntPtr hwnd) => Info(hwnd, PrimaryWork(), 0);

    public static WinInfo Info(IntPtr hwnd, RECT work, int z)
    {
        var path = ExePath(hwnd);
        var exe = Path.GetFileName(path).ToLowerInvariant();
        bool top = (GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0;
        // 프로세스를 못 열면(exe가 "") 관리자 권한 창으로 본다
        return new(hwnd.ToInt64().ToString(), exe, Title(hwnd), IsIconic(hwnd), exe == "", top, NormRect(hwnd, work), z, AppIcons.Read(path));
    }

    // 주 모니터 작업 영역. 못 찾으면 0 크기라 NormRect가 0~1 전체로 돌려준다
    static RECT PrimaryWork()
    {
        RECT work = default;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr _, ref RECT _, IntPtr _) =>
        {
            var info = new MONITORINFO { cbSize = System.Runtime.InteropServices.Marshal.SizeOf<MONITORINFO>() };
            if (!GetMonitorInfo(m, ref info) || (info.dwFlags & MONITORINFOF_PRIMARY) == 0) return true;
            work = info.rcWork;
            return false;
        }, IntPtr.Zero);
        return work;
    }

    // 번호로 고른 모니터의 작업 영역(Layout.Work와 같은 고르기). 그 번호가 없으면 주 모니터
    static RECT WorkOf(int monitor)
    {
        var m = Monitors().FirstOrDefault(x => x.No == monitor);
        if (m == null) return PrimaryWork();
        return new RECT { Left = m.Work[0], Top = m.Work[1], Right = m.Work[0] + m.Work[2], Bottom = m.Work[1] + m.Work[3] };
    }

    // 보이는 테두리(DWM 확장 테두리, 그림자 제외)를 작업 영역 기준 0~1로. 화면 밖이면 범위를 넘는다
    static double[] NormRect(IntPtr hwnd, RECT work)
    {
        int w = work.Right - work.Left, h = work.Bottom - work.Top;
        if (w <= 0 || h <= 0) return [0, 0, 1, 1];
        if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out RECT r, System.Runtime.InteropServices.Marshal.SizeOf<RECT>()) != 0
            && !GetWindowRect(hwnd, out r)) return [0, 0, 1, 1];
        return [(double)(r.Left - work.Left) / w, (double)(r.Top - work.Top) / h,
                (double)(r.Right - work.Left) / w, (double)(r.Bottom - work.Top) / h];
    }

    public static string Title(IntPtr hwnd)
    {
        int len = GetWindowTextLength(hwnd);
        var sb = new StringBuilder(len + 1);
        GetWindowText(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    // appIcon에 쓸 exe 경로. UWP 창 틀(ApplicationFrameHost)이면 틀이 아니라 프로세스가 다른 자식 창(실제 앱)의 exe. 못 찾으면 ""
    public static string IconPath(IntPtr hwnd)
    {
        var path = ExePath(hwnd);
        if (!Path.GetFileName(path).Equals("applicationframehost.exe", StringComparison.OrdinalIgnoreCase)) return path;
        GetWindowThreadProcessId(hwnd, out uint frame);
        var app = IntPtr.Zero;
        EnumChildWindows(hwnd, (child, _) =>
        {
            GetWindowThreadProcessId(child, out uint pid);
            if (pid == frame) return true;
            app = child;
            return false;
        }, IntPtr.Zero);
        return app == IntPtr.Zero ? "" : ExePath(app);
    }

    // 경로는 이 프로세스 안에서만 아이콘을 찾는 데 쓴다. 관리자 권한 등으로 못 읽으면 ""
    static string ExePath(IntPtr hwnd)
    {
        GetWindowThreadProcessId(hwnd, out uint pid);
        var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (h == IntPtr.Zero) return "";
        try
        {
            var sb = new StringBuilder(1024);
            int size = sb.Capacity;
            return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : "";
        }
        finally { CloseHandle(h); }
    }

    // 번호는 왼쪽 → 오른쪽, 위 → 아래 순으로 1부터
    public static List<MonitorInfo> Monitors()
    {
        var found = new List<(RECT work, bool primary)>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr _, ref RECT _, IntPtr _) =>
        {
            var info = new MONITORINFO { cbSize = System.Runtime.InteropServices.Marshal.SizeOf<MONITORINFO>() };
            if (GetMonitorInfo(m, ref info)) found.Add((info.rcWork, (info.dwFlags & MONITORINFOF_PRIMARY) != 0));
            return true;
        }, IntPtr.Zero);
        return found
            .OrderBy(f => f.work.Left).ThenBy(f => f.work.Top)
            .Select((f, i) => new MonitorInfo(i + 1, f.primary,
                [f.work.Left, f.work.Top, f.work.Right - f.work.Left, f.work.Bottom - f.work.Top]))
            .ToList();
    }

    public static IntPtr Parse(string hwnd) => long.TryParse(hwnd, out var v) ? new IntPtr(v) : IntPtr.Zero;
}
