# Ghost on Hetzner Cloud with no public SSH

`./deploy.sh` creates a server, installs Ghost on it and publishes the blog over HTTPS.
The server accepts **no inbound connections at all**: not SSH, not HTTP. Both the blog and
the shell are reached through tunnels the server opens outwards.

| Concern | How it is solved |
|---|---|
| Provider | Hetzner Cloud, driven by the `hcloud` CLI |
| Provisioning | cloud-init (`cloud-init.yaml`), nothing is done over SSH |
| Ghost | `ghost:6-alpine` + `mysql:8.0` with Docker Compose |
| Shell access | Tailscale SSH. `sshd` is stopped and masked |
| Public HTTPS | Tailscale Funnel on `https://<server>.<tailnet>.ts.net`, no domain needed |
| Inbound traffic | Hetzner Cloud Firewall with zero inbound rules, plus `ufw default deny` on the host |

```
 readers ──HTTPS──▶ Tailscale Funnel ──┐
                                       │  WireGuard tunnel,
 you ──ssh──▶ your tailnet ────────────┤  opened by the server (outbound)
                                       ▼
        ┌─ Hetzner Cloud Firewall: 0 inbound rules ─────────┐
        │  tailscaled   SSH server + HTTPS reverse proxy    │
        │      └──▶ 127.0.0.1:2368   ghost ──▶ mysql        │
        │  sshd stopped and masked, ufw denies inbound      │
        └───────────────────────────────────────────────────┘
```

## Prerequisites

**On your machine:** `bash`, [`hcloud`](https://github.com/hetznercloud/cli#installation), `jq`, `curl`
(`nc` is optional and used for the port check). Linux, macOS or WSL.

**Hetzner:** a project and an API token with read and write access.

**Tailscale**, once per tailnet (the free Personal plan is enough):

1. In the admin console open **DNS**, make sure MagicDNS is on and enable **HTTPS Certificates**.
2. Open **Access controls**, expand **Funnel** and choose **Add Funnel to policy**.
3. Open **Settings → Keys** and generate an auth key: not reusable, not ephemeral, no tags.
4. Install Tailscale on your own machine and sign in. This is your SSH tunnel client.

The key is left untagged on purpose. The server then belongs to your user, and the default
policy already lets you SSH into your own devices. A tagged server needs an extra `ssh` rule.

## Deploy

```bash
cp .env.example .env    # put HCLOUD_TOKEN and TS_AUTHKEY in
./deploy.sh
```

The script waits until the blog answers and prints its URL. The first boot takes 3 to 5 minutes;
the public DNS record for a new Funnel name can take up to 10 more.

**Open `<url>/ghost` straight away and create the owner account.** Until then the setup page is
open to whoever finds it first.

## Verify

`deploy.sh` probes ports 22, 80, 443 and 2368 on the public IP at the end. By hand:

```bash
nc -zv -w 3 "$(hcloud server ip ghost-blog)" 22      # times out
ssh root@ghost-blog                                   # works from a tailnet device
```

## Access

```bash
ssh root@ghost-blog
ssh root@ghost-blog tail -f /var/log/ghost-bootstrap.log
ssh root@ghost-blog docker compose --project-directory /opt/ghost logs -f ghost
```

An ordinary OpenSSH client is enough; Tailscale does the authentication, so there are no keys to
manage. The default policy uses check mode, which asks you to re-authenticate in the browser
from time to time.

## Remove

```bash
./destroy.sh
```

Then delete the machine in the Tailscale admin console. If you skip that, the next deployment
under the same name gets a `-1` suffix in its URL.

## Design notes

- **Why a tunnel product and not a bastion.** The task rules out public SSH. With Tailscale the
  server dials out, so no port has to be opened for anyone, and access is tied to an identity
  instead of a key file. On AWS the native equivalent is SSM Session Manager, on GCP it is IAP
  TCP forwarding.
- **Why Funnel for HTTP.** Only SSH has to go through a tunnel, and opening 443 would satisfy the
  task. Routing the blog through the tunnel as well means the firewall has no inbound rules at
  all, and TLS comes for free without owning a domain.
- **Three independent layers.** Provider firewall, host firewall, and no `sshd` running. Any one
  of them alone keeps port 22 closed.
- **Portable.** Everything after "create a server" lives in `cloud-init.yaml`. Moving to another
  provider means replacing the `hcloud` calls in `deploy.sh`.

## Trade-offs and limits

- **Funnel** is still in beta, serves only on `*.ts.net` names and ports 443, 8443 and 10000, and
  has bandwidth limits that cannot be configured. For a custom domain or real traffic, Cloudflare
  Tunnel in the same Compose file is the drop-in alternative.
- **The auth key travels in user data**, which stays readable from inside the server. Use a
  single-use key: once the server has joined, the key is worthless. The file copy is deleted
  after use. Database passwords are generated on the server and never leave it.
- **Root password.** Without an SSH key Hetzner generates a root password and e-mails it to the
  account owner. It is only usable at Hetzner's web console, which is the break-glass path if
  Tailscale is ever unavailable.
- **No SMTP.** Ghost's e-mailed sign-in code is switched off (`security__staffDeviceVerification`)
  because there is no mail transport. Configure `mail__*` and remove that line before real use.
- **Node key expiry.** Keys of user-owned machines expire (180 days by default). For a long-lived
  blog disable key expiry for the machine, or move to a tagged key with an explicit `ssh` rule.
- **Not covered:** backups, updates of the Ghost image, monitoring.
