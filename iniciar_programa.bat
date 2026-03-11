@echo off
setlocal
cd /d "%~dp0"

if not exist node_modules (
  echo Instalando dependencias...
  call npm install
)

echo Iniciando servidor Node...
start "Programa Planilhas - Servidor" cmd /k "cd /d ""%~dp0"" && npm start"

timeout /t 2 /nobreak >nul
start "" "http://localhost:3000"

endlocal
