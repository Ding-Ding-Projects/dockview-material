@echo off
rem Build every open-source dockview package in this fork.
rem
rem One click on a fresh Windows host: missing Node.js and Yarn are installed
rem through Chocolatey (Chocolatey itself first when absent, which asks for
rem administrator consent once), then the dependencies are installed from the
rem lockfile and every package is built and bundled.
rem
rem   build.bat            install, build, bundle
rem   build.bat --test     also run the dockview-core test suite
rem
rem The proprietary dockview-enterprise package is built by `yarn build` only
rem because it is part of the upstream workspace; nothing here packages or
rem ships it. See AGENTS.md.

setlocal EnableExtensions
cd /d "%~dp0"

set "RUN_TESTS=0"
if /i "%~1"=="--test" set "RUN_TESTS=1"

call :ensure_node || goto :fail
call :ensure_yarn || goto :fail

echo.
echo [build] node %NODE_VERSION%, yarn %YARN_VERSION%
echo [build] installing dependencies from yarn.lock
call yarn install --frozen-lockfile || goto :fail

echo [build] building packages
call yarn build || goto :fail

echo [build] building bundles
call yarn build:bundle || goto :fail

if "%RUN_TESTS%"=="1" (
    echo [build] running dockview-core tests
    call npx jest --selectProjects dockview-core || goto :fail
)

echo.
echo [build] done. Packages are in packages\*\dist
exit /b 0

:ensure_node
where node >nul 2>nul
if errorlevel 1 (
    echo [build] Node.js is missing; installing it
    call :ensure_choco || exit /b 1
    choco install nodejs-lts -y --no-progress || exit /b 1
    call :refresh_path
)
where node >nul 2>nul || (echo [build] Node.js is still not on PATH & exit /b 1)
for /f "delims=" %%v in ('node -v') do set "NODE_VERSION=%%v"
for /f "tokens=1 delims=.v" %%m in ("%NODE_VERSION%") do set "NODE_MAJOR=%%m"
if %NODE_MAJOR% LSS 20 (
    echo [build] Node.js %NODE_VERSION% is older than 20; upgrading
    call :ensure_choco || exit /b 1
    choco upgrade nodejs-lts -y --no-progress || exit /b 1
    call :refresh_path
    for /f "delims=" %%v in ('node -v') do set "NODE_VERSION=%%v"
)
exit /b 0

:ensure_yarn
where yarn >nul 2>nul
if errorlevel 1 (
    echo [build] Yarn is missing; installing it
    call :ensure_choco || exit /b 1
    choco install yarn -y --no-progress || exit /b 1
    call :refresh_path
)
where yarn >nul 2>nul || (echo [build] Yarn is still not on PATH & exit /b 1)
for /f "delims=" %%v in ('yarn -v') do set "YARN_VERSION=%%v"
exit /b 0

:ensure_choco
where choco >nul 2>nul && exit /b 0
echo [build] Chocolatey is missing; installing it (administrator consent needed)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-Command','[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072; iex ((New-Object Net.WebClient).DownloadString(''https://community.chocolatey.org/install.ps1''))'; exit $p.ExitCode"
if errorlevel 1 (
    echo [build] Chocolatey install was cancelled or failed
    exit /b 1
)
call :refresh_path
where choco >nul 2>nul || (echo [build] Chocolatey is still not on PATH & exit /b 1)
exit /b 0

:refresh_path
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"`) do set "PATH=%%p"
exit /b 0

:fail
echo.
echo [build] FAILED with exit code %errorlevel%
exit /b 1
