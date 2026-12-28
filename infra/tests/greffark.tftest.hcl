mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id       = "00000000-0000-0000-0000-000000000001"
      subscription_id = "00000000-0000-0000-0000-000000000002"
    }
  }
  mock_data "azurerm_resource_group" {
    defaults = {
      location = "francecentral"
    }
  }
  mock_resource "azurerm_container_app_environment" {
    defaults = {
      id                = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.App/managedEnvironments/greffark-env"
      default_domain    = "happy-sea-123.francecentral.azurecontainerapps.io"
      static_ip_address = "20.0.0.1"
    }
  }
  mock_resource "azurerm_container_app" {
    defaults = {
      id                            = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.App/containerApps/greffark"
      custom_domain_verification_id = "ABCDEF"
    }
  }
  mock_resource "azurerm_postgresql_flexible_server" {
    defaults = {
      id   = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.DBforPostgreSQL/flexibleServers/greffark-db-abc123"
      fqdn = "greffark-db.postgres.database.azure.com"
    }
  }
  mock_resource "azurerm_communication_service" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.Communication/communicationServices/greffark-acs-abc123"
    }
  }
  mock_resource "azurerm_email_communication_service" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.Communication/emailServices/greffark-email-abc123"
    }
  }
  mock_resource "azurerm_storage_account" {
    defaults = {
      id                    = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.Storage/storageAccounts/greffarkbkabc123"
      primary_blob_endpoint = "https://greffarkbkabc123.blob.core.windows.net/"
    }
  }
  mock_resource "azurerm_storage_container" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.Storage/storageAccounts/greffarkbkabc123/blobServices/default/containers/sauvegardes"
    }
  }
  mock_resource "azurerm_user_assigned_identity" {
    defaults = {
      id           = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.ManagedIdentity/userAssignedIdentities/greffark-app"
      client_id    = "55555555-5555-5555-5555-555555555555"
      principal_id = "66666666-6666-6666-6666-666666666666"
    }
  }
  mock_resource "azurerm_container_app_environment_managed_certificate" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.App/managedEnvironments/greffark-env/managedCertificates/greffark-domain"
    }
  }
  mock_resource "azurerm_email_communication_service_domain" {
    defaults = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000002/resourceGroups/greffark/providers/Microsoft.Communication/emailServices/greffark-email-abc123/domains/arclubland.usson.dev"
      verification_records = [{
        domain = [{ name = "arclubland.usson.dev", type = "TXT", value = "ms-domain-verification=1", ttl = 3600 }]
        spf    = [{ name = "arclubland.usson.dev", type = "TXT", value = "v=spf1 include:spf.protection.outlook.com -all", ttl = 3600 }]
        dkim   = [{ name = "selector1-azurecomm-prod-net._domainkey", type = "CNAME", value = "selector1.example", ttl = 3600 }]
        dkim2  = [{ name = "selector2-azurecomm-prod-net._domainkey", type = "CNAME", value = "selector2.example", ttl = 3600 }]
        dmarc  = []
      }]
    }
  }
}

mock_provider "azuread" {
  mock_data "azuread_client_config" {
    defaults = {
      object_id = "33333333-3333-3333-3333-333333333333"
    }
  }
  mock_resource "azuread_application_registration" {
    defaults = {
      id        = "/applications/22222222-2222-2222-2222-222222222222"
      client_id = "11111111-1111-1111-1111-111111111111"
    }
  }
  mock_resource "azuread_service_principal" {
    defaults = {
      object_id = "44444444-4444-4444-4444-444444444444"
    }
  }
  mock_resource "azuread_application_password" {
    defaults = {
      value = "s3cr+t/=?"
    }
  }
}

mock_provider "azapi" {}

mock_provider "time" {
  mock_resource "time_static" {
    defaults = {
      rfc3339 = "2026-12-27T00:00:00Z"
    }
  }
}

mock_provider "random" {
  mock_resource "random_string" {
    defaults = {
      result = "abc123"
    }
  }
  mock_resource "random_password" {
    defaults = {
      result = "motdepasse"
    }
  }
}

variables {
  admin_emails = "admin@example.org"
}

run "before_dns" {
  command = plan

  variables {
    dns_ready = false
    paused    = false
  }

  assert {
    condition     = output.url == "https://greffark.happy-sea-123.francecentral.azurecontainerapps.io"
    error_message = "Avant le DNS, l'adresse publique doit être celle d'Azure."
  }
  assert {
    condition     = length(azurerm_container_app_custom_domain.main) == 0 && length(azapi_resource_action.verify_email_domain) == 0
    error_message = "Rien ne doit dépendre du DNS tant que dns_ready vaut false."
  }
  assert {
    condition     = !contains([for e in azurerm_container_app.greffark[0].template[0].container[0].env : e.name], "SMTP_URL")
    error_message = "SMTP_URL ne doit pas être défini avant la vérification du domaine."
  }
}

run "after_dns" {
  command = apply

  variables {
    dns_ready = true
    paused    = false
  }

  assert {
    condition     = output.url == "https://arclubland.usson.dev"
    error_message = "Après le DNS, l'adresse publique doit être le domaine."
  }
  assert {
    condition     = length(output.dns_records) == 7 && output.dns_records[1].value == "ABCDEF"
    error_message = "Les enregistrements DNS attendus manquent."
  }
  assert {
    condition     = local.smtp_url == "smtp://greffark-acs-abc123.11111111-1111-1111-1111-111111111111.00000000-0000-0000-0000-000000000001:s3cr%2Bt%2F%3D%3F@smtp.azurecomm.net:587?authMethod=LOGIN"
    error_message = "L'URL SMTP est mal construite."
  }
  assert {
    condition     = contains([for e in azurerm_container_app.greffark[0].template[0].container[0].env : e.name], "BACKUP_URL") && local.backup_url == "https://greffarkbkabc123.blob.core.windows.net/sauvegardes"
    error_message = "L'application doit recevoir l'adresse du stockage des sauvegardes, sans signature d'accès."
  }
  assert {
    condition     = azurerm_container_app.greffark[0].identity[0].type == "UserAssigned" && azurerm_role_assignment.backups.role_definition_name == "Storage Blob Data Contributor" && !azurerm_storage_account.backups.shared_access_key_enabled
    error_message = "Les sauvegardes doivent passer par l'identité managée, sans clé de compte."
  }
  assert {
    condition     = azurerm_role_assignment.smtp_sender.role_definition_name == "Greffark SMTP" && azurerm_role_assignment.smtp_sender.principal_id == azuread_service_principal.smtp.object_id
    error_message = "L'envoi SMTP doit utiliser sa propre application avec le rôle restreint."
  }
  assert {
    condition     = contains([for e in azurerm_container_app.greffark[0].template[0].container[0].env : e.name], "SMTP_URL")
    error_message = "SMTP_URL doit être défini une fois le domaine vérifié."
  }
  assert {
    condition     = length(azapi_resource_action.verify_email_domain) == 4 && length(azapi_resource_action.bind_certificate) == 1 && length(azapi_resource_action.unbind_certificate) == 1
    error_message = "Vérification du domaine email et liaison du certificat attendues."
  }
}

run "paused" {
  command = apply

  variables {
    dns_ready = true
    paused    = true
  }

  assert {
    condition     = length(azurerm_postgresql_flexible_server.main) == 0 && length(azurerm_container_app.greffark) == 0
    error_message = "La pause doit supprimer la base et l'application."
  }
  assert {
    condition     = azurerm_storage_container.backups.name == "sauvegardes" && azurerm_storage_account.backups.blob_properties[0].delete_retention_policy[0].days == 30
    error_message = "Le stockage des sauvegardes doit rester en place pendant la pause."
  }
  assert {
    condition     = length(azurerm_container_app_custom_domain.main) == 0 && length(azapi_resource_action.bind_certificate) == 0
    error_message = "Le domaine et le certificat dépendent de l'application."
  }
  assert {
    condition     = output.url == "https://arclubland.usson.dev" && length(output.dns_records) == 7
    error_message = "L'environnement, son adresse IP et les emails restent en place pendant la pause."
  }
}
