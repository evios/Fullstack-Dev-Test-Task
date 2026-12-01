#!/usr/bin/env bash
# Deletes everything deploy.sh created, including the blog's database and uploaded content.
#   ./destroy.sh          asks for confirmation
#   ./destroy.sh --yes    no questions
set -uo pipefail   # no -e: keep going when something is already gone
cd "$(dirname "$0")" || exit 1
source ./env.sh

if [ "${1:-}" != "--yes" ]; then
    read -r -p "Delete the Ghost blog '$NAME' in project $PROJECT_ID, including all its data? [y/N] " answer
    [ "$answer" = "y" ] || exit 1
fi

log "Deleting VM and content disk"
gcloud compute instances delete "$VM" --zone="$ZONE"
gcloud compute disks delete "$CONTENT_DISK" --zone="$ZONE"

log "Deleting Cloud SQL instance"
gcloud sql instances delete "$SQL_INSTANCE"

log "Deleting network resources"
gcloud compute addresses delete "$IP_NAME" --region="$REGION"
gcloud compute firewall-rules delete "$NAME-allow-ssh-iap" "$NAME-allow-web"
gcloud services vpc-peerings delete --service=servicenetworking.googleapis.com --network="$NETWORK"
gcloud compute addresses delete "$PSA_RANGE" --global
gcloud compute networks subnets delete "$SUBNET" --region="$REGION"
gcloud compute networks delete "$NETWORK"

log "Deleting secret and service account"
gcloud secrets delete "$DB_SECRET"
for role in roles/logging.logWriter roles/monitoring.metricWriter; do
    gcloud projects remove-iam-policy-binding "$PROJECT_ID" \
        --member="serviceAccount:$SA_EMAIL" --role="$role" --condition=None >/dev/null
done
gcloud iam service-accounts delete "$SA_EMAIL"

log "Done"
