using System.Runtime.InteropServices;

namespace WinDriver;

internal static class AppIcons
{
    const int Side = 32;
    static readonly Dictionary<string, string?> cache = new(StringComparer.OrdinalIgnoreCase);
    static readonly Queue<string> order = new();

    public static string? Read(string path)
    {
        if (string.IsNullOrEmpty(path)) return null;
        lock (cache)
        {
            if (cache.TryGetValue(path, out var saved)) return saved;
            var root = Path.GetPathRoot(path);
            // UNC와 매핑된 네트워크 드라이브에는 아이콘을 요청하지 않는다.
            var icon = root?.Length == 3 && root[1] == ':' && GetDriveType(root) is 2 or 3 or 6 ? Extract(path) : null;
            if (order.Count == 128) cache.Remove(order.Dequeue());
            order.Enqueue(path);
            return cache[path] = icon;
        }
    }

    static string? Extract(string path)
    {
        if (ExtractIconEx(path, 0, out var icon, IntPtr.Zero, 1) != 1 || icon == IntPtr.Zero) return null;
        try
        {
            var black = Render(icon, 0);
            var white = Render(icon, 255);
            return black == null || white == null ? null : Reduce(black, white);
        }
        finally { DestroyIcon(icon); }
    }

    // 투명 마스크만 쓰는 옛 아이콘도 읽게 검정·흰색 바탕의 합성 결과로 알파를 구한다.
    static byte[]? Render(IntPtr icon, byte background)
    {
        var dc = CreateCompatibleDC(IntPtr.Zero);
        if (dc == IntPtr.Zero) return null;
        IntPtr bitmap = IntPtr.Zero, previous = IntPtr.Zero;
        try
        {
            var info = new BitmapInfo { Size = 40, Width = Side, Height = -Side, Planes = 1, BitCount = 32 };
            bitmap = CreateDIBSection(dc, ref info, 0, out var bits, IntPtr.Zero, 0);
            if (bitmap == IntPtr.Zero || bits == IntPtr.Zero) return null;
            previous = SelectObject(dc, bitmap);
            if (previous == IntPtr.Zero) return null;
            var pixels = new byte[Side * Side * 4];
            Array.Fill(pixels, background);
            Marshal.Copy(pixels, 0, bits, pixels.Length);
            if (!DrawIconEx(dc, 0, 0, icon, Side, Side, 0, IntPtr.Zero, 3) || !GdiFlush()) return null;
            Marshal.Copy(bits, pixels, 0, pixels.Length);
            return pixels;
        }
        finally
        {
            if (previous != IntPtr.Zero) SelectObject(dc, previous);
            if (bitmap != IntPtr.Zero) DeleteObject(bitmap);
            DeleteDC(dc);
        }
    }

    static string Reduce(byte[] black, byte[] white)
    {
        var rgba = new byte[8 * 8 * 4];
        const int block = Side / 8, area = block * block;
        for (int y = 0; y < 8; y++)
        for (int x = 0; x < 8; x++)
        {
            int red = 0, green = 0, blue = 0, alpha = 0;
            for (int dy = 0; dy < block; dy++)
            for (int dx = 0; dx < block; dx++)
            {
                int i = 4 * ((y * block + dy) * Side + x * block + dx);
                blue += black[i]; green += black[i + 1]; red += black[i + 2];
                alpha += Math.Clamp(255 - white[i] + black[i], 0, 255);
            }
            int offset = 4 * (y * 8 + x);
            if (alpha == 0) continue;
            rgba[offset] = Straight(red, alpha);
            rgba[offset + 1] = Straight(green, alpha);
            rgba[offset + 2] = Straight(blue, alpha);
            rgba[offset + 3] = (byte)((alpha + area / 2) / area);
        }
        return Convert.ToHexString(rgba);
    }

    static byte Straight(int sum, int alpha) => (byte)Math.Min(255, (sum * 255 + alpha / 2) / alpha);

    [StructLayout(LayoutKind.Sequential)]
    struct BitmapInfo
    {
        public uint Size;
        public int Width, Height;
        public ushort Planes, BitCount;
        public uint Compression, ImageSize;
        public int XPixelsPerMeter, YPixelsPerMeter;
        public uint ColorsUsed, ColorsImportant, Color;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern uint GetDriveType(string root);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern uint ExtractIconEx(string path, int index, out IntPtr large, IntPtr small, uint count);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr icon);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr icon, int cx, int cy, uint frame, IntPtr brush, uint flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr original);
    [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BitmapInfo info, uint usage, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool GdiFlush();
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
}
