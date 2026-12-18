@echo off
rem Double-click to host Noodle Riot online from this PC.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org then run this again. & pause & exit /b 1)
if not exist node_modules\javascript-obfuscator (echo Installing what the game needs, once... & call npm install --no-fund --no-audit || (pause & exit /b 1))
rem The game is served obfuscated: build.js makes that copy in dist\.
node build.js || (pause & exit /b 1)
start "" http://localhost:3000
node dist\server.js %*
pause
