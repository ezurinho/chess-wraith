param(
    [Parameter(Mandatory = $true)][string]$Version,
    [string]$Asset = "CHESS-WRAITH-Launcher.exe",
    [string]$Product = "Chess Wraith"
)

$ErrorActionPreference = "Stop"
$repo = $env:GITHUB_REPOSITORY
if (-not $repo) { $repo = "ezurinho/chess-wraith" }
$tag = "v$Version"
$temp = Join-Path $env:RUNNER_TEMP "chess-wraith-release-e2e"
Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$temp\assets", "$temp\app", "$temp\profile" | Out-Null

gh release download $tag --repo $repo --pattern $Asset --pattern "SHA256SUMS.txt" --dir "$temp\assets"
$sums = Get-Content "$temp\assets\SHA256SUMS.txt"
$line = $sums | Where-Object { $_ -match "^([0-9a-fA-F]{64})\s+\*?$([regex]::Escape($Asset))$" }
if (-not $line) { throw "SHA256SUMS.txt does not list $Asset" }
$expected = ([regex]::Match($line, "^([0-9a-fA-F]{64})")).Groups[1].Value.ToLower()
$actual = (Get-FileHash "$temp\assets\$Asset" -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $expected) { throw "$Asset does not match SHA256SUMS.txt" }

Copy-Item "$temp\assets\$Asset" "$temp\app\$Asset"
$env:LOCALAPPDATA = "$temp\profile"
$status = "$temp\logs\status.json"
Push-Location "$temp\app"
try {
    & ".\$Asset" --no-open --status-file $status
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}
if ($code -ne 0) { throw "$Asset exited $code" }
if (-not (Test-Path $status)) { throw "the launcher did not write its status file" }
$report = Get-Content $status -Raw | ConvertFrom-Json
if ($report.product -ne $Product) { throw "status product is '$($report.product)', expected '$Product'" }
if ($report.version -ne $Version) { throw "status version is '$($report.version)', expected '$Version'" }
if (-not $report.changed) { throw "the first run did not install the userscript" }
if (-not (Test-Path $report.script)) { throw "the reported userscript is missing: $($report.script)" }
if ((Get-Item $report.script).Length -lt 100) { throw "the installed userscript is empty" }
Write-Output "release-e2e: $Asset $Version ran from an empty folder and installed $($report.script)"
