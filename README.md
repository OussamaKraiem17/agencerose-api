# Agence Rose — Backend

Backend NestJS + PostgreSQL (Prisma) de la plateforme immobiliere Agence Rose.

## Demarrage

1. Copier `.env.example` en `.env` et renseigner `DATABASE_URL` et `DIRECT_URL` (PostgreSQL). En local, les deux URLs peuvent être identiques. Avec Neon, utiliser l'URL poolee pour `DATABASE_URL` et l'URL directe pour `DIRECT_URL`.
2. Installer les dependances : `npm install`
3. Generer le client Prisma : `npm run prisma:generate`
4. Creer la premiere migration (cree les tables) : `npm run prisma:migrate:dev`
5. (Optionnel) Injecter des donnees de reference : `npm run prisma:seed`
6. Lancer en developpement : `npm run start:dev`

L'API demarre sur `http://localhost:3000/api/v1`, la documentation Swagger sur `http://localhost:3000/docs`.

## Stockage des images (Cloudflare R2)

Les nouvelles photos de biens, logos d'agence et photos d'agents sont envoyés vers Cloudflare R2. Renseigner dans l'environnement du backend :

- `R2_ACCOUNT_ID` : Account ID Cloudflare (pas l'identifiant du bucket)
- `R2_ACCESS_KEY_ID` et `R2_SECRET_ACCESS_KEY` : clés d'un token API R2 limité à ce bucket
- `R2_BUCKET_NAME` : nom exact du bucket
- `R2_PUBLIC_URL` : URL HTTPS publique R2.dev ou domaine personnalisé relié au bucket
- `R2_DOCUMENTS_BUCKET_NAME` : bucket privé séparé pour les contrats et pièces justificatives
- `R2_ENDPOINT` : optionnel, par défaut `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`

Le bucket d'images doit autoriser la lecture publique via `R2_PUBLIC_URL` (ou utiliser un domaine personnalisé). Les documents utilisent `R2_DOCUMENTS_BUCKET_NAME` sans accès public et sont servis par URL signée temporaire. Les objets d'images sont organisés sous `properties/`, `agencies/` et `agents/`.

## Structure

```
prisma/
  schema.prisma        Schema de donnees complet (voir modele de donnees)
  seed.ts               Donnees de reference pour le developpement
src/
  main.ts                Bootstrap Nest (Swagger, securite, validation globale)
  app.module.ts           Module racine, assemble tous les modules metier
  prisma/                 PrismaService/PrismaModule global (injectable partout)
  modules/
    auth/                 Authentification, JWT, RBAC
    users/                Comptes, profils, roles cumulables
    properties/           Biens : cycle de vie, recherche, favoris
    agencies/              Agences partenaires, abonnements
    agents/                 Agents/courtiers
    promoters/              Promoteurs
    programs/               Programmes neufs, batiments, lots
    appointments/            Rendez-vous / visites
    crm/                      CRM Agence Rose (20 modules du cahier des charges)
    finance/                   Factures, paiements, commissions
    notifications/              Notifications multicanal
    admin/                       Administration, moderation, audit
    content/                      Pages de contenu, guides, FAQ
```

Chaque dossier de `modules/` est pour l'instant un squelette (`*.module.ts` vide) —
a completer avec ses `Controller`, `Service` et `DTO` au fur et a mesure du developpement,
module par module.

## Regle metier critique a ne jamais casser

Une visite confirmee (`Appointment`) ne fait JAMAIS passer un bien (`Property`) a l'etat
reserve. Seule une decision commerciale formelle (`Deal` accepte, option, acompte) peut le
faire. Voir RG-002 dans le cahier des charges.
