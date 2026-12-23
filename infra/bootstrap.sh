#!/usr/bin/env bash
set -euo pipefail
trap 'echo "Erreur ligne $LINENO : $BASH_COMMAND" >&2' ERR

REPO="${REPO:-JulienUsson/greffark}"
RG="${RG:-greffark}"
LOCATION="${LOCATION:-francecentral}"
GITHUB_APP="${GITHUB_APP:-greffark-github}"
GRAPH=00000003-0000-0000-c000-000000000000
CONTRIBUTOR=b24988ac-6180-42a0-ab88-20f7382dd24c

SUBSCRIPTION=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)
echo "Abonnement : $(az account show --query name -o tsv) ($SUBSCRIPTION)"

PROVIDERS=(Microsoft.App Microsoft.Communication Microsoft.DBforPostgreSQL Microsoft.Storage)
for provider in "${PROVIDERS[@]}"; do
  az provider register --namespace "$provider" --output none
done
echo "Activation des services Azure (jusqu'à une dizaine de minutes la première fois)"
for provider in "${PROVIDERS[@]}"; do
  until [ "$(az provider show --namespace "$provider" --query registrationState -o tsv)" = Registered ]; do
    echo "  $provider : en cours…"
    sleep 15
  done
  echo "  $provider : prêt"
done

echo "Groupe de ressources $RG ($LOCATION)"
az group create --name "$RG" --location "$LOCATION" --output none
RG_ID=$(az group show --name "$RG" --query id -o tsv)

STORAGE=$(az storage account list --resource-group "$RG" --query "[?tags.purpose=='tfstate'].name | [0]" -o tsv)
if [ -z "$STORAGE" ]; then
  STORAGE="greffarktf$(printf '%04x%04x' "$RANDOM" "$RANDOM")"
  echo "Création du stockage de l'état OpenTofu : $STORAGE"
  az storage account create --name "$STORAGE" --resource-group "$RG" --location "$LOCATION" \
    --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 \
    --allow-blob-public-access false --allow-shared-key-access false \
    --tags purpose=tfstate --output none
fi
echo "Stockage de l'état OpenTofu : $STORAGE"
az storage account blob-service-properties update --account-name "$STORAGE" --resource-group "$RG" \
  --enable-versioning true --output none
az storage container-rm create --storage-account "$STORAGE" --resource-group "$RG" --name tfstate --output none
STORAGE_ID=$(az storage account show --name "$STORAGE" --resource-group "$RG" --query id -o tsv)

APP_ID=$(az ad app list --display-name "$GITHUB_APP" --query "[0].appId" -o tsv)
if [ -z "$APP_ID" ]; then
  echo "Création de l'identité GitHub Actions : $GITHUB_APP"
  APP_ID=$(az ad app create --display-name "$GITHUB_APP" --sign-in-audience AzureADMyOrg --query appId -o tsv)
fi
SP_ID=$(az ad sp list --filter "appId eq '$APP_ID'" --query "[0].id" -o tsv)
if [ -z "$SP_ID" ]; then
  SP_ID=$(az ad sp create --id "$APP_ID" --query id -o tsv)
fi

federate() {
  if [ -z "$(az ad app federated-credential list --id "$APP_ID" --query "[?name=='$1'].name" -o tsv)" ]; then
    az ad app federated-credential create --id "$APP_ID" --output none --parameters "{
      \"name\": \"$1\",
      \"issuer\": \"https://token.actions.githubusercontent.com\",
      \"subject\": \"$2\",
      \"audiences\": [\"api://AzureADTokenExchange\"]
    }"
  fi
}
echo "Identité GitHub Actions : $GITHUB_APP ($APP_ID)"
federate github-main "repo:$REPO:ref:refs/heads/main"
federate github-pull-request "repo:$REPO:pull_request"
IMMUTABLE=$(curl -fsSL "https://api.github.com/repos/$REPO" | jq -r '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"')
federate github-main-id "repo:$IMMUTABLE:ref:refs/heads/main"
federate github-pull-request-id "repo:$IMMUTABLE:pull_request"

assign() {
  local role=$1 scope=$2 condition=${3:-}
  if [ -z "$(az role assignment list --assignee "$SP_ID" --role "$role" --scope "$scope" --query "[0].id" -o tsv)" ]; then
    local extra=()
    if [ -n "$condition" ]; then
      extra=(--condition "$condition" --condition-version 2.0)
    fi
    for _ in 1 2 3 4 5 6; do
      if az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
        --role "$role" --scope "$scope" "${extra[@]}" --output none; then
        return
      fi
      echo "Nouvel essai dans 20 s (l'identité met parfois un moment à apparaître)"
      sleep 20
    done
    exit 1
  fi
}
ONLY_CONTRIBUTOR="((!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$CONTRIBUTOR})) AND ((!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$CONTRIBUTOR}))"
echo "Droits de l'identité GitHub Actions"
assign Contributor "$RG_ID"
assign "Role Based Access Control Administrator" "$RG_ID" "$ONLY_CONTRIBUTOR"
assign "Storage Blob Data Contributor" "$STORAGE_ID"

GRAPH_SP=$(az ad sp show --id "$GRAPH" --query id -o tsv)
OWNED_BY=$(az ad sp show --id "$GRAPH" --query "appRoles[?value=='Application.ReadWrite.OwnedBy'].id" -o tsv)
if [ -z "$(az rest --method GET --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$SP_ID/appRoleAssignments" \
  --query "value[?appRoleId=='$OWNED_BY'].id" -o tsv)" ]; then
  echo "Autorisation de créer et gérer ses propres applications Entra ID (Application.ReadWrite.OwnedBy)"
  az rest --method POST --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$SP_ID/appRoleAssignments" \
    --headers Content-Type=application/json --output none \
    --body "{\"principalId\": \"$SP_ID\", \"resourceId\": \"$GRAPH_SP\", \"appRoleId\": \"$OWNED_BY\"}"
fi

cat <<SUMMARY

Terminé. Dans GitHub, ouvrez $REPO > Settings > Secrets and variables > Actions.

Onglet « Variables », ajoutez :
  AZURE_CLIENT_ID        $APP_ID
  AZURE_TENANT_ID        $TENANT
  AZURE_SUBSCRIPTION_ID  $SUBSCRIPTION
  TFSTATE_STORAGE        $STORAGE

Onglet « Secrets », ajoutez :
  ADMIN_EMAILS           les comptes Microsoft autorisés à l'administration, séparés par des virgules

Puis relancez le dernier workflow CI de main (Actions > CI > Re-run all jobs) pour déployer.
SUMMARY
