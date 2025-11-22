@echo off
echo Starting Web Crawler Server...

REM Check if node is in PATH
WHERE node >nul 2>nul
IF %ERRORLEVEL% NEQ 0 (
    echo 'node' command not found in PATH.
    echo Trying default installation path: "C:\Program Files\nodejs\node.exe"
    
    IF EXIST "C:\Program Files\nodejs\node.exe" (
        "C:\Program Files\nodejs\node.exe" server.js
    ) ELSE (
        echo Error: Node.js executable not found. Please reinstall Node.js.
        pause
        exit /b 1
    )
) ELSE (
    node server.js
)

pause
