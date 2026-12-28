#!/usr/bin/env bash
set -euo pipefail
trap 'echo "Erreur ligne $LINENO : $BASH_COMMAND" >&2' ERR

REPO="${REPO:-JulienUsson/greffark}"
RG="${RG:-greffark}"
LOCATION="${LOCATION:-francecentral}"
GITHUB_APP="${GITHUB_APP:-greffark-github}"
PLAN_APP="${PLAN_APP:-greffark-github-plan}"
SMTP_ROLE="${SMTP_ROLE:-Greffark SMTP}"
GRAPH=00000003-0000-0000-c000-000000000000
CONTRIBUTOR=b24988ac-6180-42a0-ab88-20f7382dd24c
BLOB_CONTRIBUTOR=ba92f5b4-2d11-453d-a403-e96b0029c9fe

SUBSCRIPTION=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)
echo "Abonnement : $(az account show --query name -o tsv) ($SUBSCRIPTION)"

PROVIDERS=(Microsoft.App Microsoft.Communication Microsoft.DBforPostgreSQL Microsoft.Storage Microsoft.ManagedIdentity)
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

identity() {
  local name=$1 app_id sp_id
  app_id=$(az ad app list --display-name "$name" --query "[0].appId" -o tsv)
  if [ -z "$app_id" ]; then
    echo "Création de l'identité $name" >&2
    app_id=$(az ad app create --display-name "$name" --sign-in-audience AzureADMyOrg --query appId -o tsv)
  fi
  sp_id=$(az ad sp list --filter "appId eq '$app_id'" --query "[0].id" -o tsv)
  if [ -z "$sp_id" ]; then
    sp_id=$(az ad sp create --id "$app_id" --query id -o tsv)
  fi
  echo "$app_id $sp_id"
}

federate() {
  local app_id=$1 name=$2 subject=$3
  if [ -z "$(az ad app federated-credential list --id "$app_id" --query "[?name=='$name'].name" -o tsv)" ]; then
    az ad app federated-credential create --id "$app_id" --output none --parameters "{
      \"name\": \"$name\",
      \"issuer\": \"https://token.actions.githubusercontent.com\",
      \"subject\": \"$subject\",
      \"audiences\": [\"api://AzureADTokenExchange\"]
    }"
  fi
}

unfederate() {
  local app_id=$1 name=$2
  if [ -n "$(az ad app federated-credential list --id "$app_id" --query "[?name=='$name'].name" -o tsv)" ]; then
    az ad app federated-credential delete --id "$app_id" --federated-credential-id "$name" --output none
  fi
}

assign() {
  local sp_id=$1 role=$2 scope=$3 condition=${4:-} existing
  existing=$(az role assignment list --assignee "$sp_id" --role "$role" --scope "$scope" --query "[0].{id:id, condition:condition}" -o json)
  if [ "$existing" != "null" ] && [ -n "$existing" ]; then
    if [ "$(jq -r '.condition // ""' <<<"$existing")" = "$condition" ]; then
      return
    fi
    az role assignment delete --ids "$(jq -r .id <<<"$existing")" --output none
  fi
  local extra=()
  if [ -n "$condition" ]; then
    extra=(--condition "$condition" --condition-version 2.0)
  fi
  for _ in 1 2 3 4 5 6; do
    if az role assignment create --assignee-object-id "$sp_id" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$scope" "${extra[@]}" --output none; then
      return
    fi
    echo "Nouvel essai dans 20 s (l'identité met parfois un moment à apparaître)"
    sleep 20
  done
  exit 1
}

ROLE_JSON=$(jq -n --arg name "$SMTP_ROLE" --arg scope "$RG_ID" '{
  Name: $name,
  Description: "Envoi d emails par SMTP via Azure Communication Services, et rien d autre.",
  Actions: [
    "Microsoft.Communication/CommunicationServices/Read",
    "Microsoft.Communication/CommunicationServices/Write",
    "Microsoft.Communication/EmailServices/write"
  ],
  NotActions: [],
  AssignableScopes: [$scope]
}')
SMTP_ROLE_ID=$(az role definition list --name "$SMTP_ROLE" --scope "$RG_ID" --custom-role-only true --query "[0].name" -o tsv)
if [ -z "$SMTP_ROLE_ID" ]; then
  echo "Création du rôle « $SMTP_ROLE »"
  SMTP_ROLE_ID=$(az role definition create --role-definition "$ROLE_JSON" --query name -o tsv)
fi
echo "Rôle d'envoi SMTP : $SMTP_ROLE ($SMTP_ROLE_ID)"

IMMUTABLE=$(curl -fsSL "https://api.github.com/repos/$REPO" | jq -r '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"')

read -r APP_ID SP_ID < <(identity "$GITHUB_APP")
echo "Identité de déploiement (branche main seulement) : $GITHUB_APP ($APP_ID)"
federate "$APP_ID" github-main "repo:$REPO:ref:refs/heads/main"
federate "$APP_ID" github-main-id "repo:$IMMUTABLE:ref:refs/heads/main"
unfederate "$APP_ID" github-pull-request
unfederate "$APP_ID" github-pull-request-id

ALLOWED_ROLES="$CONTRIBUTOR, $BLOB_CONTRIBUTOR, $SMTP_ROLE_ID"
LIMITED_ROLES="((!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$ALLOWED_ROLES})) AND ((!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {$ALLOWED_ROLES}))"
echo "Droits de l'identité de déploiement"
assign "$SP_ID" Contributor "$RG_ID"
assign "$SP_ID" "Role Based Access Control Administrator" "$RG_ID" "$LIMITED_ROLES"
assign "$SP_ID" "Storage Blob Data Contributor" "$STORAGE_ID"

read -r PLAN_APP_ID PLAN_SP_ID < <(identity "$PLAN_APP")
echo "Identité en lecture seule des pull requests : $PLAN_APP ($PLAN_APP_ID)"
federate "$PLAN_APP_ID" github-pull-request "repo:$REPO:pull_request"
federate "$PLAN_APP_ID" github-pull-request-id "repo:$IMMUTABLE:pull_request"
assign "$PLAN_SP_ID" Reader "$RG_ID"
assign "$PLAN_SP_ID" "Storage Blob Data Reader" "$STORAGE_ID"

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
  AZURE_PLAN_CLIENT_ID   $PLAN_APP_ID
  AZURE_TENANT_ID        $TENANT
  AZURE_SUBSCRIPTION_ID  $SUBSCRIPTION
  TFSTATE_STORAGE        $STORAGE

Onglet « Secrets », ajoutez :
  ADMIN_EMAILS           les comptes Microsoft autorisés à l'administration, séparés par des virgules

Puis relancez le dernier workflow CI de main (Actions > CI > Re-run all jobs) pour déployer.
SUMMARY
