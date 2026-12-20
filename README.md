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

**Chauffeur** : pas de compte. L'administrateur lui envoie un **lien GPS privé** ; il l'ouvre sur son téléphone pour démarrer le trajet et partager sa position.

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

Le GPS vient du **téléphone du chauffeur** : le navigateur de son téléphone lit sa position et l'envoie au serveur, qui la redistribue aux étudiants de la ligne. Aucune puce ni application native n'est nécessaire.

```mermaid
sequenceDiagram
    autonumber
    participant Adm as Administrateur
    participant Ch as Téléphone du chauffeur (/track)
    participant Srv as Serveur Spring Boot
    participant Et as Application étudiant

    Adm->>Srv: Crée le chauffeur (nom, téléphone)
    Srv-->>Adm: Lien privé /track/?k=jeton (192 bits)
    Adm->>Ch: Envoie le lien (WhatsApp / SMS)
    Ch->>Srv: GET /api/track/{jeton}/me
    Srv-->>Ch: Bus, ligne et trajet prévu
    Ch->>Srv: POST /trip/start
    Srv->>Srv: Trajet EN_COURS + notification « Trajet commencé »
    loop toutes les 10 s
        Ch->>Ch: navigator.geolocation.watchPosition (GPS du téléphone)
        Ch->>Srv: POST /position {lat, lng}
        Srv->>Srv: Enregistre la position (horodatage du serveur)
        Srv->>Srv: Bus à ≤ 10 min d'un arrêt ? alerte « Bus en approche »
    end
    loop toutes les 3 s
        Et->>Srv: GET /api/student/snapshot
        Srv-->>Et: Dernière position, ETA, perdu ?, arrivé ?
        Et->>Et: Dessine le bus sur la carte
    end
    Ch->>Srv: POST /trip/end (le suivi est désactivé)
```

**1. Lien privé, pas de compte.** À la création d'un chauffeur, le serveur génère un jeton aléatoire de 192 bits (`SecureRandom`). L'URL `/track/?k=<jeton>` est l'unique « identifiant » du chauffeur : elle peut être régénérée (l'ancienne devient invalide) ou désactivée par l'administrateur.

**2. Lecture de la position.** La page chauffeur appelle `navigator.geolocation.watchPosition` (haute précision). Le système du téléphone fournit latitude/longitude (GPS, Wi-Fi, antennes). Le navigateur exige que l'utilisateur **autorise la localisation**.

**3. Envoi toutes les 10 secondes.** Tant que le trajet est « En cours », la page envoie `POST /api/track/{jeton}/position` avec `{lat, lng}`. Le serveur valide les bornes (−90..90, −180..180), refuse l'envoi si aucun trajet n'est en cours et enregistre la position avec **sa propre horloge** (`gps_positions`). Si le téléphone ne reçoit plus de nouveau point GPS depuis 20 s, la page **n'envoie pas** l'ancienne position (sinon le serveur croirait que le bus bouge encore).

**4. Ce que voit l'étudiant.** L'application étudiant interroge `GET /api/student/snapshot` toutes les 3 s (polling). Le serveur renvoie la **dernière position du trajet en cours de sa ligne** et calcule :
- **Heure d'arrivée estimée** = distance à vol d'oiseau (formule de **haversine**) entre le bus et *l'arrêt de l'étudiant* ÷ une vitesse moyenne de 25 km/h ;
- **« Arrivé »** si le bus est à moins de 80 m de l'arrêt ;
- **« Signal GPS perdu »** si la dernière position date de plus de **30 s** : la dernière position connue reste affichée, en gris.

**5. Alerte automatique.** À chaque position reçue, le serveur vérifie pour chaque étudiant de la ligne si le bus est à ≤ 10 minutes de son arrêt ; si oui (et si le paramètre « Alerte 10 min » est actif), il crée **une seule** notification « Bus en approche » par étudiant et par trajet.

**6. Carte.** Les arrêts et la position du bus (lat/lng) sont projetés sur un schéma SVG : aucun service de cartographie externe, donc aucune clé d'API.

**Mode simulation.** Sur la page chauffeur, la case « Mode simulation » fait avancer un faux bus le long des arrêts de la ligne toutes les 2 s : utile pour une démonstration sur ordinateur, sans GPS.

### Limites du GPS (à connaître)

- **HTTPS obligatoire sur téléphone.** Les navigateurs n'autorisent la géolocalisation que sur `https://` (ou `localhost`). Pour tester avec un vrai téléphone, il faut un déploiement HTTPS (hébergeur, ou un tunnel type Cloudflare Tunnel / ngrok) ; `http://192.168.x.x` est refusé.
- **Application ouverte et écran allumé.** Une page web ne peut pas lire le GPS en arrière-plan de façon fiable. La page demande un « Wake Lock » pour garder l'écran allumé ; une application native (ou un service de fond) serait la suite logique en production.
- **ETA approximative.** Distance à vol d'oiseau et vitesse fixe de 25 km/h : pas de calcul d'itinéraire routier ni de trafic.
- **Polling.** Mise à jour toutes les 3 s (WebSocket / SSE possibles plus tard).
- **Lien = secret.** Quiconque possède le lien peut envoyer la position de ce bus ; le régénérer en cas de fuite.
- Les positions de plus de 7 jours sont purgées chaque nuit ; les positions d'un trajet sont effacées quand il redémarre.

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
