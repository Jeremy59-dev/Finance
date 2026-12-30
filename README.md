# Finance 2027

Application web installable sur smartphone (PWA), publiee avec GitHub Pages. Les transactions, budgets et rappels sont partages entre les appareils via Supabase.

## Configuration initiale

1. Cree un projet Supabase, de preference dans une region europeenne.
2. Dans **SQL Editor**, execute le contenu de `supabase/schema.sql`. La table est protegee par Row Level Security : un compte ne peut lire et modifier que ses propres donnees.
3. Dans **Authentication > Users**, cree un utilisateur avec l'adresse e-mail et le mot de passe que vous utiliserez tous les deux. Confirme son adresse si Supabase le demande.
4. Dans les reglages API du projet, copie le **Project URL** et la cle publique **publishable** (ou l'ancienne cle `anon`) dans `supabase-config.js`.
   ```js
   window.FINANCE_SUPABASE_CONFIG = {
       url: "https://<project-ref>.supabase.co",
       anonKey: "<cle-publique>"
   };
   ```
   - N'utilise jamais la cle `service_role` dans l'application ou dans GitHub.
   - La cle publique est visible dans le site ; les politiques RLS et l'authentification protegent les donnees.
5. Committe et pousse les changements sur la branche `main`. Dans **Settings > Pages**, selectionne **GitHub Actions**. Verifie ensuite que **Deploy to GitHub Pages** reussit dans l'onglet **Actions**.
6. Ouvre le lien GitHub Pages sur chaque appareil et connecte-vous avec le meme identifiant partage.

Adresse du site : https://jeremy59-dev.github.io/Finance/

La base demarre vide. Les anciennes donnees enregistrees localement dans un navigateur ne sont pas importees. Les changements sont envoyes a Supabase et les autres appareils connectes sont actualises toutes les quelques secondes. Une connexion Internet est necessaire pour charger et synchroniser les donnees.

Une transaction de revenu dont la description commence par « Salaire » ou « Paie » determine le jour du cycle mensuel. Le tableau de bord affiche les revenus et depenses du cycle actif, ajoute le solde reporte des cycles precedents et conserve toutes les transactions dans l'historique.

Pour transferer de l'argent vers le compte commun, choisis une depense sur le compte personnel et coche **Transfert vers le compte commun**. L'application cree le revenu correspondant sur le compte commun ; modifier ou supprimer la depense met aussi a jour le transfert lie.

Avec un compte partage, chaque personne a les memes droits et les modifications ne sont pas attribuees a une personne en particulier. Choisissez un mot de passe unique et partagez-le uniquement avec la personne concernee.

A ajouter : 
   - Transfert d'un compte perso au commun
   - imite d'affichage du nombre de dépense a 5
   - Ajout d'une Epargne différencié par personne + un retour commun
   - Affichage de tous les budgets
   - Ajout d'un agenda interactif avec notification sur téléphone
