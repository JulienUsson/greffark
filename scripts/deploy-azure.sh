#!/usr/bin/env bash
set -euo pipefail

LOCATION="${LOCATION:-francecentral}"
RG="${RG:-greffark}"
IMAGE="${IMAGE:-ghcr.io/julienusson/greffark:latest}"
STATE="${STATE:-$HOME/greffark-azure.env}"

if [ -f "$STATE" ]; then
  # shellcheck disable=SC1090
  source "$STATE"
fi
SUFFIX="${SUFFIX:-$(openssl rand -hex 3)}"
PG_SERVER="${PG_SERVER:-greffark-db-$SUFFIX}"
PG_PASSWORD="${PG_PASSWORD:-$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)Aa1}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)}"
SESSION_SECRET="${SESSION_SECRET:-$(openssl rand -hex 32)}"
(
  umask 077
  cat > "$STATE" <<EOF
SUFFIX=$SUFFIX
PG_SERVER=$PG_SERVER
PG_PASSWORD=$PG_PASSWORD
ADMIN_PASSWORD=$ADMIN_PASSWORD
SESSION_SECRET=$SESSION_SECRET
EOF
)

az config set extension.use_dynamic_install=yes_without_prompt > /dev/null
echo "Abonnement : $(az account show --query name -o tsv)"

for ns in Microsoft.App Microsoft.DBforPostgreSQL Microsoft.OperationalInsights; do
  az provider register --namespace "$ns" --wait > /dev/null
done

echo "1/5 Groupe de ressources $RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none

echo "2/5 Base PostgreSQL $PG_SERVER (quelques minutes)"
if ! az postgres flexible-server show -g "$RG" -n "$PG_SERVER" -o none 2> /dev/null; then
  az postgres flexible-server create -g "$RG" -n "$PG_SERVER" -l "$LOCATION" \
    --version 16 --tier Burstable --sku-name Standard_B1ms --storage-size 32 \
    --admin-user greffark --admin-password "$PG_PASSWORD" \
    --public-access 0.0.0.0 --yes -o none
fi
az postgres flexible-server db create -g "$RG" -s "$PG_SERVER" -d greffark -o none
DATABASE_URL="postgres://greffark:$PG_PASSWORD@$PG_SERVER.postgres.database.azure.com:5432/greffark?sslmode=require"

echo "3/5 Environnement Container Apps"
if ! az containerapp env show -g "$RG" -n greffark-env -o none 2> /dev/null; then
  az containerapp env create -g "$RG" -n greffark-env -l "$LOCATION" --logs-destination none -o none
fi

echo "4/5 Application Greffark"
SECRETS=(db-url="$DATABASE_URL" admin-password="$ADMIN_PASSWORD" session-secret="$SESSION_SECRET")
ENV_VARS=(DATABASE_URL=secretref:db-url ADMIN_PASSWORD=secretref:admin-password SESSION_SECRET=secretref:session-secret)
if ! az containerapp show -g "$RG" -n greffark -o none 2> /dev/null; then
  az containerapp create -g "$RG" -n greffark --environment greffark-env \
    --image "$IMAGE" --target-port 3000 --ingress external \
    --min-replicas 1 --max-replicas 1 --cpu 0.5 --memory 1.0Gi \
    --secrets "${SECRETS[@]}" --env-vars "${ENV_VARS[@]}" -o none
else
  az containerapp secret set -g "$RG" -n greffark --secrets "${SECRETS[@]}" -o none
fi
FQDN="$(az containerapp show -g "$RG" -n greffark --query properties.configuration.ingress.fqdn -o tsv)"

echo "5/5 Adresse publique"
az containerapp update -g "$RG" -n greffark --image "$IMAGE" \
  --set-env-vars "${ENV_VARS[@]}" PUBLIC_URL="https://$FQDN" -o none

echo
echo "Greffark est en ligne : https://$FQDN"
echo "Administration : https://$FQDN/admin"
echo "Mot de passe administrateur : $ADMIN_PASSWORD"
echo "(mots de passe gardés dans $STATE ; relancer ce script met Greffark à jour)"
