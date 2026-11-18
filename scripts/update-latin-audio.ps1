param(
    [string]$LatinLingoDirectory = (Join-Path ([IO.Path]::GetTempPath()) 'sprachhero-latinlingo'),
    [string]$Preview
)

$ErrorActionPreference = 'Stop'
$python = Join-Path $LatinLingoDirectory 'venv/Scripts/python.exe'
$source = Join-Path $LatinLingoDirectory 'source'
$generator = Join-Path $PSScriptRoot 'generate-latin-audio.py'

if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "LatinLingo Python environment is missing at $python."
}

if ($Preview) {
    & $python $generator --source $source --preview $Preview
    exit $LASTEXITCODE
}

& $python $generator --source $source
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $generator --check
exit $LASTEXITCODE
