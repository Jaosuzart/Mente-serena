@echo off
REM Atualiza o projeto na pasta atual a partir do GitHub
echo === Atualizando Mente Serena ===
git fetch --all
git reset --hard origin/main
echo.
echo === Pronto. Arquivos restaurados. ===
echo Agora rode: npm install
pause
