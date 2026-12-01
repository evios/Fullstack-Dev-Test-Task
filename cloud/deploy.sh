#!/usr/bin/env bash
# One-click deploy of a Ghost blog to GCP. Safe to re-run: existing resources are kept,
# the VM picks up the new settings and restarts.
#
#   gcloud auth login && gcloud config set project <project-id>
#   ./deploy.sh                              # https://<ip>.sslip.io
#   DOMAIN=blog.example.com ./deploy.sh      # own domain (A record -> printed IP)
#
# Layout: Compute Engine VM in its own VPC with only ports 80/443 open to the internet.
# SSH (22) is allowed only from Google's IAP range, so the only way in is an IAP tunnel:
#   gcloud compute ssh ghost-vm --zone <zone> --tunnel-through-iap
# Ghost stores its data in Cloud SQL for MySQL 8, reachable only on a private IP inside the VPC.
set -euo pipefail
cd "$(dirname "$0")"
source ./env.sh

log "Project $PROJECT_ID, region $REGION, zone $ZONE, prefix $NAME"

log "Enabling APIs"
gcloud services enable \
    compute.googleapis.com \
    sqladmin.googleapis.com \
    servicenetworking.googleapis.com \
    secretmanager.googleapis.com \
    iap.googleapis.com

### Network ###
# A dedicated VPC: the project's default network usually has a default-allow-ssh rule open to 0.0.0.0/0
if ! exists compute networks describe "$NETWORK"; then
    log "Creating VPC $NETWORK"
    gcloud compute networks create "$NETWORK" --subnet-mode=custom
fi
if ! exists compute networks subnets describe "$SUBNET" --region="$REGION"; then
    gcloud compute networks subnets create "$SUBNET" \
        --network="$NETWORK" --region="$REGION" --range="$SUBNET_RANGE" \
        --enable-private-ip-google-access
fi

if ! exists compute firewall-rules describe "$NAME-allow-ssh-iap"; then
    log "Firewall: SSH only from IAP"
    gcloud compute firewall-rules create "$NAME-allow-ssh-iap" \
        --network="$NETWORK" --direction=INGRESS --action=allow --rules=tcp:22 \
        --source-ranges="$IAP_RANGE" --target-tags="$TAG"
fi
if ! exists compute firewall-rules describe "$NAME-allow-web"; then
    log "Firewall: HTTP/HTTPS from anywhere"
    gcloud compute firewall-rules create "$NAME-allow-web" \
        --network="$NETWORK" --direction=INGRESS --action=allow --rules=tcp:80,tcp:443 \
        --source-ranges=0.0.0.0/0 --target-tags="$TAG"
fi

# Private services access: lets Cloud SQL get a private IP inside our VPC
if ! exists compute addresses describe "$PSA_RANGE" --global; then
    log "Reserving private services access range"
    gcloud compute addresses create "$PSA_RANGE" \
        --global --purpose=VPC_PEERING --prefix-length=20 --network="$NETWORK"
fi
if ! gcloud services vpc-peerings list --network="$NETWORK" --format="value(peering)" \
        | grep -q servicenetworking; then
    log "Peering VPC with Google services (takes a minute)"
    gcloud services vpc-peerings connect \
        --service=servicenetworking.googleapis.com --ranges="$PSA_RANGE" --network="$NETWORK"
fi

if ! exists compute addresses describe "$IP_NAME" --region="$REGION"; then
    log "Reserving static IP"
    gcloud compute addresses create "$IP_NAME" --region="$REGION"
fi
IP="$(gcloud compute addresses describe "$IP_NAME" --region="$REGION" --format='value(address)')"
SITE_HOST="${DOMAIN:-${IP//./-}.sslip.io}"

### Database ###
if ! exists secrets describe "$DB_SECRET"; then
    log "Generating database password in Secret Manager"
    openssl rand -hex 24 | tr -d '\n' | gcloud secrets create "$DB_SECRET" --data-file=-
fi
DB_PASSWORD="$(gcloud secrets versions access latest --secret="$DB_SECRET")"

if ! exists sql instances describe "$SQL_INSTANCE"; then
    log "Creating Cloud SQL MySQL 8 instance, private IP only (takes ~10 minutes)"
    gcloud sql instances create "$SQL_INSTANCE" \
        --database-version=MYSQL_8_0 \
        --edition=enterprise \
        --tier="$SQL_TIER" \
        --region="$REGION" \
        --network="projects/$PROJECT_ID/global/networks/$NETWORK" \
        --no-assign-ip \
        --storage-auto-increase \
        --backup-start-time=03:00
fi
if ! exists sql databases describe "$DB_NAME" --instance="$SQL_INSTANCE"; then
    gcloud sql databases create "$DB_NAME" --instance="$SQL_INSTANCE" \
        --charset=utf8mb4 --collation=utf8mb4_0900_ai_ci
fi
# Create the user, or reset its password so it always matches the secret
if gcloud sql users list --instance="$SQL_INSTANCE" --format="value(name)" | grep -qx "$DB_USER"; then
    gcloud sql users set-password "$DB_USER" --instance="$SQL_INSTANCE" --host=% --password="$DB_PASSWORD"
else
    gcloud sql users create "$DB_USER" --instance="$SQL_INSTANCE" --host=% --password="$DB_PASSWORD"
fi
DB_HOST="$(gcloud sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')"

### VM ###
if ! exists iam service-accounts describe "$SA_EMAIL"; then
    log "Creating VM service account"
    gcloud iam service-accounts create "$SA_NAME" --display-name="$NAME VM"
    sleep 10  # IAM propagation
fi
# Least privilege: read this one secret, write logs and metrics
gcloud secrets add-iam-policy-binding "$DB_SECRET" \
    --member="serviceAccount:$SA_EMAIL" --role=roles/secretmanager.secretAccessor >/dev/null
for role in roles/logging.logWriter roles/monitoring.metricWriter; do
    gcloud projects add-iam-policy-binding "$PROJECT_ID" \
        --member="serviceAccount:$SA_EMAIL" --role="$role" --condition=None >/dev/null
done

if ! exists compute disks describe "$CONTENT_DISK" --zone="$ZONE"; then
    gcloud compute disks create "$CONTENT_DISK" --zone="$ZONE" --size="$CONTENT_DISK_SIZE" --type=pd-balanced
fi

METADATA="site-host=$SITE_HOST,db-host=$DB_HOST,db-name=$DB_NAME,db-user=$DB_USER,db-secret=$DB_SECRET,ghost-image=$GHOST_IMAGE,enable-oslogin=TRUE,block-project-ssh-keys=TRUE"

if ! exists compute instances describe "$VM" --zone="$ZONE"; then
    log "Creating VM $VM"
    gcloud compute instances create "$VM" \
        --zone="$ZONE" \
        --machine-type="$MACHINE_TYPE" \
        --subnet="$SUBNET" \
        --address="$IP" \
        --tags="$TAG" \
        --image-family=debian-12 --image-project=debian-cloud \
        --boot-disk-size=20GB --boot-disk-type=pd-balanced \
        --disk="name=$CONTENT_DISK,device-name=ghost-content,mode=rw,auto-delete=no" \
        --service-account="$SA_EMAIL" --scopes=cloud-platform \
        --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
        --metadata="$METADATA" \
        --metadata-from-file=startup-script=vm-startup.sh
else
    log "Updating VM $VM and restarting it to apply"
    gcloud compute instances add-metadata "$VM" --zone="$ZONE" \
        --metadata="$METADATA" --metadata-from-file=startup-script=vm-startup.sh
    gcloud compute instances reset "$VM" --zone="$ZONE"
fi

### Wait until the blog answers over HTTPS ###
URL="https://$SITE_HOST"
log "Waiting for $URL (Docker install, image pull, first Ghost migration: ~3-5 minutes)"
for _ in $(seq 1 60); do
    if curl -sf -o /dev/null --max-time 10 "$URL"; then
        break
    fi
    sleep 10
done

if curl -sf -o /dev/null --max-time 10 "$URL"; then
    log "Ghost is up"
else
    log "Ghost did not answer yet. Check the VM log:"
    log "  gcloud compute ssh $VM --zone=$ZONE --tunnel-through-iap -- sudo journalctl -u google-startup-scripts -e"
fi

cat <<EOF

  Blog:   $URL
  Admin:  $URL/ghost   (first visit creates the owner account; do it right away)
  IP:     $IP${DOMAIN:+   (point the A record of $DOMAIN here)}
  SSH:    gcloud compute ssh $VM --zone=$ZONE --project=$PROJECT_ID --tunnel-through-iap

EOF
