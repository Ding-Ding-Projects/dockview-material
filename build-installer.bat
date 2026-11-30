@echo off
rem Package the open-source dockview packages of this fork.
rem
rem dockview is a library, so its "installer" is a set of npm tarballs that a
rem app pins as a dependency:
rem
rem   "dockview-core": "file:vendor/dockview-core-8.9.1.tgz"
rem
rem The tarballs keep the upstream version numbers, so the packages still
rem satisfy each other's version ranges; SHA256SUMS.txt is what tells a fork
rem tarball apart from the public one. Pin the hash, not only the version.
rem
rem Runs build.bat first, then writes one .tgz per package plus SHA256SUMS.txt
rem into dist-packages\. The proprietary dockview-enterprise package is never
rem packed.

setlocal EnableExtensions
cd /d "%~dp0"

call "%~dp0build.bat" || goto :fail

set "OUT=%~dp0dist-packages"
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%" || goto :fail

for %%P in (dockview-core dockview dockview-react dockview-vue dockview-angular) do (
    echo [package] packing %%P
    if exist "packages\%%P\package.json" (
        pushd "packages\%%P"
        call npm pack --pack-destination "%OUT%" >nul || (popd & goto :fail)
        popd
    )
)

echo [package] writing SHA256SUMS.txt
rem certutil ships with every Windows install, unlike Get-FileHash, which is
rem missing when Windows PowerShell 5 is started from a PowerShell 7 session.
set "SUMS=%OUT%\SHA256SUMS.txt"
type nul > "%SUMS%"
set "PACKED=0"
for %%F in ("%OUT%\*.tgz") do (
    set /a PACKED+=1
    for /f "skip=1 delims=" %%H in ('certutil -hashfile "%%~fF" SHA256 ^| findstr /r /v /c:"CertUtil"') do (
        >> "%SUMS%" echo %%H  %%~nxF
    )
)
if "%PACKED%"=="0" (
    echo [package] no tarballs were written
    goto :fail
)
for /f %%C in ('type "%SUMS%" ^| find /c /v ""') do set "LINES=%%C"
if not "%LINES%"=="%PACKED%" (
    echo [package] SHA256SUMS.txt has %LINES% lines for %PACKED% tarballs
    goto :fail
)

echo.
type "%OUT%\SHA256SUMS.txt"
echo.
echo [package] done. Tarballs are in dist-packages\
exit /b 0

:fail
echo.
echo [package] FAILED
exit /b 1
