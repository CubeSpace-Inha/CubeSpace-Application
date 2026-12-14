using System.Buffers.Binary;
using System.IO.Compression;
using System.Runtime.InteropServices;

namespace WinDriver;

internal static class AppIcons
{
    const int Side = 32;
    static readonly Dictionary<string, string?> cache = new(StringComparer.OrdinalIgnoreCase);
    static readonly Queue<string> order = new();
    // 창 고르기 칸에 그릴 큰 아이콘(PNG base64, 뽑은 원본 한 변 px). 8×8과 따로 기억한다
    const int Big = 128;
    static readonly Dictionary<string, (string Png, int Source)?> bigCache = new(StringComparer.OrdinalIgnoreCase);
    static readonly Queue<string> bigOrder = new();

    public static string? Read(string path)
    {
        if (string.IsNullOrEmpty(path)) return null;
        lock (cache)
        {
            if (cache.TryGetValue(path, out var saved)) return saved;
            var icon = Local(path) ? Extract(path) : null;
            if (order.Count == 128) cache.Remove(order.Dequeue());
            order.Enqueue(path);
            return cache[path] = icon;
        }
    }

    internal static (string Png, int Source)? Large(string path)
    {
        if (string.IsNullOrEmpty(path)) return null;
        lock (bigCache)
        {
            if (bigCache.TryGetValue(path, out var saved)) return saved;
            var icon = Local(path) ? ExtractLarge(path) : null;
            if (bigOrder.Count == 128) bigCache.Remove(bigOrder.Dequeue());
            bigOrder.Enqueue(path);
            return bigCache[path] = icon;
        }
    }

    static bool Local(string path)
    {
        var root = Path.GetPathRoot(path);
        // UNC와 매핑된 네트워크 드라이브에는 아이콘을 요청하지 않는다.
        return root?.Length == 3 && root[1] == ':' && GetDriveType(root) is 2 or 3 or 6;
    }

    static string? Extract(string path)
    {
        if (ExtractIconEx(path, 0, out var icon, IntPtr.Zero, 1) != 1 || icon == IntPtr.Zero) return null;
        try
        {
            var black = Render(icon, 0, Side);
            var white = Render(icon, 255, Side);
            return black == null || white == null ? null : Convert.ToHexString(Reduce(black, white, Side, 8));
        }
        finally { DestroyIcon(icon); }
    }

    // 가장 큰 원본 그림을 뽑는다. 큰 그림이 있는데 32px를 키워 쓰지 않게, 원본 크기 그대로 요청한다.
    static (string Png, int Source)? ExtractLarge(string path)
    {
        int source = LargestSide(path);
        if (source == 0) return null;
        if (PrivateExtractIcons(path, 0, source, source, out var icon, IntPtr.Zero, 1, 0) != 1 || icon == IntPtr.Zero) return null;
        try
        {
            // 256은 그대로 그려 2×2씩 평균 내고, 그보다 작으면 DrawIconEx가 128로 맞춘다
            int side = source >= 256 ? 256 : Big;
            var black = Render(icon, 0, side);
            var white = Render(icon, 255, side);
            if (black == null || white == null) return null;
            return (Png(Reduce(black, white, side, Big), Big), source);
        }
        finally { DestroyIcon(icon); }
    }

    // 0번 아이콘 묶음(ExtractIcon의 0번과 같은 첫 RT_GROUP_ICON)에 든 가장 큰 그림의 한 변. 못 읽으면 0.
    // Win10 1903+ 시스템 파일(shell32, explorer 등)은 아이콘을 SystemResources\<이름>.mun에 두므로 거기서도 찾는다
    static int LargestSide(string path)
    {
        int side = GroupSide(path);
        if (side != 0) return side;
        var name = Path.GetFileName(path) + ".mun";
        var beside = Path.Combine(Path.GetDirectoryName(path) ?? "", "SystemResources", name);
        var windows = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "SystemResources", name);
        foreach (var mun in new[] { beside, windows }.Distinct(StringComparer.OrdinalIgnoreCase))
            if (File.Exists(mun) && (side = GroupSide(mun)) != 0) return side;
        return 0;
    }

    static int GroupSide(string path)
    {
        var module = LoadLibraryEx(path, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE | LOAD_LIBRARY_AS_IMAGE_RESOURCE);
        if (module == IntPtr.Zero) return 0;
        try
        {
            int largest = 0;
            EnumResourceNames(module, RT_GROUP_ICON, (m, _, name, _) =>
            {
                var found = FindResource(m, name, RT_GROUP_ICON);
                var data = found == IntPtr.Zero ? IntPtr.Zero : LockResource(LoadResource(m, found));
                if (data == IntPtr.Zero) return false;
                // GRPICONDIR(6바이트: 예약, 종류, 개수) 뒤에 14바이트 항목. 너비 0은 256
                int size = (int)SizeofResource(m, found);
                int count = size >= 6 ? (ushort)Marshal.ReadInt16(data, 4) : 0;
                for (int i = 0; i < count && 6 + 14 * (i + 1) <= size; i++)
                {
                    int width = Marshal.ReadByte(data, 6 + 14 * i);
                    largest = Math.Max(largest, width == 0 ? 256 : width);
                }
                return false; // 첫 묶음만 본다
            }, IntPtr.Zero);
            return largest;
        }
        finally { FreeLibrary(module); }
    }

    // 투명 마스크만 쓰는 옛 아이콘도 읽게 검정·흰색 바탕의 합성 결과로 알파를 구한다.
    static byte[]? Render(IntPtr icon, byte background, int side)
    {
        var dc = CreateCompatibleDC(IntPtr.Zero);
        if (dc == IntPtr.Zero) return null;
        IntPtr bitmap = IntPtr.Zero, previous = IntPtr.Zero;
        try
        {
            var info = new BitmapInfo { Size = 40, Width = side, Height = -side, Planes = 1, BitCount = 32 };
            bitmap = CreateDIBSection(dc, ref info, 0, out var bits, IntPtr.Zero, 0);
            if (bitmap == IntPtr.Zero || bits == IntPtr.Zero) return null;
            previous = SelectObject(dc, bitmap);
            if (previous == IntPtr.Zero) return null;
            var pixels = new byte[side * side * 4];
            Array.Fill(pixels, background);
            Marshal.Copy(pixels, 0, bits, pixels.Length);
            if (!DrawIconEx(dc, 0, 0, icon, side, side, 0, IntPtr.Zero, 3) || !GdiFlush()) return null;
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

    // side×side 그림을 to×to RGBA(곧은 알파)로. 칸 하나는 block×block 평균
    static byte[] Reduce(byte[] black, byte[] white, int side, int to)
    {
        var rgba = new byte[to * to * 4];
        int block = side / to, area = block * block;
        for (int y = 0; y < to; y++)
        for (int x = 0; x < to; x++)
        {
            int red = 0, green = 0, blue = 0, alpha = 0;
            for (int dy = 0; dy < block; dy++)
            for (int dx = 0; dx < block; dx++)
            {
                int i = 4 * ((y * block + dy) * side + x * block + dx);
                blue += black[i]; green += black[i + 1]; red += black[i + 2];
                alpha += Math.Clamp(255 - white[i] + black[i], 0, 255);
            }
            int offset = 4 * (y * to + x);
            if (alpha == 0) continue;
            rgba[offset] = Straight(red, alpha);
            rgba[offset + 1] = Straight(green, alpha);
            rgba[offset + 2] = Straight(blue, alpha);
            rgba[offset + 3] = (byte)((alpha + area / 2) / area);
        }
        return rgba;
    }

    static byte Straight(int sum, int alpha) => (byte)Math.Min(255, (sum * 255 + alpha / 2) / alpha);

    // RGBA를 PNG로(8비트 RGBA, 줄마다 필터 0, IDAT 하나). System.Drawing 없이 쓰려고 직접 만든다
    static string Png(byte[] rgba, int side)
    {
        int stride = side * 4;
        var raw = new byte[side * (stride + 1)];
        for (int y = 0; y < side; y++) Buffer.BlockCopy(rgba, y * stride, raw, y * (stride + 1) + 1, stride);
        using var zipped = new MemoryStream();
        using (var z = new ZLibStream(zipped, CompressionLevel.Optimal, leaveOpen: true)) z.Write(raw, 0, raw.Length);
        var header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(0), side);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), side);
        header[8] = 8; // 비트 깊이
        header[9] = 6; // RGBA
        using var png = new MemoryStream();
        png.Write(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }, 0, 8);
        Chunk(png, "IHDR", header);
        Chunk(png, "IDAT", zipped.ToArray());
        Chunk(png, "IEND", Array.Empty<byte>());
        return Convert.ToBase64String(png.ToArray());
    }

    static void Chunk(MemoryStream png, string type, byte[] data)
    {
        var head = new byte[8];
        BinaryPrimitives.WriteInt32BigEndian(head.AsSpan(0), data.Length);
        for (int i = 0; i < 4; i++) head[4 + i] = (byte)type[i];
        var tail = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(tail.AsSpan(0), ~Crc(Crc(0xFFFFFFFFu, head, 4), data, 0));
        png.Write(head, 0, 8);
        png.Write(data, 0, data.Length);
        png.Write(tail, 0, 4);
    }

    static readonly uint[] crcTable = Enumerable.Range(0, 256).Select(n =>
    {
        uint c = (uint)n;
        for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        return c;
    }).ToArray();

    static uint Crc(uint crc, byte[] bytes, int start)
    {
        for (int i = start; i < bytes.Length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >> 8);
        return crc;
    }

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

    delegate bool EnumResNameProc(IntPtr module, IntPtr type, IntPtr name, IntPtr param);
    const uint LOAD_LIBRARY_AS_DATAFILE = 0x2, LOAD_LIBRARY_AS_IMAGE_RESOURCE = 0x20;
    static readonly IntPtr RT_GROUP_ICON = new(14);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern uint GetDriveType(string root);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "LoadLibraryExW", SetLastError = true)]
    static extern IntPtr LoadLibraryEx(string path, IntPtr file, uint flags);
    [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr module);
    [DllImport("kernel32.dll", EntryPoint = "EnumResourceNamesW")]
    static extern bool EnumResourceNames(IntPtr module, IntPtr type, EnumResNameProc fn, IntPtr param);
    [DllImport("kernel32.dll", EntryPoint = "FindResourceW")] static extern IntPtr FindResource(IntPtr module, IntPtr name, IntPtr type);
    [DllImport("kernel32.dll")] static extern IntPtr LoadResource(IntPtr module, IntPtr resource);
    [DllImport("kernel32.dll")] static extern IntPtr LockResource(IntPtr data);
    [DllImport("kernel32.dll")] static extern uint SizeofResource(IntPtr module, IntPtr resource);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "PrivateExtractIconsW")]
    static extern uint PrivateExtractIcons(string path, int index, int cx, int cy, out IntPtr icon, IntPtr ids, uint count, uint flags);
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
