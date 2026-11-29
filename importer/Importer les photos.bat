@echo off
rem Import des photos dans La Réserve : double-cliquer sur ce fichier.
rem La première fois, il installe les outils nécessaires (quelques minutes).
chcp 65001 >nul
set PYTHONUTF8=1
title La Reserve - import des photos
cd /d "%~dp0"

where py >/dev/null 2>nul
if errorlevel 1 (
  echo Python n'est pas installe sur cet ordinateur.
  echo Installe-le depuis https://www.python.org/downloads/ puis relance ce fichier.
  pause
  exit /b 1
)

if not exist "reserve-import.ini" (
  echo Le fichier de reglages "reserve-import.ini" manque dans ce dossier.
  echo Copie "reserve-import.example.ini" en "reserve-import.ini" et remplis-le.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Premiere utilisation : installation des outils...
  py -3 -m venv .venv || goto erreur
)
fc /b requirements.txt ".venv\requirements.installed" >/dev/null 2>nul
if errorlevel 1 (
  echo Installation ou mise a jour des outils, patiente quelques minutes...
  ".venv\Scripts\python.exe" -m pip install --quiet --upgrade pip || goto erreur
  ".venv\Scripts\python.exe" -m pip install --quiet -r requirements.txt || goto erreur
  copy /y requirements.txt ".venv\requirements.installed" >nul
)

".venv\Scripts\python.exe" -m reserve_import %*
echo.
pause
exit /b

:erreur
echo.
echo L'installation a echoue. Fais une capture de cette fenetre et envoie-la.
pause
exit /b 1
