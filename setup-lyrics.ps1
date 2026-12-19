$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) { & .\setup.ps1 }
& .venv\Scripts\python.exe -m pip install --only-binary=:all: --index-url https://pypi.org/simple "onnxruntime>=1.20,<2"
if ($LASTEXITCODE) { throw 'Cannot install ONNX Runtime' }
$name = 'sherpa-onnx-zipformer-ctc-small-zh-int8-2025-07-16'
$file = ".local\$name.tar.bz2"
New-Item -ItemType Directory -Force -Path '.local' | Out-Null
if (-not (Test-Path -LiteralPath $file)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name.tar.bz2" -OutFile $file
}
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne '6a71c0cc442ba85ac1455ca23e4561e2a1ef18e55269a184a649d54e9cd0524c') {
    throw 'Model archive checksum mismatch'
}
tar.exe -xf $file -C .local "$name/model.int8.onnx" "$name/tokens.txt"
if ($LASTEXITCODE) { throw 'Model extraction failed' }
Write-Host 'Local Mandarin timing model is ready.'
