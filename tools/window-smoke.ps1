param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [string]$Arguments = "",
    [string]$WindowTitle = "",
    [string]$Out = "window-smoke.png",
    [string]$SecondOut = "window-smoke-2.png",
    [string]$StatusFile = "",
    [int]$TimeoutSeconds = 90,
    [switch]$DialogSequence,
    [switch]$SelfTest,
    [string]$SelfTestArguments = "--self-test",
    [switch]$KeepRunning
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class SmokeWin {
    public delegate bool EnumProc(IntPtr hwnd, IntPtr lparam);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lparam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int count);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int count);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lparam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);

    public static IntPtr FindButton(IntPtr parent, string label) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(parent, (hwnd, lparam) => {
            var text = new StringBuilder(128);
            GetWindowText(hwnd, text, text.Capacity);
            if (text.ToString() == label) { found = hwnd; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    public static List<IntPtr> Windows() {
        var list = new List<IntPtr>();
        EnumWindows((hwnd, lparam) => { list.Add(hwnd); return true; }, IntPtr.Zero);
        return list;
    }
}
"@

$script:WindowInfo = $null
$script:SecondWindow = $null

function Stop-Tree([int]$ProcessId) {
    if ($ProcessId -le 0) { return }
    & taskkill.exe /T /F /PID $ProcessId 2>$null | Out-Null
}

function Get-WindowInfo {
    $items = @()
    foreach ($hwnd in [SmokeWin]::Windows()) {
        if (-not [SmokeWin]::IsWindowVisible($hwnd)) { continue }
        $rect = New-Object SmokeWin+RECT
        if (-not [SmokeWin]::GetWindowRect($hwnd, [ref]$rect)) { continue }
        $width = $rect.Right - $rect.Left
        $height = $rect.Bottom - $rect.Top
        if ($width -lt 120 -or $height -lt 80) { continue }
        $text = New-Object System.Text.StringBuilder 512
        [void][SmokeWin]::GetWindowText($hwnd, $text, $text.Capacity)
        $class = New-Object System.Text.StringBuilder 256
        [void][SmokeWin]::GetClassName($hwnd, $class, $class.Capacity)
        $owner = 0
        [void][SmokeWin]::GetWindowThreadProcessId($hwnd, [ref]$owner)
        $items += [pscustomobject]@{
            Hwnd = $hwnd
            Title = $text.ToString()
            Class = $class.ToString()
            ProcessId = [int]$owner
            Width = $width
            Height = $height
            Left = $rect.Left
            Top = $rect.Top
        }
    }
    return $items
}

function Click-Button([IntPtr]$dialog, [string]$label) {
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
        $button = [SmokeWin]::FindButton($dialog, $label)
        if ($button -ne [IntPtr]::Zero) {
            [void][SmokeWin]::SendMessage($button, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
            return
        }
        Start-Sleep -Milliseconds 200
    }
    throw "the dialog has no $label button"
}

function Wait-Window([string]$pattern, [IntPtr]$differentFrom, [datetime]$deadline) {
    while ((Get-Date) -lt $deadline) {
        $all = Get-WindowInfo
        $match = $all | Where-Object {
            $_.Title -match $pattern -and (-not $differentFrom -or $_.Hwnd -ne $differentFrom)
        } | Select-Object -First 1
        if ($match) { return $match }
        Start-Sleep -Milliseconds 400
    }
    return $null
}

function Save-Window($window, [string]$path) {
    Write-Host "window: '$($window.Title)' class '$($window.Class)' $($window.Width)x$($window.Height)"
    $bitmap = New-Object System.Drawing.Bitmap($window.Width, $window.Height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $hdc = $graphics.GetHdc()
    $printed = [SmokeWin]::PrintWindow($window.Hwnd, $hdc, 2)
    $graphics.ReleaseHdc($hdc)
    $graphics.Dispose()
    if (-not $printed) { Write-Output "PrintWindow returned false; the bitmap may be blank" }
    $outPath = Join-Path $PWD $path
    $outDir = Split-Path $outPath -Parent
    if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Force $outDir | Out-Null }
    $bitmap.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $data = $bitmap.LockBits(
        (New-Object System.Drawing.Rectangle 0, 0, $bitmap.Width, $bitmap.Height),
        [System.Drawing.Imaging.ImageLockMode]::ReadOnly,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $bytes = New-Object byte[] ($data.Stride * $data.Height)
    [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
    $bitmap.UnlockBits($data)
    $colors = New-Object 'System.Collections.Generic.Dictionary[int,int]'
    for ($y = 0; $y -lt $bitmap.Height; $y += 4) {
        for ($x = 0; $x -lt $bitmap.Width; $x += 4) {
            $at = $y * $data.Stride + $x * 4
            $rgb = ($bytes[$at] -shl 16) -bor ($bytes[$at + 1] -shl 8) -bor $bytes[$at + 2]
            if ($colors.ContainsKey($rgb)) { $colors[$rgb]++ } else { $colors[$rgb] = 1 }
        }
    }
    $samples = 0
    foreach ($count in $colors.Values) { $samples += $count }
    $top = ($colors.Values | Measure-Object -Maximum).Maximum
    $share = if ($samples -gt 0) { $top / $samples } else { 1.0 }
    $report = [pscustomobject]@{
        title = $window.Title
        class = $window.Class
        width = $window.Width
        height = $window.Height
        unique_colours = $colors.Count
        top_colour_share = [math]::Round($share, 4)
        screenshot = $path
    }
    Write-Host ($report | ConvertTo-Json -Compress)
    if ($colors.Count -lt 8) { throw "screenshot $path has only $($colors.Count) colours; the window did not draw" }
    if ($share -gt 0.995) { throw "one colour covers $([math]::Round($share * 100, 2))% of $path" }
    return $report
}

if ($SelfTest) {
    Write-Output "self-test: $Exe $SelfTestArguments"
    $test = Start-Process -FilePath $Exe -ArgumentList $SelfTestArguments -Wait -PassThru -NoNewWindow
    if ($test.ExitCode -ne 0) { throw "self-test failed with exit code $($test.ExitCode)" }
    Write-Output "self-test: pass"
}

$outPath = Join-Path $PWD $Out
$outDir = Split-Path $outPath -Parent
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Force $outDir | Out-Null }
$stdout = Join-Path $outDir "window-smoke.out.txt"
$stderr = Join-Path $outDir "window-smoke.err.txt"
$watched = @("chrome", "msedge", "firefox", "Discord")
function Watched-Ids {
    @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $watched -contains $_.ProcessName } |
        ForEach-Object { $_.Id })
}
$beforeBrowsers = Watched-Ids
$started = Start-Process -FilePath $Exe -ArgumentList $Arguments -PassThru `
    -RedirectStandardOutput $stdout -RedirectStandardError $stderr
Write-Output "started: pid $($started.Id)"

try {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $first = Wait-Window $WindowTitle ([IntPtr]::Zero) $deadline
    if (-not $first) {
        $out = if (Test-Path $stdout) { (Get-Content $stdout -Raw) } else { "" }
        $err = if (Test-Path $stderr) { (Get-Content $stderr -Raw) } else { "" }
        throw "no window matched within $TimeoutSeconds seconds (title: '$WindowTitle')`n$out`n$err"
    }
    $firstReport = Save-Window $first $Out

    if (-not $DialogSequence) {
        $firstReport | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $outDir "window-smoke.json")
        Write-Output "window smoke: pass"
    } else {
        # Accept the instruction dialog, then capture the confirmation step.
        Click-Button $first.Hwnd "OK"
        $second = Wait-Window $WindowTitle $first.Hwnd $deadline
        if (-not $second) { throw "the confirmation dialog did not appear after OK" }
        $script:SecondWindow = $second
        $secondReport = Save-Window $second $SecondOut

        # Cancel the confirmation: the launcher must exit without opening anything.
        Click-Button $second.Hwnd "Cancel"
        if (-not $started.WaitForExit(15000)) {
            Stop-Tree $started.Id
            throw "the launcher did not exit after Cancel"
        }
        if ($started.ExitCode -ne 0) { throw "the launcher exited $($started.ExitCode) after Cancel" }
        $newBrowsers = @(Watched-Ids | Where-Object { $beforeBrowsers -notcontains $_ })
        if ($newBrowsers.Count -gt 0) {
            throw "Cancel started a browser or Discord process: $($newBrowsers -join ', ')"
        }
        Write-Output "processes: no new browser or Discord process"
        if ($StatusFile) {
            $statusPath = Join-Path $PWD $StatusFile
            if (-not (Test-Path $statusPath)) { throw "the launcher wrote no status file" }
            $status = Get-Content $statusPath -Raw | ConvertFrom-Json
            if ($status.opened -ne $false) { throw "the launcher reported opened=$($status.opened) after Cancel" }
            Write-Output "status: opened=false"
        }
        $report = [pscustomobject]@{
            first = $firstReport
            second = $secondReport
            cancelled = $true
            opened = $false
        }
        $report | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 (Join-Path $outDir "window-smoke.json")
        Write-Output "dialog sequence: pass"
    }
} finally {
    if (-not $KeepRunning) {
        if ($script:SecondWindow -and $script:SecondWindow.ProcessId) { Stop-Tree $script:SecondWindow.ProcessId }
        if ($first -and $first.ProcessId) { Stop-Tree $first.ProcessId }
        Stop-Tree $started.Id
    }
    $global:LASTEXITCODE = 0
}

exit 0
