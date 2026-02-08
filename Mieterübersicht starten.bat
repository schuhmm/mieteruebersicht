@echo off
chcp 65001 > nul

:: Absoluter Pfad zum Projektordner (unabhängig von Verknüpfungen)
set "PROJEKT_ORDNER=C:\Users\schuh\eigene Claude Projekte\Mieterübersicht pflegen"

:: Zum Projektordner wechseln
cd /d "%PROJEKT_ORDNER%"
if errorlevel 1 (
    echo FEHLER: Projektordner nicht gefunden: %PROJEKT_ORDNER%
    pause
    exit /b 1
)

:: Prüfen ob app.py existiert
if not exist "%PROJEKT_ORDNER%\app.py" (
    echo FEHLER: app.py nicht gefunden in %PROJEKT_ORDNER%
    pause
    exit /b 1
)

echo Mieterübersicht wird gestartet...
start "FlaskServer" cmd /c "cd /d "%PROJEKT_ORDNER%" && python app.py"
timeout /t 3 /nobreak > nul
start http://127.0.0.1:5000
