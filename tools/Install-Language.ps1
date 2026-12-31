# Optional offline import for FOGTIDE. Never fetches, runs or replaces a binary.
[CmdletBinding()]
param(
    [ValidateSet('2B','4B')][string] $Model = '2B',
    [string] $Source = $PSScriptRoot,
    [string] $Destination = (Join-Path $env:LOCALAPPDATA 'FOGTIDE\Language'),
    [switch] $ListOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$pin = Join-Path $PSScriptRoot 'language-pack.json'
if (!(Test-Path -LiteralPath $pin -PathType Leaf)) {
    $pin = Join-Path $PSScriptRoot '..\apps\desktop\language-pack.json'
}
$spec = Get-Content -LiteralPath $pin -Encoding UTF8 -Raw | ConvertFrom-Json
$modelPin = $spec.model.$Model
if ($ListOnly) {
    Write-Output ($spec.source, $spec.archive, $modelPin.source, $modelPin.digest)
    return
}
function Confirm-File([string] $File, [string] $Digest) {
    $entry = Get-Item -LiteralPath $File -Force
    if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Expected a regular local file: $File"
    }
    if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $Digest) {
        throw "SHA-256 mismatch: $File. Nothing will be overwritten."
    }
}
function Confirm-Directory([string] $Dir) {
    if (Test-Path -LiteralPath $Dir) {
        $entry = Get-Item -LiteralPath $Dir -Force
        if (!$entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Expected a regular directory: $Dir"
        }
    }
}
function Confirm-Runtime([string] $Dir) {
    Confirm-Directory $Dir
    foreach ($item in Get-ChildItem -Force -LiteralPath $Dir) {
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
           ($item.Name -cne 'LICENSE-LLVM-OpenMP' -and $spec.runtime.PSObject.Properties.Name -cnotcontains $item.Name)) {
              throw "Unrecognized component. Check $Dir"
        }
    }
    foreach ($prop in $spec.runtime.PSObject.Properties) {
        Confirm-File (Join-Path $Dir $prop.Name) $prop.Value
    }
}
if ($Destination -notmatch '^[a-zA-Z]:[\\/]') {throw 'Use an absolute local drive path.'}
$homeDir = [IO.Path]::GetFullPath($Destination)
$runtime = Join-Path $homeDir 'runtime'
$weight = Join-Path $homeDir $modelPin.name
Confirm-Directory $homeDir
$srcDir = (Resolve-Path -LiteralPath $Source).ProviderPath
$archive = Join-Path $srcDir ([IO.Path]::GetFileName($spec.source))
$srcWeight = Join-Path $srcDir $modelPin.name
$needRuntime = !(Test-Path -LiteralPath $runtime)
$needWeight = !(Test-Path -LiteralPath $weight)
if ($needRuntime) { Confirm-File $archive $spec.archive } else { Confirm-Runtime $runtime }
if ($needWeight) { Confirm-File $srcWeight $modelPin.digest } else { Confirm-File $weight $modelPin.digest }
if ($needWeight -or $needRuntime) {
    $stage = Join-Path $homeDir ('import-' + [Guid]::NewGuid().ToString('N'))
    $tempRuntime = Join-Path $stage 'runtime'
    $tempWeight = Join-Path $stage $modelPin.name
    [void][IO.Directory]::CreateDirectory($stage)
    # Read the pinned flat names only, not the rest of the tools included in the ZIP.
    if ($needRuntime) {
        [void][IO.Directory]::CreateDirectory($tempRuntime)
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($archive)
        try {
            $files = @($spec.runtime.PSObject.Properties.Name) + 'LICENSE-LLVM-OpenMP'
            foreach ($name in $files) {
                if ($name -cnotmatch '^[a-zA-Z0-9_-]+(\.exe|\.dll)?$') {throw 'Invalid component name'}
                $part = $zip.GetEntry($name)
                if (!$part) {throw "Missing component: $name"}
                [IO.Compression.ZipFileExtensions]::ExtractToFile($part,(Join-Path $tempRuntime $name),$false)
            }
        } finally { $zip.Dispose() }
        Confirm-Runtime $tempRuntime
    }
    if ($needWeight) {
        [IO.File]::Copy($srcWeight,$tempWeight,$false)
        Confirm-File $tempWeight $modelPin.digest
    }
    if ($needRuntime) { [IO.Directory]::Move($tempRuntime,$runtime) }
    if ($needWeight) { [IO.File]::Move($tempWeight,$weight) }
    [IO.Directory]::Delete($stage,$false)
}
Write-Output "Verified: $runtime"
Write-Output "Verified: $weight"
Write-Output ('Run from your game folder: .\FOGTIDE.exe --language=' + $Model)
