# Greffark

Inscriptions en ligne pour les concours de tir à l'arc en salle (18 m), avec plan des buttes automatique et export vers [I@nseo](https://ianseo.net).

- Formulaire public : licence, arme, catégorie, blason (40 cm ou trispot quand c'est possible), un ou plusieurs départs.
- Places restantes affichées **par départ et par blason**, calculées à partir des buttes réellement disponibles.
- Liste d'attente automatique : quand une place se libère, le premier archer en attente dont le blason rentre est inscrit et prévenu par email.
- Paiement au greffe : l'appli affiche le montant (tarif jeune U11 à U21, adulte, débutant/découverte) mais n'encaisse rien.
- Lien personnel envoyé par email pour consulter, ajouter ou annuler un départ.
- Administration : tableau de bord, inscrits, plan des buttes imprimable, paramètres, exports Ianseo et CSV, purge des données après le concours.

## Règles de placement

Une butte est divisée en deux moitiés (gauche : A et C, droite : B et D, tir en AB/CD).

| Blason | Archers | Place |
| --- | --- | --- |
| 80 cm | Classique U11, débutants, découverte | Butte entière, 4 archers sur le même blason, tout à gauche |
| 60 cm | Classique U13 et U15, arc nu U15 et U18 | Butte entière, 4 archers sur le même blason, à droite des 80 cm |
| 40 cm | Classique U18 à S3, arc nu U21 à S3 | Une moitié = 2 blasons |
| Trispot classique | Les mêmes que le 40 cm, s'ils le choisissent | Une moitié = 2 trispots, à droite des 40 cm |
| Trispot poulies | Tous les arcs à poulies | Une moitié = 2 trispots, tout à droite |

Une moitié de butte ne mélange jamais 40 cm et trispot, donc il y a au plus une butte mixte (40 cm à gauche, trispot à droite). Un départ est complet pour un blason quand
`buttes 80 + buttes 60 + ⌈(moitiés 40 + moitiés trispot) / 2⌉` dépasserait le nombre de buttes du départ.

Dans chaque zone, les archers d'un même club sont répartis sur des buttes différentes autant que possible.

Les codes de catégories et de blasons suivent le module « Règlement français » d'Ianseo (`Modules/Sets/FR`).

## Développement

Prérequis : Node 22 et une base Postgres (par exemple `docker compose up db`).

```sh
cp .env.example .env
npm install
npm run dev
```

- Formulaire : http://localhost:5173
- Administration : http://localhost:5173/admin (mot de passe `ADMIN_PASSWORD`)

Sans `SMTP_URL`, les emails sont affichés dans la console du serveur.

```sh
npm test            # tests unitaires et d'intégration (Postgres en mémoire avec PGlite)
npm run typecheck
npm run build       # client dans dist/client, serveur dans dist/server
npm run db:generate # nouvelle migration après une modification de src/server/db/schema.ts
```

Les migrations sont appliquées automatiquement au démarrage du serveur.

## Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion Postgres |
| `ADMIN_PASSWORD` | Mot de passe de l'administration |
| `SESSION_SECRET` | Clé de signature du cookie d'administration (longue chaîne aléatoire) |
| `PUBLIC_URL` | Adresse publique du site, utilisée dans les liens des emails |
| `SMTP_URL` | Serveur d'envoi, ex. `smtps://utilisateur:motdepasse@smtp.example.org:465` |
| `MAIL_FROM` | Expéditeur des emails, ex. `Concours <inscriptions@monclub.fr>` |
| `PORT` | Port d'écoute (3000 par défaut) |

## Import dans Ianseo

1. Créer le concours dans Ianseo (salle 18 m, règlement français) avec les départs dans le même ordre que dans Greffark : le numéro du départ dans Greffark est le numéro de session Ianseo.
2. Charger la base des licenciés FFTA (Participants ⇒ mise à jour des tables) : Ianseo complète les noms, clubs et dates de naissance depuis la licence.
3. Administration Greffark ⇒ Exports ⇒ « Télécharger le fichier Ianseo ».
4. Ianseo ⇒ Participants ⇒ Synchronisation ⇒ Chargement de liste, avec ce fichier.
5. Vérifier le compte rendu (lignes refusées, anomalies).

Chaque ligne contient `licence, départ, arme, catégorie, cible` (ex. `12B`), donc le plan des buttes est déjà fait dans Ianseo. Les archers en trispot classique reçoivent en plus une ligne `##TARGET##` qui sélectionne le blason trispot.
Un archer inscrit sur deux départs apparaît deux fois, une fois par départ. Pour réimporter une liste mise à jour, cocher l'option d'écrasement des archers existants dans Ianseo.

Le paiement se pointe au greffe dans Ianseo : Participants ⇒ Accréditation ⇒ Gestion des tarifs / État des paiements.

## Déploiement sur Azure

L'appli est un seul conteneur Docker (port 3000) avec une base Postgres. À chaque push sur `main`, la CI publie l'image `ghcr.io/<propriétaire>/greffark:latest`.

Ressources conseillées, dans la région **France Central** pour garder les données en France :

- **Azure Database for PostgreSQL – serveur flexible**, plus petite taille (Burstable B1ms), base `greffark`.
- **Azure Container Apps** avec l'image ci-dessus, entrée HTTP externe sur le port 3000, 1 réplique minimum pendant la période d'inscription.
- **Azure Communication Services – Email** pour les emails, utilisé en SMTP (`smtp.azurecomm.net`, port 587) via `SMTP_URL`.

Exemple avec la CLI `az` (à adapter : noms, mots de passe, image) :

```sh
az group create -n greffark -l francecentral
az postgres flexible-server create -g greffark -n greffark-db -l francecentral \
  --tier Burstable --sku-name Standard_B1ms --storage-size 32 \
  --admin-user greffark --admin-password '<mot-de-passe>' --public-access 0.0.0.0
az postgres flexible-server db create -g greffark -s greffark-db -d greffark
az containerapp env create -g greffark -n greffark-env -l francecentral
az containerapp create -g greffark -n greffark --environment greffark-env \
  --image ghcr.io/<propriétaire>/greffark:latest --target-port 3000 --ingress external \
  --min-replicas 1 --max-replicas 1 \
  --secrets db-url='postgres://greffark:<mot-de-passe>@greffark-db.postgres.database.azure.com:5432/greffark?sslmode=require' \
            admin-password='<mot-de-passe-admin>' session-secret='<chaine-aleatoire>' smtp-url='<url-smtp>' \
  --env-vars DATABASE_URL=secretref:db-url ADMIN_PASSWORD=secretref:admin-password \
             SESSION_SECRET=secretref:session-secret SMTP_URL=secretref:smtp-url \
             PUBLIC_URL=https://<adresse-publique> MAIL_FROM='Concours <inscriptions@monclub.fr>'
```

Si l'image GHCR est privée, ajouter les identifiants du registre (`--registry-server ghcr.io --registry-username … --registry-password …`) ou rendre le paquet public.

## Après le concours

Administration ⇒ Exports ⇒ « Supprimer toutes les inscriptions » efface les données personnelles des archers. Pensez aussi à arrêter ou supprimer les ressources Azure.

## Licence

MIT
