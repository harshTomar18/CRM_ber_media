# Sales CRM — Production Deployment Guide (`https://crm.thebermedia.com`)

**Target VPS:** Hostinger KVM 4 · Ubuntu 26.04 LTS · IP `179.236.82.88`  
**Shared Server Safety:** 5–6 live sites already run on this VPS. **Never** run `systemctl restart nginx`, **never** drop/touch existing MongoDB databases, and **never** overwrite existing PM2 processes. Always use `sudo nginx -t && sudo systemctl reload nginx`.

---

## 0. DNS Setup (Hostinger / Domain Registrar)
Add an **A Record** for `thebermedia.com`:
- **Type:** `A`
- **Name / Host:** `crm`
- **Points to:** `179.236.82.88`
- **TTL:** `300` (or default)

Wait until `nslookup crm.thebermedia.com` (or `dig +short crm.thebermedia.com`) returns `179.236.82.88`.

---

## 1. Safe Pre-Flight Checks on VPS (Zero Changes)
SSH into the server:
```bash
ssh root@179.236.82.88
```
Inspect existing services so there is **no port / PM2 / Nginx / DB conflict**:
```bash
# 1. Check if port 5300 is FREE (must return nothing)
ss -tulpn | grep 5300 || echo "Port 5300 is FREE"

# 2. Check existing PM2 apps (note their names & ports — do NOT touch them)
pm2 list

# 3. Check existing Nginx sites
ls -la /etc/nginx/sites-enabled/

# 4. Check Node, npm, Nginx, Certbot & MongoDB status
node -v
nginx -v
which certbot || echo "Certbot not installed"
systemctl status mongod --no-pager | head -n 10
```
If port `5300` is already taken by another site, pick a free port (e.g. `5310`) and update it in **both** `backend/.env`, `deploy/pm2/ecosystem.config.cjs`, and `deploy/nginx/sales-crm*.conf`.

---

## 2. Upload Project to `/var/www/sales-crm`
Create isolated folders:
```bash
sudo mkdir -p /var/www/sales-crm /var/www/certbot /var/lib/sales-crm/uploads /var/log/sales-crm /var/backups/sales-crm/mongo
```
Either **git clone** your repo into `/var/www/sales-crm` OR upload from your local Windows PowerShell (excluding `node_modules`, `.env`, and `uploads`):
```powershell
# Run on Windows (optional zip approach)
tar --exclude="node_modules" --exclude=".git" --exclude="backend/.env" --exclude="backend/uploads" --exclude="frontend/dist" -czf sales-crm.tar.gz -C d:\Ber_Projects\Sales_CRM .
scp sales-crm.tar.gz root@179.236.82.88:/tmp/
```
Then on VPS:
```bash
tar -xzf /tmp/sales-crm.tar.gz -C /var/www/sales-crm
rm /tmp/sales-crm.tar.gz
```

---

## 3. Configure Backend `.env` (Production Secrets)
```bash
cp /var/www/sales-crm/deploy/env/backend.production.env.example /var/www/sales-crm/backend/.env
chmod 600 /var/www/sales-crm/backend/.env

# Generate 3 strong unique secrets:
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log('COMM_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```
Edit `/var/www/sales-crm/backend/.env`:
```bash
nano /var/www/sales-crm/backend/.env
```
Set:
- `MONGO_URI` — isolated `sales_crm` database (Atlas replica set recommended, or local MongoDB with auth + dedicated user on `sales_crm` ONLY).
- `CLIENT_ORIGINS=https://crm.thebermedia.com`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COMM_ENCRYPTION_KEY` (the 3 values generated above).
- `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `UPLOAD_DIR=/var/lib/sales-crm/uploads`.
- Your real `SMTP_*` and `NOTIFY_EMAILS` values (copy from your local `backend/.env` securely — never commit).

---

## 4. Install Dependencies, Build Frontend & Create Admin
```bash
# Backend
cd /var/www/sales-crm/backend
npm ci --omit=dev

# One-time Admin account (only if production sales_crm DB has no Admin yet)
node src/scripts/setupAdmin.js --name "Your Admin Name" --email "admin@thebermedia.com" --password "StrongUniquePassword!"

# Frontend build (production dist/)
cd /var/www/sales-crm/frontend
npm ci
npm run build
```

---

## 5. Start API with PM2 (Isolated Process)
```bash
pm2 start /var/www/sales-crm/deploy/pm2/ecosystem.config.cjs --env production
pm2 save

# Verify ONLY sales-crm-api is healthy (other 5-6 sites untouched)
pm2 list
curl -s http://127.0.0.1:5300/api/ready
```
Expect `200` with MongoDB ready.

---

## 6. Nginx & SSL Certificate (Zero Downtime for Other Sites)
```bash
# Step A: Install HTTP-only bootstrap config first so `nginx -t` passes cleanly
sudo cp /var/www/sales-crm/deploy/nginx/sales-crm.http.conf /etc/nginx/sites-available/sales-crm.conf
sudo ln -sf /etc/nginx/sites-available/sales-crm.conf /etc/nginx/sites-enabled/sales-crm.conf

# ALWAYS test config before reload (NEVER restart nginx on shared VPS)
sudo nginx -t && sudo systemctl reload nginx

# Step B: Issue Let's Encrypt SSL for crm.thebermedia.com
sudo certbot --nginx -d crm.thebermedia.com

# Step C: Replace with hardened HTTPS config (http2 on, HSTS, X-Robots-Tag noindex)
sudo cp /var/www/sales-crm/deploy/nginx/sales-crm.conf /etc/nginx/sites-available/sales-crm.conf
sudo nginx -t && sudo systemctl reload nginx
```
Verify:
```bash
curl -s https://crm.thebermedia.com/api/health
curl -s https://crm.thebermedia.com/api/ready
curl -I https://crm.thebermedia.com | grep -i x-robots-tag
```
Expect `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`.

---

## 7. Post-Deploy Setup (Inside `https://crm.thebermedia.com`)
1. Sign in as **Admin**.
2. Go to **Settings → General Settings** and save your company letterhead footer (`BER Services Private Limited`, `www.thebermedia.com`, `+91 8527335977`, `sales@thebermedia.com`, office address) — plus bank details/GSTIN/signatory if needed.
3. Add **Salespeople / Managers**, register each of your **5–6 Websites**, and put each website's one-time `CRM_API_KEY` + `CRM_BASE_URL=https://crm.thebermedia.com` into that website's **backend** `.env` (restart only that website's API when connecting).

---

## 8. Daily MongoDB Backup (Isolated to `sales_crm` Only)
```cron
0 2 * * * MONGO_URI="mongodb://..." /var/www/sales-crm/deploy/scripts/backup-mongo.sh >> /var/log/sales-crm/backup.log 2>&1
```

## 9. Rollback
```bash
cd /var/www/sales-crm
git checkout <PREVIOUS_TAG>
cd backend && npm ci --omit=dev
cd ../frontend && npm ci && npm run build
pm2 reload sales-crm-api --update-env
```
