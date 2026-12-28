@echo off
setlocal
cd /d "%~dp0"
title Elo Rip Dur1 - Scarica partite
set "NODE_VERSION=v24.24.0"
set "NODE_SHA=48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e"
set "LOCAL_NODE=%~dp0companion\node.exe"

if exist "%LOCAL_NODE%" goto run_local
where node >nul 2>nul
if errorlevel 1 goto download
node -e "process.exit(parseInt(process.versions.node)<18?1:0)"
if errorlevel 1 goto download
node tools\stats\scarica.mjs %*
goto end

:download
echo.
echo   Primo avvio: scarico Node.js da nodejs.org.
echo   Sono circa 90 MB, una volta sola. Non viene installato niente.
echo.
curl.exe -fL --progress-bar -o "%LOCAL_NODE%.part" "https://nodejs.org/dist/%NODE_VERSION%/win-x64/node.exe"
if errorlevel 1 goto no_net
certutil -hashfile "%LOCAL_NODE%.part" SHA256 | findstr /i "%NODE_SHA%" >nul
if errorlevel 1 goto bad_file
move /y "%LOCAL_NODE%.part" "%LOCAL_NODE%" >nul

:run_local
"%LOCAL_NODE%" tools\stats\scarica.mjs %*
goto end

:no_net
echo.
echo   Download non riuscito. Controlla la connessione e riprova.
goto end

:bad_file
del "%LOCAL_NODE%.part"
echo.
echo   Il file scaricato non corrisponde a quello ufficiale: l'ho cancellato. Riprova.

:end
echo.
pause
