#!/usr/bin/env bash
#
# One-click Ghost deployment on Hetzner Cloud with no public SSH.
#
#   * Hetzner Cloud Firewall without a single inbound rule: nothing on the
#     public IP is reachable, not 22, not 80/443.
#   * sshd is stopped and masked on the host. Shell access is Tailscale SSH only.
#   * The blog is published through Tailscale Funnel: an outbound tunnel that
#     gives it HTTPS on <server>.<tailnet>.ts.net, no domain needed.
#
# Usage:  cp .env.example .env   # fill in the two secrets
#         ./deploy.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m ok\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m !!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mERR\033[0m %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' is required. $2"; }

# --- configuration ----------------------------------------------------------

# Reads KEY=VALUE lines without executing the file. Variables already set in
# the environment win over the file.
load_env() {
  local line key value
  [ -f "$1" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; *=*) ;; *) continue ;; esac
    key="${line%%=*}"
    value="${line#*=}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
    if [ -z "${!key+x}" ]; then export "$key=$value"; fi
  done < "$1"
}
load_env "$SCRIPT_DIR/.env"

: "${HCLOUD_TOKEN:?Set HCLOUD_TOKEN (Hetzner Cloud API token, read and write) in .env}"
: "${TS_AUTHKEY:?Set TS_AUTHKEY (Tailscale auth key) in .env}"
export HCLOUD_TOKEN

SERVER_NAME="${SERVER_NAME:-ghost-blog}"
# Tried in order until one can be ordered. cax11 is ARM; every image used here has an arm64 build.
SERVER_TYPES="${SERVER_TYPES:-cx23 cax11 cpx22}"
LOCATION="${LOCATION:-nbg1}"
IMAGE="${IMAGE:-ubuntu-24.04}"
FIREWALL_NAME="${FIREWALL_NAME:-${SERVER_NAME}-fw}"
TAILNET_DOMAIN="${TAILNET_DOMAIN:-}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-900}"

need hcloud "See https://github.com/hetznercloud/cli#installation"
need jq "Install it with your package manager."
need curl ""

[[ "$SERVER_NAME" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]] \
  || die "SERVER_NAME must be a DNS label (lowercase letters, digits, dashes): '$SERVER_NAME'"
[[ "$TS_AUTHKEY" =~ ^tskey-[A-Za-z0-9_-]+$ ]] \
  || die "TS_AUTHKEY does not look like a Tailscale auth key (tskey-auth-...)"

USER_DATA="$(mktemp)"
CREATE_LOG="$(mktemp)"
trap 'rm -f "$USER_DATA" "$CREATE_LOG"' EXIT

# --- preflight --------------------------------------------------------------

hcloud server list -o noheader >/dev/null 2>&1 \
  || die "The Hetzner API rejected HCLOUD_TOKEN."

if hcloud server describe "$SERVER_NAME" >/dev/null 2>&1; then
  die "Server '$SERVER_NAME' already exists. Run ./destroy.sh first or pick another SERVER_NAME."
fi

# --- firewall: no inbound rules means all inbound traffic is dropped ----------

if hcloud firewall describe "$FIREWALL_NAME" >/dev/null 2>&1; then
  inbound="$(hcloud firewall describe "$FIREWALL_NAME" -o json \
    | jq '[.rules[]? | select(.direction == "in")] | length')"
  [ "$inbound" = "0" ] \
    || die "Firewall '$FIREWALL_NAME' exists and has $inbound inbound rule(s). Refusing to reuse it."
  ok "Reusing firewall '$FIREWALL_NAME' (no inbound rules)"
else
  hcloud firewall create --name "$FIREWALL_NAME" --label app=ghost >/dev/null
  ok "Firewall '$FIREWALL_NAME' created (no inbound rules)"
fi

# --- server -------------------------------------------------------------------

sed -e "s|__TS_AUTHKEY__|${TS_AUTHKEY}|g" \
    -e "s|__SERVER_NAME__|${SERVER_NAME}|g" \
    "$SCRIPT_DIR/cloud-init.yaml" > "$USER_DATA"
if grep -q '__[A-Z_]*__' "$USER_DATA"; then
  die "cloud-init.yaml still contains an unfilled placeholder."
fi

created_type=""
for type in $SERVER_TYPES; do
  log "Creating server '$SERVER_NAME' ($type, $LOCATION, $IMAGE)"
  # Output goes to a file: without an SSH key hcloud prints a generated root
  # password, which has no business in a terminal scrollback.
  if hcloud server create \
       --name "$SERVER_NAME" \
       --type "$type" \
       --image "$IMAGE" \
       --location "$LOCATION" \
       --firewall "$FIREWALL_NAME" \
       --user-data-from-file "$USER_DATA" \
       --label app=ghost >"$CREATE_LOG" 2>&1; then
    created_type="$type"
    break
  fi
  warn "Could not order a $type: $(grep -vi 'password' "$CREATE_LOG" | tail -n 1)"
done
[ -n "$created_type" ] \
  || die "No server type from '$SERVER_TYPES' could be created in $LOCATION. Set SERVER_TYPES or LOCATION in .env."

PUBLIC_IP="$(hcloud server ip "$SERVER_NAME")"
ok "Server created ($created_type, public IP $PUBLIC_IP)"

# --- wait for the blog ------------------------------------------------------------

if [ -z "$TAILNET_DOMAIN" ]; then
  for ts in tailscale tailscale.exe; do
    if command -v "$ts" >/dev/null 2>&1; then
      TAILNET_DOMAIN="$("$ts" status --json 2>/dev/null | tr -d '\r' | jq -r '.MagicDNSSuffix // empty' 2>/dev/null || true)"
      [ -n "$TAILNET_DOMAIN" ] && break
    fi
  done
fi

ready=0
if [ -n "$TAILNET_DOMAIN" ]; then
  URL="https://${SERVER_NAME}.${TAILNET_DOMAIN}"
  log "Waiting for $URL"
  log "First boot takes 3-5 minutes; the public DNS record for Funnel can take up to 10 more."
  deadline=$((SECONDS + WAIT_TIMEOUT))
  while [ "$SECONDS" -lt "$deadline" ]; do
    if curl -fsS -o /dev/null --max-time 10 "$URL" 2>/dev/null; then
      ready=1
      break
    fi
    printf '.'
    sleep 10
  done
  printf '\n'
else
  URL="https://${SERVER_NAME}.<your-tailnet>.ts.net"
  warn "Tailnet domain unknown (no local tailscale CLI and no TAILNET_DOMAIN in .env), so readiness is not checked."
fi

# --- prove that nothing is exposed --------------------------------------------------

if command -v nc >/dev/null 2>&1; then
  for port in 22 80 443 2368; do
    if nc -z -w 3 "$PUBLIC_IP" "$port" >/dev/null 2>&1; then
      warn "Port $port on $PUBLIC_IP is reachable from the internet. That should not happen."
    else
      ok "Public $PUBLIC_IP:$port is closed"
    fi
  done
fi

# --- summary --------------------------------------------------------------------

echo
if [ "$ready" = "1" ]; then
  ok "Ghost is up"
elif [ -z "$TAILNET_DOMAIN" ]; then
  warn "The server is provisioning. Give it about 5 minutes, then open the URL below."
else
  warn "Ghost did not answer within ${WAIT_TIMEOUT}s. If a '$SERVER_NAME' already existed in the"
  warn "tailnet, the machine got a suffixed name and the URL differs. Otherwise check the log."
fi
cat <<EOF

  Blog    $URL
  Admin   $URL/ghost   <- create the owner account now, the setup page is public until you do
  SSH     ssh root@$SERVER_NAME   (from any device in your tailnet; Tailscale authenticates you)
  Log     ssh root@$SERVER_NAME tail -n 50 /var/log/ghost-bootstrap.log
  Remove  ./destroy.sh

EOF
