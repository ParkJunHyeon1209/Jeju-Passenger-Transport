# 백엔드 자동 시험을 돌립니다.
# 시험용 PostgreSQL을 스스로 띄우므로 로컬 DB·Docker가 없어도 됩니다.
param([string]$JavaHome = $env:JAVA_HOME)

if ($JavaHome) { $env:JAVA_HOME = $JavaHome }
Push-Location (Join-Path $PSScriptRoot '..\backend')
try {
    & .\mvnw.cmd test
} finally {
    Pop-Location
}
exit $LASTEXITCODE
