# Mundiapolis Transport

Application web de **transport universitaire intelligent** pour l'Université Mundiapolis (Casablanca) : suivi des bus **en direct par GPS**, alertes, réclamations et back-office d'administration.

![Java 17](https://img.shields.io/badge/Java-17-orange) ![Spring Boot 3.3](https://img.shields.io/badge/Spring%20Boot-3.3-6DB33F) ![JPA](https://img.shields.io/badge/JPA-H2%20%2F%20PostgreSQL-blue) ![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8) ![JWT](https://img.shields.io/badge/Auth-JWT%20HS256-black)

> **English summary** — A full-stack university bus-tracking app. Students follow their bus live on a map (installable PWA), the administration manages lines, buses, drivers, students, trips and complaints from a back-office dashboard, and each driver shares the phone's GPS position through a private link (no account). Spring Boot REST API + JPA, hand-rolled JWT auth, vanilla JS front end, UI implemented from a UI/UX design report. See [How the GPS works](#comment-fonctionne-le-gps).

## Aperçu

| Application étudiant (PWA) | | |
|:--:|:--:|:--:|
| ![Connexion](docs/screenshots/etudiant-connexion.png) | ![Accueil](docs/screenshots/etudiant-accueil.png) | ![Suivi en direct](docs/screenshots/etudiant-suivi-direct.png) |
| Connexion | Accueil | Suivi en direct (GPS) |
| ![Transport](docs/screenshots/etudiant-transport.png) | ![Alertes](docs/screenshots/etudiant-alertes.png) | ![Réclamations](docs/screenshots/etudiant-reclamations.png) |
| Mon transport | Alertes | Réclamations |

| Administration (back-office) |
|:--:|
| ![Tableau de bord](docs/screenshots/admin-tableau-de-bord.png) |
| ![Chauffeurs](docs/screenshots/admin-chauffeurs.png) |
| ![Lignes](docs/screenshots/admin-lignes.png) |

D'autres captures sont dans [`docs/screenshots`](docs/screenshots). Les captures utilisent des données de démonstration.

## Fonctionnalités

**Étudiant** (`/`, installable sur le téléphone)
- Connexion avec le n° étudiant ; mot de passe provisoire à changer à la première connexion.
- Accueil, **Mon transport** (ligne, arrêt, horaires), **Suivi en direct** (carte, heure d'arrivée estimée, « Signal GPS perdu »), **Alertes** (messages non lus), **Profil**, **Réclamations** avec réponse de l'administration.
- État « Service indisponible » hors des horaires de circulation.
- Règle métier : un étudiant ne peut monter que dans le bus de **sa** ligne (contrôle d'embarquement activable).

**Administration** (`/admin`) : seul l'administrateur crée et modifie les données.
- **Lignes** : création/modification (arrêts avec coordonnées, horaires), **Bus**, **Chauffeurs**, **affectations** chauffeur ↔ bus ↔ ligne.
- **Étudiants** : import en lot (mot de passe provisoire généré), réinitialisation de mot de passe.
- **Comptes** : création d'administrateurs (réservée au super-administrateur), activation/désactivation.
- **Trajets** : démarrage/fin, suivi en direct. **Réclamations** : statut + réponse (l'étudiant est notifié).
- **Notifications reçues** (nouvelles réclamations, signal GPS perdu, trajet sans chauffeur) et **annonces** envoyées aux étudiants.
- **Paramètres** : 4 règles (horaires de cours, heure limite midi, contrôle d'embarquement, alerte 10 min avant l'arrivée).

**Chauffeur** : pas de compte. L'administrateur lui envoie un **lien GPS privé** ; il l'ouvre sur son téléphone et autorise la localisation ; l’admin pilote les trajets.

## Architecture

```mermaid
flowchart LR
    subgraph Navigateurs
      S["Étudiant<br/>PWA /"]
      A["Admin<br/>/admin"]
      D["Chauffeur<br/>/track?k=…"]
    end
    subgraph "Spring Boot 3 (un seul serveur)"
      API["API REST /api/**"]
      AUTH["AuthFilter + Guard<br/>JWT HS256"]
      DOM["Domain<br/>règles métier"]
      STATIC["Fichiers statiques<br/>HTML / JS / CSS"]
    end
    DB[("H2 fichier<br/>ou PostgreSQL")]
    S -->|"GET snapshot toutes les 3 s"| API
    A -->|"CRUD"| API
    D -->|"POST position toutes les 10 s"| API
    API --> AUTH --> DOM --> DB
```

- **Back end** : Spring Boot 3.3 / Java 17, Spring Web, Spring Data JPA. Authentification JWT (HS256) écrite à la main : `JwtService` (signature/vérification), `AuthFilter` (lit le jeton), `Guard` (contrôle des rôles). Mots de passe en **BCrypt**. Les entités JPA ne sont jamais renvoyées directement : des vues JSON dédiées évitent toute fuite de données (ex. hachage de mot de passe).
- **Front end** : HTML + JavaScript natif (sans framework) et une feuille de style commune ; carte en SVG ; service worker + manifeste (PWA).
- **Base de données** : H2 (fichier) par défaut, PostgreSQL via variables d'environnement. Tables : `accounts`, `students`, `lines`, `buses`, `drivers`, `trips`, `gps_positions`, `complaints`, `notifications`, `settings`.

## Comment fonctionne le GPS

1. L’admin crée le chauffeur (aucun compte) et envoie le lien, affiché une seule fois. Seule son empreinte SHA-256 est stockée ; il doit être activé sous 72 h.
2. Le chauffeur l’ouvre et autorise la localisation : le premier appareil est lié au lien.
3. L’admin démarre et termine les trajets. La page vérifie l’état toutes les 10 s et n’envoie la position que pendant un trajet.
4. « Nouveau lien » ou « Révoquer » coupe l’ancien accès.

**Après mise à jour, régénérez tous les anciens liens.** Sauvegardez la base avant ; Hibernate ajoute les colonnes `track_device` et `track_expires_at`.

**Limites :** HTTPS obligatoire (hors localhost). La page doit rester ouverte, écran allumé : un navigateur ne garantit pas le GPS en arrière-plan. Un suivi fiable demande une application Android (service au premier plan), non incluse.

## Lancer le projet

Prérequis : **Java 17+** (Maven inclus via `./mvnw`).

```bash
git clone <url-du-depot>
cd mundiapolis-transport
./mvnw spring-boot:run        # Windows : mvnw.cmd spring-boot:run
```

- Application étudiant : http://localhost:8080
- Administration : http://localhost:8080/admin

La base H2 est créée dans `./data/` et remplie avec des données de démonstration au premier démarrage (4 lignes, 8 bus, 7 chauffeurs, quelques étudiants, trajets et réclamations).

### Comptes de démonstration

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Étudiant | `MU-2024-0817` | `mundia2026` |
| Étudiant (doit changer son mot de passe) | `MU-2024-0622` | `mundia2026` |
| Administrateur (super-admin) | `admin` | `admin2026` |

> Changez ces mots de passe et `JWT_SECRET` avant tout usage réel.

### Scénario de démonstration (2 minutes)

1. `/admin` → **Chauffeurs** → *Copier le lien* de Youssef Amrani (bus BUS-01, ligne L01).
2. Ouvrir ce lien dans un autre onglet, cocher **Mode simulation**, cliquer **Démarrer le trajet**.
3. Ouvrir `/` (étudiant `MU-2024-0817`) → onglet **Suivi** : le bus avance, l'heure d'arrivée diminue ; l'alerte « Bus en approche » arrive dans **Alertes**.
4. `/admin` → **Lignes → Ajouter une ligne**, puis **Bus → Ajouter un bus** avec cette ligne (les trajets matin/après-midi sont créés automatiquement).
5. Déposer une réclamation côté étudiant, la voir dans **Notifications** côté admin et y répondre.

### Configuration

| Variable | Rôle | Défaut |
|---|---|---|
| `JWT_SECRET` | clé de signature des jetons (≥ 32 caractères) | valeur de développement |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | PostgreSQL au lieu de H2 | H2 fichier |
| `SERVER_PORT` | port HTTP | 8080 |

## API (résumé)

| Zone | Endpoints |
|---|---|
| Authentification | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/change-password` |
| Étudiant | `GET /api/student/snapshot` · `POST /api/student/complaints` · `POST /api/student/board` |
| Chauffeur (lien) | `GET /api/track/{jeton}/me` · `POST /api/track/{jeton}/trip/start` · `POST …/position` · `POST …/trip/end` |
| Administration | `GET /api/admin/snapshot` · `POST/PUT /api/admin/buses` · `drivers` · `lines` · `POST /assign` · `POST /students/import` · `POST /accounts` · `POST /trips/{id}/start\|end` · `PUT /complaints/{id}` · `POST /notifications` · `PUT /settings` |

Les rôles (`STUDENT`, `ADMIN`, `SUPER_ADMIN`) sont vérifiés côté serveur sur chaque route ; un étudiant ne peut jamais accéder aux routes d'administration.

## Structure

```
src/main/java/com/mundiapolis/transport/
  model/        entités JPA (Account, Student, Line, Bus, Driver, Trip, GpsPosition, …)
  repo/         dépôts Spring Data
  security/     JwtService, AuthFilter, Guard
  web/          contrôleurs (Auth, Student, Admin, Track), Domain (règles métier), DataSeeder
src/main/resources/static/
  student/      application étudiant (PWA)     admin/   back-office     track/   page GPS du chauffeur
  css/ js/ img/ partagés                       sw.js + manifest.webmanifest
docs/screenshots/
```

## Conception et choix

L'interface reprend le rapport de conception UI/UX *Mundiapolis Transport* (identité teal `#137E75`, bleu pétrole pour les actions principales, cartes arrondies, tout en français, mêmes écrans et mêmes règles métier : comptes créés par l'administration, bus de la ligne uniquement, signal GPS perdu, etc.).

Choix techniques : JWT écrit à la main pour garder le projet léger et comprendre le mécanisme ; vues JSON explicites plutôt que la sérialisation des entités ; polling plutôt que WebSocket pour la simplicité ; trajets modélisés comme des **modèles quotidiens** remis à « Prévu » chaque nuit à minuit.

## Limites connues

- Coordonnées des arrêts : valeurs approximatives de démonstration pour Casablanca (modifiables dans Admin → Lignes).
- Pas de SMS/e-mail/notification push : les alertes apparaissent dans l'application. Les mots de passe provisoires sont affichés à l'administrateur une seule fois.
- Pas de blocage anti brute-force sur la connexion ; pas de tests automatisés à ce stade.
- Les statistiques hebdomadaires du tableau de bord sont fictives ; la page « Réservations » n'est pas réalisée (absente des maquettes du rapport).
- Le mode hors ligne n'affiche que l'enveloppe de l'application ; les données exigent une connexion Internet.

## Pistes d'amélioration

Tests d'intégration (MockMvc), WebSocket/SSE pour le temps réel, ETA par itinéraire routier, application native pour le GPS en arrière-plan, envoi des mots de passe par e-mail/SMS, limitation des tentatives de connexion, Docker Compose + PostgreSQL.
