# Ghost on GCP: one-click deploy

`deploy.sh` deploys a [Ghost](https://ghost.org) blog to Google Cloud with one command. The server has no public SSH: port 22 accepts connections only from Google's IAP range, so it can be reached only through an IAP tunnel.

## Architecture

```
Internet ──443/80──► Static IP ──► VM (Debian 12, own VPC)
                                     ├─ Caddy: HTTPS, Let's Encrypt certificate
                                     └─ Ghost 6 ──private IP──► Cloud SQL for MySQL 8 (no public IP)
You ──gcloud ssh --tunnel-through-iap──► IAP (35.235.240.0/20) ──22──► VM
```

- **Dedicated VPC.** The project's `default` network usually has an SSH rule open to the world, so it isn't used. Firewall: `22` from the IAP range only, `80/443` from anywhere.
- **SSH.** Goes through IAP with OS Login. Project-wide SSH keys are blocked on the VM.
- **Database.** Cloud SQL for MySQL 8, the only database Ghost supports in production. It has a private IP only, via private services access, plus daily backups.
- **Secrets.** The database password is generated once into Secret Manager. The VM reads it at boot with its own service account, which can read only that secret. The password is never stored in instance metadata.
- **Data.** Uploaded images, themes and TLS certificates live on a separate persistent disk that is kept when the VM is recreated.
- **HTTPS.** Without a domain, the site is served at `https://<ip-with-dashes>.sslip.io`, which resolves to the static IP with no DNS setup, and Caddy gets a real certificate for it.

## Requirements

- `gcloud` CLI, logged in (`gcloud auth login`), with a project that has billing enabled
- Owner or Editor role on the project, plus IAP-secured Tunnel User for SSH
- `openssl` and `curl`

## Deploy

```bash
gcloud config set project <project-id>
./cloud/deploy.sh
```

When it finishes, it prints the blog URL, the admin URL (`/ghost`) and the SSH command. Open the admin URL right away to create the owner account, since anyone can claim it until then. A first run takes about 15 minutes, mostly waiting for Cloud SQL.

To use your own domain:

```bash
DOMAIN=blog.example.com ./cloud/deploy.sh
```

Point the domain's A record at the printed IP. Caddy gets the certificate as soon as DNS resolves.

The script is idempotent. Re-running it keeps existing resources, applies changed settings and restarts the VM.

Settings can be overridden through the environment (see `env.sh`): `PROJECT_ID`, `REGION`, `ZONE`, `NAME` (prefix of all resources), `DOMAIN`, `GHOST_IMAGE`, `MACHINE_TYPE`, `SQL_TIER`, `CONTENT_DISK_SIZE`.

## Access the server

```bash
gcloud compute ssh ghost-vm --zone=europe-central2-a --tunnel-through-iap
sudo docker compose -f /opt/ghost/compose.yml logs -f ghost
```

A direct `ssh <public-ip>` times out, because the firewall drops port 22 from anywhere except IAP.

## Remove

```bash
./cloud/destroy.sh
```

This deletes everything, including the database and uploaded content. After deleting Cloud SQL, Google can keep the VPC peering in use for a while. If the peering or network deletion fails, run `destroy.sh` again later.

## Limitations

- No SMTP is configured, so staff invites, password resets and newsletters don't work. For the same reason, email device verification for admin logins is turned off. To enable email, add Ghost `mail__*` settings to the compose file in `vm-startup.sh`.
- Single VM, which matches Ghost: it supports only one instance per site.
