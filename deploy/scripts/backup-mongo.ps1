# Windows PowerShell MongoDB backup script with 14-day retention.
param(
    [string]$MongoUri = $env:MONGO_URI,
    [string]$BackupDir = "D:\Backups\Sales_CRM\mongo",
    [int]$RetentionDays = 14
)

if (-not $MongoUri) {
    throw "MONGO_URI is required (pass -MongoUri or set `$env:MONGO_URI)."
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$outFile = Join-Path $BackupDir "sales_crm_$timestamp.archive.gz"

mongodump --uri="$MongoUri" --archive="$outFile" --gzip
if ($LASTEXITCODE -ne 0) {
    throw "mongodump failed with exit code $LASTEXITCODE"
}
Write-Host "Backup created: $outFile"

Get-ChildItem -Path $BackupDir -Filter "sales_crm_*.archive.gz" |
    Where-Object { $_.LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddDays(-$RetentionDays) } |
    Remove-Item -Force
