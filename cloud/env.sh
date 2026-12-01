# Shared settings of the cloud/*.sh scripts. Sourced, not run.
# Every value can be overridden from the environment, e.g. `DOMAIN=blog.example.com ./deploy.sh`.

# GCP project: defaults to the active gcloud project
export PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
export REGION="${REGION:-europe-central2}"
export ZONE="${ZONE:-$REGION-a}"

# Prefix of every created resource, so several blogs can live in one project
export NAME="${NAME:-ghost}"

# Own domain (its A record must point to the static IP printed by deploy.sh).
# Empty: <ip-with-dashes>.sslip.io, which resolves to the IP with no DNS setup.
export DOMAIN="${DOMAIN:-}"

export GHOST_IMAGE="${GHOST_IMAGE:-ghost:6}"
export MACHINE_TYPE="${MACHINE_TYPE:-e2-small}"
export CONTENT_DISK_SIZE="${CONTENT_DISK_SIZE:-10GB}"
export SQL_TIER="${SQL_TIER:-db-g1-small}"

# Derived names
export NETWORK="$NAME-net"
export SUBNET="$NAME-subnet"
export SUBNET_RANGE="10.10.0.0/24"
export PSA_RANGE="$NAME-psa-range"          # private services access range for Cloud SQL
export IP_NAME="$NAME-ip"
export VM="$NAME-vm"
export CONTENT_DISK="$NAME-content"
export SQL_INSTANCE="$NAME-db"
export DB_NAME="ghost"
export DB_USER="ghost"
export DB_SECRET="$NAME-db-password"
export SA_NAME="$NAME-vm-sa"
export SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
export TAG="$NAME-server"

# Google's IAP TCP forwarding range: the only source allowed to reach port 22
export IAP_RANGE="35.235.240.0/20"

if [ -z "$PROJECT_ID" ]; then
    echo "No GCP project: run 'gcloud config set project <id>' or export PROJECT_ID" >&2
    exit 1
fi

gcloud() { command gcloud --project="$PROJECT_ID" --quiet "$@"; }
log() { echo ">>> $*" >&2; }
# Runs a gcloud describe command silently: success means the resource exists
exists() { gcloud "$@" >/dev/null 2>&1; }
