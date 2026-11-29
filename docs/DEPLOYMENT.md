# Vaultify – Deployment & Infrastructure Specification

## 1. Target Infrastructure

Vaultify is designed to be deployed across modern containerized cloud platforms (Kubernetes, AWS ECS, Google Cloud Run, or Docker Compose on hardened Linux nodes).

### Production Network Topology
```
Internet
   │
   ▼
Cloudflare / CDN & WAF (DDoS Shield, Strict SSL, Bot Management)
   │
   ▼
Reverse Proxy / Ingress (Nginx / Caddy with TLS 1.3 & HSTS)
   ├───▶ Frontend Static Asset Container (Nginx Alpine)
   └───▶ Backend API Cluster (Node.js Express Containers)
              │
              ▼ (Private VPC Network Only)
         PostgreSQL 16 Cluster (Encrypted at rest with LUKS/KMS)
```

---

## 2. Hardening Checklist

### Environment & Secrets Management
- Zero secrets committed to git (strictly validated in CI/CD).
- Secrets injected via AWS Secrets Manager, HashiCorp Vault, or Doppler.
- Database access limited to private subnets with mutual TLS (mTLS).

### Application Security Headers
- `Strict-Transport-Security`: `max-age=63072000; includeSubDomains; preload`
- `Content-Security-Policy`: Disallow `unsafe-eval` and unapproved CDN origins.
- `X-Frame-Options`: `DENY`
- `X-Content-Type-Options`: `nosniff`
- `Referrer-Policy`: `no-referrer`

### Container Hardening
- Run Node.js and Nginx as non-root users (`USER node`).
- Read-only root filesystem where feasible.
- Minimal Alpine/Distroless base images.

---

## 3. Docker Compose Orchestration

The root [docker-compose.yml](file:///c:/Project/VAULTIFY/docker-compose.yml) provides complete multi-container orchestration for the production stack:

- **PostgreSQL 16**: Hardened database with persistent volume and `pg_isready` healthcheck.
- **Backend API**: Multi-stage Alpine container running as non-root `USER node` on port 5000.
- **Frontend SPA**: Multi-stage Alpine container built with Vite and served by Nginx on port 3000 with CSP and security headers.

### Deployment Commands

```bash
# 1. Review and configure environment variables
cp .env.example .env

# 2. Build and launch all services in detached mode
docker compose up --build -d

# 3. Check service health status
docker compose ps

# 4. View real-time security logs
docker compose logs -f backend
```

### Health Verification
```bash
curl -f http://localhost:5000/api/health
```
Expected response:
```json
{
  "success": true,
  "message": "Vaultify API is running",
  "version": "1.0.0"
}
```

