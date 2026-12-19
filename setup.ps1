$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
    python -m venv .venv
    if ($LASTEXITCODE) { throw 'Python 3.11+ required' }
}
& .venv\Scripts\python.exe -m pip install --only-binary=:all: --index-url https://pypi.org/simple -r requirements.txt
if ($LASTEXITCODE) { throw 'Cannot install recognition dependencies' }

$archive = 'dolce-cli-0.9.1-win32-x64.zip'
$hash = 'bbd7ceeb3ce0b16adcb9b4b42d14d0382e16ecc08aa5043e7c7e87b24bdf1ab8'
New-Item -ItemType Directory -Force -Path '.local' | Out-Null
$path = Join-Path '.local' $archive
if (-not (Test-Path -LiteralPath $path)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/lodebar2026/dolce/releases/download/v0.9.1/$archive" -OutFile $path
}
if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) {
    throw 'Dolce CLI checksum mismatch. Check the archive in .local.'
}
Expand-Archive -LiteralPath $path -DestinationPath '.local\dolce' -Force
Write-Host 'JianpuFlow is ready. Run Start.cmd.'
