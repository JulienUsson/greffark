data "azurerm_client_config" "current" {}

data "azuread_client_config" "current" {}

data "azurerm_resource_group" "main" {
  name = var.resource_group_name
}

locals {
  location     = data.azurerm_resource_group.main.location
  rg           = data.azurerm_resource_group.main.name
  app_name     = "greffark"
  azure_fqdn   = "${local.app_name}.${azurerm_container_app_environment.main.default_domain}"
  public_url   = var.dns_ready ? "https://${var.domain}" : "https://${local.azure_fqdn}"
  running      = !var.paused
  database_url = "postgres://greffark:${random_password.postgres.result}@${try(azurerm_postgresql_flexible_server.main[0].fqdn, "")}:5432/greffark?sslmode=require"
  smtp_user    = "${azurerm_communication_service.main.name}.${azuread_application_registration.smtp.client_id}.${data.azurerm_client_config.current.tenant_id}"
  backup_url   = "${azurerm_storage_account.backups.primary_blob_endpoint}${azurerm_storage_container.backups.name}"
  smtp_url     = "smtp://${local.smtp_user}:${urlencode(azuread_application_password.smtp.value)}@smtp.azurecomm.net:587?authMethod=LOGIN"
}

resource "time_static" "oidc_secret" {}

resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "random_password" "postgres" {
  length  = 32
  special = false
}

resource "random_password" "session" {
  length  = 64
  special = false
}

resource "azurerm_postgresql_flexible_server" "main" {
  count                         = local.running ? 1 : 0
  name                          = "greffark-pg-${random_string.suffix.result}"
  resource_group_name           = local.rg
  location                      = coalesce(var.postgres_location, local.location)
  version                       = "16"
  sku_name                      = "B_Standard_B1ms"
  storage_mb                    = 32768
  backup_retention_days         = 7
  administrator_login           = "greffark"
  administrator_password        = random_password.postgres.result
  public_network_access_enabled = true

  lifecycle {
    ignore_changes = [zone, high_availability]
  }
}

resource "azurerm_postgresql_flexible_server_firewall_rule" "azure_services" {
  count            = local.running ? 1 : 0
  name             = "azure-services"
  server_id        = azurerm_postgresql_flexible_server.main[0].id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

resource "azurerm_postgresql_flexible_server_database" "greffark" {
  count     = local.running ? 1 : 0
  name      = "greffark"
  server_id = azurerm_postgresql_flexible_server.main[0].id
  charset   = "UTF8"
  collation = "en_US.utf8"
}

resource "azuread_application_registration" "greffark" {
  display_name     = "Greffark"
  sign_in_audience = "AzureADMyOrg"
}

resource "azuread_application_redirect_uris" "greffark" {
  application_id = azuread_application_registration.greffark.id
  type           = "Web"
  redirect_uris = [
    "https://${var.domain}/api/admin/oidc/callback",
    "https://${local.azure_fqdn}/api/admin/oidc/callback",
  ]
}

resource "azuread_application_password" "greffark" {
  application_id = azuread_application_registration.greffark.id
  display_name   = "greffark"
  end_date       = timeadd(time_static.oidc_secret.rfc3339, "17520h")
}

resource "azuread_service_principal" "greffark" {
  client_id = azuread_application_registration.greffark.client_id
  owners    = [data.azuread_client_config.current.object_id]
}

resource "azurerm_email_communication_service" "main" {
  name                = "greffark-email-${random_string.suffix.result}"
  resource_group_name = local.rg
  data_location       = "France"
}

resource "azurerm_email_communication_service_domain" "main" {
  name              = var.domain
  email_service_id  = azurerm_email_communication_service.main.id
  domain_management = "CustomerManaged"
}

resource "azurerm_email_communication_service_domain_sender_username" "main" {
  name                    = var.sender_username
  email_service_domain_id = azurerm_email_communication_service_domain.main.id
  display_name            = var.sender_display_name
}

resource "azurerm_communication_service" "main" {
  name                = "greffark-acs-${random_string.suffix.result}"
  resource_group_name = local.rg
  data_location       = "France"
}

resource "azuread_application_registration" "smtp" {
  display_name     = "Greffark SMTP"
  sign_in_audience = "AzureADMyOrg"
}

resource "azuread_application_password" "smtp" {
  application_id = azuread_application_registration.smtp.id
  display_name   = "smtp"
  end_date       = timeadd(time_static.oidc_secret.rfc3339, "17520h")
}

resource "azuread_service_principal" "smtp" {
  client_id = azuread_application_registration.smtp.client_id
  owners    = [data.azuread_client_config.current.object_id]
}

resource "azurerm_role_assignment" "smtp_sender" {
  scope                = azurerm_communication_service.main.id
  role_definition_name = var.smtp_role_name
  principal_id         = azuread_service_principal.smtp.object_id
  principal_type       = "ServicePrincipal"
}

resource "azapi_resource_action" "verify_email_domain" {
  for_each    = var.dns_ready ? toset(["Domain", "SPF", "DKIM", "DKIM2"]) : toset([])
  type        = "Microsoft.Communication/emailServices/domains@2023-04-01"
  resource_id = azurerm_email_communication_service_domain.main.id
  action      = "initiateVerification"
  method      = "POST"
  body        = { verificationType = each.key }
}

resource "azurerm_communication_service_email_domain_association" "main" {
  count                    = var.dns_ready ? 1 : 0
  communication_service_id = azurerm_communication_service.main.id
  email_service_domain_id  = azurerm_email_communication_service_domain.main.id
  depends_on               = [azapi_resource_action.verify_email_domain]
}

resource "azurerm_storage_account" "backups" {
  name                            = "greffarkbk${random_string.suffix.result}"
  resource_group_name             = local.rg
  location                        = local.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
  shared_access_key_enabled       = false

  blob_properties {
    delete_retention_policy {
      days = 30
    }
    container_delete_retention_policy {
      days = 30
    }
  }
}

resource "azurerm_storage_container" "backups" {
  name                  = "sauvegardes"
  storage_account_id    = azurerm_storage_account.backups.id
  container_access_type = "private"
}

resource "azurerm_user_assigned_identity" "greffark" {
  name                = "greffark-app"
  resource_group_name = local.rg
  location            = local.location
}

resource "azurerm_role_assignment" "backups" {
  scope                = azurerm_storage_container.backups.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.greffark.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_container_app_environment" "main" {
  name                = "greffark-env"
  resource_group_name = local.rg
  location            = local.location

  lifecycle {
    ignore_changes = [workload_profile]
  }
}

resource "azurerm_container_app" "greffark" {
  count                        = local.running ? 1 : 0
  name                         = local.app_name
  resource_group_name          = local.rg
  container_app_environment_id = azurerm_container_app_environment.main.id
  revision_mode                = "Single"
  depends_on = [
    azurerm_postgresql_flexible_server_database.greffark,
    azurerm_postgresql_flexible_server_firewall_rule.azure_services,
    azurerm_role_assignment.backups,
    azurerm_role_assignment.smtp_sender,
  ]

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.greffark.id]
  }

  secret {
    name  = "db-url"
    value = local.database_url
  }
  secret {
    name  = "session-secret"
    value = random_password.session.result
  }
  secret {
    name  = "oidc-secret"
    value = azuread_application_password.greffark.value
  }
  dynamic "secret" {
    for_each = var.dns_ready ? [local.smtp_url] : []
    content {
      name  = "smtp-url"
      value = secret.value
    }
  }
  secret {
    name  = "admin-emails"
    value = var.admin_emails
  }

  template {
    min_replicas = 1
    max_replicas = 1

    container {
      name   = "greffark"
      image  = var.image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name        = "DATABASE_URL"
        secret_name = "db-url"
      }
      env {
        name        = "SESSION_SECRET"
        secret_name = "session-secret"
      }
      env {
        name  = "PUBLIC_URL"
        value = local.public_url
      }
      env {
        name  = "OIDC_ISSUER"
        value = "https://login.microsoftonline.com/${data.azurerm_client_config.current.tenant_id}/v2.0"
      }
      env {
        name  = "OIDC_CLIENT_ID"
        value = azuread_application_registration.greffark.client_id
      }
      env {
        name        = "OIDC_CLIENT_SECRET"
        secret_name = "oidc-secret"
      }
      env {
        name        = "ADMIN_EMAILS"
        secret_name = "admin-emails"
      }
      dynamic "env" {
        for_each = var.dns_ready ? ["smtp-url"] : []
        content {
          name        = "SMTP_URL"
          secret_name = env.value
        }
      }
      env {
        name  = "BACKUP_URL"
        value = local.backup_url
      }
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.greffark.client_id
      }
      env {
        name  = "MAIL_FROM"
        value = "${var.sender_display_name} <${var.sender_username}@${var.domain}>"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 3000
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }
}

resource "azurerm_container_app_custom_domain" "main" {
  count            = var.dns_ready && local.running ? 1 : 0
  name             = var.domain
  container_app_id = azurerm_container_app.greffark[0].id
  depends_on       = [azurerm_communication_service_email_domain_association.main]

  lifecycle {
    ignore_changes = [certificate_binding_type, container_app_environment_certificate_id]
  }
}

resource "azurerm_container_app_environment_managed_certificate" "main" {
  count                        = var.dns_ready && local.running ? 1 : 0
  name                         = "greffark-domain"
  container_app_environment_id = azurerm_container_app_environment.main.id
  subject_name                 = var.domain
  domain_control_validation    = "HTTP"
  depends_on                   = [azurerm_container_app_custom_domain.main]
}

resource "azapi_resource_action" "bind_certificate" {
  count       = var.dns_ready && local.running ? 1 : 0
  type        = "Microsoft.App/containerApps@2024-03-01"
  resource_id = azurerm_container_app.greffark[0].id
  method      = "PATCH"
  body = {
    properties = {
      configuration = {
        ingress = {
          customDomains = [{
            name          = var.domain
            bindingType   = "SniEnabled"
            certificateId = azurerm_container_app_environment_managed_certificate.main[0].id
          }]
        }
      }
    }
  }
}

resource "azapi_resource_action" "unbind_certificate" {
  count       = var.dns_ready && local.running ? 1 : 0
  type        = "Microsoft.App/containerApps@2024-03-01"
  resource_id = azurerm_container_app.greffark[0].id
  method      = "PATCH"
  when        = "destroy"
  body = {
    properties = {
      configuration = {
        ingress = {
          customDomains = [{
            name        = var.domain
            bindingType = "Disabled"
          }]
        }
      }
    }
  }
  depends_on = [azurerm_container_app_environment_managed_certificate.main]
}

moved {
  from = azurerm_postgresql_flexible_server.main
  to   = azurerm_postgresql_flexible_server.main[0]
}

moved {
  from = azurerm_postgresql_flexible_server_firewall_rule.azure_services
  to   = azurerm_postgresql_flexible_server_firewall_rule.azure_services[0]
}

moved {
  from = azurerm_postgresql_flexible_server_database.greffark
  to   = azurerm_postgresql_flexible_server_database.greffark[0]
}

moved {
  from = azurerm_container_app.greffark
  to   = azurerm_container_app.greffark[0]
}
