terraform {
  required_version = ">= 1.8"

  backend "azurerm" {
    container_name   = "tfstate"
    key              = "greffark.tfstate"
    use_oidc         = true
    use_azuread_auth = true
  }

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.16"
    }
    azuread = {
      source  = "hashicorp/azuread"
      version = "~> 3.10"
    }
    azapi = {
      source  = "azure/azapi"
      version = "~> 2.14"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
    time = {
      source  = "hashicorp/time"
      version = "~> 0.14"
    }
  }
}

provider "azurerm" {
  features {}
  use_oidc                        = true
  resource_provider_registrations = "none"
  storage_use_azuread             = true
}

provider "azuread" {
  use_oidc = true
}

provider "azapi" {
  use_oidc = true
}
