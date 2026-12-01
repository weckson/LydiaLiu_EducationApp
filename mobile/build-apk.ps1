# 构建 Lydia's Study 安卓 APK，可选直接安装到已连接的手机/模拟器
# 用法：
#   .\build-apk.ps1                 只构建
#   .\build-apk.ps1 -Install        构建并安装到唯一已连接设备
#   .\build-apk.ps1 -Install -Serial 192.168.1.23:41234
param(
  [switch]$Install,
  [string]$Serial = ""
)
$ErrorActionPreference = "Stop"
$env:JAVA_HOME = "D:\Android\jdk17"
$env:ANDROID_HOME = "D:\Android\sdk"
$env:ANDROID_SDK_ROOT = "D:\Android\sdk"
$adb = "D:\Android\sdk\platform-tools\adb.exe"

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
