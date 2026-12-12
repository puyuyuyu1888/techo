# 開発用コマンドの入口。キャッシュや一時ファイルの出力先をすべて techo-app の中にしてから実行する。
# Node.js と Git は新しくインストールせず、パソコンにすでにあるもの（OpenAI Codex の Node.js、GitHub Desktop の Git）を使う。
#   .\project.ps1 install          依存パッケージの導入
#   .\project.ps1 test             単体テスト（Vitest）
#   .\project.ps1 build            src/ から dist/（PWA版）を作る
#   .\project.ps1 browser-install  テスト用ブラウザーの導入
#   .\project.ps1 e2e              ブラウザーテスト（Playwright。先に build で dist/ を作る）
#   .\project.ps1 preview          dist/ をこのパソコンで表示する（http://127.0.0.1:4173/）
#   .\project.ps1 icons            public/icon.svg から PNG アイコンを作る（アイコン変更時だけ）
#   .\project.ps1 git <引数>       techo-app の中で Git を使う
param(
  [Parameter(Position = 0)][ValidateSet('install', 'build', 'test', 'preview', 'browser-install', 'e2e', 'icons', 'git')][string]$Task = 'build',
  [Parameter(Position = 1, ValueFromRemainingArguments = $true)][string[]]$Rest
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$projectRoot = (Get-Location).Path

if ($Task -eq 'git') {
  $git = Get-ChildItem "$env:LOCALAPPDATA\GitHubDesktop\app-*\resources\app\git\cmd\git.exe" -ErrorAction SilentlyContinue |
    Sort-Object { [version]($_.FullName -replace '^.*\\app-([\d.]+)\\.*$', '$1') } | Select-Object -Last 1
  if (-not $git) { throw 'GitHub Desktop の Git が見つかりません。' }
  & $git.FullName -C $projectRoot @Rest
  exit $LASTEXITCODE
}

New-Item -ItemType Directory -Force -Path '.cache/tmp', '.cache/config', '.cache/data', '.cache/state', '.cache/corepack', '.tools' | Out-Null
$env:TEMP = "$projectRoot\.cache\tmp"
$env:TMP = $env:TEMP
$env:XDG_CACHE_HOME = "$projectRoot\.cache"
$env:XDG_CONFIG_HOME = "$projectRoot\.cache\config"
$env:XDG_DATA_HOME = "$projectRoot\.cache\data"
$env:XDG_STATE_HOME = "$projectRoot\.cache\state"
$env:PNPM_HOME = "$projectRoot\.tools"
$env:COREPACK_HOME = "$projectRoot\.cache\corepack"
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
$env:COREPACK_ENABLE_AUTO_PIN = '0'
$env:npm_config_cache = "$projectRoot\.cache\npm"
$env:npm_config_userconfig = "$projectRoot\.npmrc"
$env:npm_config_prefix = "$projectRoot\.tools"
$env:PLAYWRIGHT_BROWSERS_PATH = "$projectRoot\.cache\browsers"
$env:PLAYWRIGHT_SKIP_BROWSER_GC = '1'

# Node.js：PATH にあればそれを、なければ OpenAI Codex に入っているものを使う。
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$node = if ($nodeCmd) { $nodeCmd.Source } else {
  Get-ChildItem "$env:LOCALAPPDATA\OpenAI\Codex\runtimes\*\*\bin\node.exe" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName
}
if (-not $node) { throw 'Node.js が見つかりません。' }
$env:Path = (Split-Path $node -Parent) + ';' + $env:Path
$corepack = Join-Path (Split-Path $node -Parent) 'node_modules\corepack\dist\corepack.js'

function Invoke-Pnpm([string[]]$PnpmArgs) {
  if (-not (Test-Path -LiteralPath $corepack)) { throw 'pnpm（corepack）が見つかりません。' }
  & $node $corepack pnpm @PnpmArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

switch ($Task) {
  'install' { Invoke-Pnpm @('install') }
  'browser-install' { & $node node_modules/@playwright/test/cli.js install chromium; exit $LASTEXITCODE }
  'e2e' { Invoke-Pnpm @('run', 'test:e2e') }
  default { Invoke-Pnpm @('run', $Task) }
}
exit 0
