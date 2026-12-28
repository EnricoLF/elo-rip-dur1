@echo off
setlocal
cd /d "%~dp0"
title Elo Rip Dur1 - Coach con Claude
set "NODE_VERSION=v24.24.0"
set "NODE_SHA=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
set "LOCAL_NODE=%~dp0coach\node"
set "ZIP=%~dp0coach\node.zip"

if exist "%LOCAL_NODE%\npm.cmd" goto use_local
where node >nul 2>nul
if errorlevel 1 goto download
where npm >nul 2>nul
if errorlevel 1 goto download
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a*100+b<2212?1:0)"
if errorlevel 1 goto download
goto install

:download
echo.
echo   Primo avvio: scarico Node.js da nodejs.org.
echo   Sono circa 35 MB, una volta sola. Non viene installato niente.
echo.
curl.exe -fL --progress-bar -o "%ZIP%" "https://nodejs.org/dist/%NODE_VERSION%/node-%NODE_VERSION%-win-x64.zip"
if errorlevel 1 goto no_net
certutil -hashfile "%ZIP%" SHA256 | findstr /i "%NODE_SHA%" >nul
if errorlevel 1 goto bad_file
if exist "%LOCAL_NODE%.part" rmdir /s /q "%LOCAL_NODE%.part"
mkdir "%LOCAL_NODE%.part"
tar.exe -xf "%ZIP%" -C "%LOCAL_NODE%.part" --strip-components=1
if errorlevel 1 goto no_zip
if exist "%LOCAL_NODE%" rmdir /s /q "%LOCAL_NODE%"
move "%LOCAL_NODE%.part" "%LOCAL_NODE%" >nul
del "%ZIP%"

:use_local
set "PATH=%LOCAL_NODE%;%PATH%"

:install
cd coach
if exist "node_modules\.package-lock.json" goto run
echo.
echo   Scarico la libreria di Claude, una volta sola.
echo.
call npm ci --ignore-scripts --no-fund --no-audit
if errorlevel 1 goto no_net

:run
node coach.mjs
goto end

:no_net
echo.
echo   Download non riuscito. Controlla la connessione e riprova.
goto end

:no_zip
echo.
echo   Non riesco ad aprire il file scaricato: serve Windows 10 o 11 aggiornato.
goto end

:bad_file
del "%ZIP%"
echo.
echo   Il file scaricato non corrisponde a quello ufficiale: l'ho cancellato. Riprova.

:end
echo.
pause
