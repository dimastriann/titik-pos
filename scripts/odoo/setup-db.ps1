#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$PgHost = "127.0.0.1",
    [int]$PgPort = 5433,
    [string]$PgAdminUser = "postgres",
    [string]$OdooUser = "odoo20",
    [string]$DbName = "titikpos",
    [string]$ConfPath = "C:\odoo-base\odoo20\odoo.conf",
    [switch]$InitOdoo,
    [switch]$WithDemo
)

$ErrorActionPreference = "Stop"

$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
if (-not (Test-Path -LiteralPath $psql)) {
    throw "psql tidak ditemukan di $psql"
}

function Read-PlainPassword([string]$prompt) {
    $sec = Read-Host $prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

$pgPass = Read-PlainPassword "Password PostgreSQL untuk user '$PgAdminUser'"
$odooPass = Read-PlainPassword "Password baru untuk role '$OdooUser'"
$confirm = Read-PlainPassword "Ulangi password role '$OdooUser'"
if ($odooPass -ne $confirm) { throw "Password tidak sama." }

function SqlEscape([string]$value) {
    return $value.Replace("'", "''")
}

$odooPassSql = SqlEscape $odooPass
$roleSql = $OdooUser.Replace('"', '""')
$dbSql = $DbName.Replace('"', '""')

$oldPgPassword = $env:PGPASSWORD
$env:PGPASSWORD = $pgPass
try {
    Write-Host "Mengecek koneksi PostgreSQL $PgHost`:$PgPort ..."
    & $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "SELECT 1;" | Out-Null

    $roleExists = (& $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = '$roleSql';").Trim()
    if ($roleExists -eq "1") {
        Write-Host "Role '$OdooUser' sudah ada, update password & CREATEDB ..."
        & $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "ALTER ROLE `"$roleSql`" WITH LOGIN CREATEDB PASSWORD '$odooPassSql';" | Out-Null
    } else {
        Write-Host "Membuat role '$OdooUser' ..."
        & $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE `"$roleSql`" WITH LOGIN CREATEDB PASSWORD '$odooPassSql';" | Out-Null
    }

    $dbExists = (& $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$dbSql';").Trim()
    if ($dbExists -eq "1") {
        Write-Host "Database '$DbName' sudah ada, set owner ke '$OdooUser' ..."
        & $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE `"$dbSql`" OWNER TO `"$roleSql`";" | Out-Null
    } else {
        Write-Host "Membuat database '$DbName' ..."
        & $psql -h $PgHost -p $PgPort -U $PgAdminUser -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE `"$dbSql`" OWNER `"$roleSql`";" | Out-Null
    }
}
finally {
    if ($null -eq $oldPgPassword) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
    else { $env:PGPASSWORD = $oldPgPassword }
}

if (Test-Path -LiteralPath $ConfPath) {
    $lines = Get-Content -LiteralPath $ConfPath
    $lines = $lines | ForEach-Object {
        if ($_ -match '^\s*db_password\s*=') { "db_password = $odooPass" } else { $_ }
    }
    Set-Content -LiteralPath $ConfPath -Value $lines
    Write-Host "odoo.conf diperbarui (db_password)."
}

if ($InitOdoo) {
    $python = "C:\odoo-base\odoo20\venv\Scripts\python.exe"
    $odooBin = "C:\odoo-base\odoo20\community\odoo-bin"
    $args = @($odooBin, "-c", $ConfPath, "-d", $DbName, "-i", "point_of_sale", "--stop-after-init")
    if (-not $WithDemo) { $args += "--without-demo=all" }
    Write-Host "Inisialisasi database Odoo + point_of_sale (demo: $WithDemo) ..."
    & $python @args
    if ($LASTEXITCODE -ne 0) { throw "Inisialisasi Odoo gagal (exit $LASTEXITCODE)." }
    Write-Host "Inisialisasi selesai."
}

Write-Host ""
Write-Host "Selesai."
Write-Host "  Role    : $OdooUser"
Write-Host "  Database: $DbName"
Write-Host "  Config  : $ConfPath"
Write-Host "Jalankan Odoo:"
Write-Host "  `"C:\odoo-base\odoo20\venv\Scripts\python.exe`" `"C:\odoo-base\odoo20\community\odoo-bin`" -c `"$ConfPath`""
