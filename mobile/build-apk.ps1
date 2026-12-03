# 构建 Lydia's Study 手机版 APK（纯本地运行，不需要服务器）
# 步骤：next build 静态导出 → cap sync 拷进安卓工程 → gradle 打包
# 用法（在项目根目录）：
#   powershell -File mobile\build-apk.ps1                    只构建
#   powershell -File mobile\build-apk.ps1 -Install           构建并安装到唯一已连接设备
#   powershell -File mobile\build-apk.ps1 -Install -Serial 192.168.1.23:41234
param(
  [switch]$Install,
  [string]$Serial = "",
  [switch]$SkipWeb
)
$ErrorActionPreference = "Stop"
$env:JAVA_HOME = "D:\Android\jdk17"
$env:ANDROID_HOME = "D:\Android\sdk"
$env:ANDROID_SDK_ROOT = "D:\Android\sdk"
$adb = "D:\Android\sdk\platform-tools\adb.exe"
$root = Split-Path $PSScriptRoot -Parent
$npmCli = Join-Path (Split-Path (Get-Command node).Source) "node_modules\npm\bin\npm-cli.js"

Push-Location $root
try {
  if (-not $SkipWeb) {
    & node $npmCli exec -- next build
    if ($LASTEXITCODE -ne 0) { throw "next build 失败" }
  }
  & node $npmCli exec -- cap sync android
  if ($LASTEXITCODE -ne 0) { throw "cap sync 失败" }
} finally { Pop-Location }

Push-Location "$PSScriptRoot\android"
try {
  & .\gradlew.bat assembleDebug --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle 构建失败" }
} finally { Pop-Location }

$apk = "$PSScriptRoot\android\app\build\outputs\apk\debug\app-debug.apk"
Copy-Item $apk "$PSScriptRoot\LydiaStudy.apk" -Force
Write-Host "APK 已生成: $PSScriptRoot\LydiaStudy.apk" -ForegroundColor Green

if ($Install) {
  $target = @()
  if ($Serial) { $target = @("-s", $Serial) }
  & $adb @target install -r "$PSScriptRoot\LydiaStudy.apk"
  & $adb @target shell monkey -p com.lydia.study -c android.intent.category.LAUNCHER 1 | Out-Null
  Write-Host "已安装并启动" -ForegroundColor Green
}
