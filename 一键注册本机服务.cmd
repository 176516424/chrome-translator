@echo off
chcp 65001 >nul
setlocal
echo ============================================
echo   随手译 - 一键注册本机离线服务
echo ============================================
echo.
set "CT2_NO_PAUSE=1"
call "%~dp0runtime\register.cmd" --auto
set "rc=%errorlevel%"
echo.
if not "%rc%"=="0" (
  echo [失败] 注册未完成，请检查目录是否完整且位于本机磁盘。
  pause
  exit /b %rc%
)
echo [完成] 已自动绑定固定扩展 ID，无需手动输入。
echo.
echo 下一步（只需操作一次）：
echo   1. 在 Chrome 地址栏打开 chrome://extensions/
echo   2. 开启右上角「开发者模式」
echo   3. 点击「加载已解压的扩展程序」，选择本目录下的 extension 文件夹：
echo      %~dp0extension
echo.
pause
exit /b 0
