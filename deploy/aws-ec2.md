# Hosting GreenAlert Live on AWS EC2

This guide deploys all three services (`frontend`, `backend`, `ai-service`) plus a Caddy reverse proxy on a single AWS EC2 instance.

## 1. Launch an EC2 instance
- **AMI:** Ubuntu Server 24.04 LTS
- **Instance type:** `t3.small` (2 vCPU, 2 GB RAM) or `t3.medium` (recommended for building Next.js smoothly)
- **Security Group inbound rules:**
  - `22` (SSH) — your IP
  - `80` (HTTP) — `0.0.0.0/0`
  - `443` (HTTPS) — `0.0.0.0/0` (if using a custom domain)

## 2. Install Docker & Docker Compose on EC2
```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER
newgrp docker
```

## 3. Clone and configure
```bash
git clone https://github.com/ryuma04/green-alert.git
cd green-alert
cp .env.aws.example .env
```
Edit `.env` and set `YOUR_EC2_PUBLIC_IP` (or your domain name for automatic HTTPS).

## 4. Build and start
```bash
docker compose --profile proxy up -d --build
```

Open `http://YOUR_EC2_PUBLIC_IP` (or `https://yourdomain.com`).

## 5. Useful commands
```bash
# View logs
docker compose --profile proxy logs -f

# Reset in-memory demo state
docker compose restart backend

# Stop everything
docker compose --profile proxy down
```
