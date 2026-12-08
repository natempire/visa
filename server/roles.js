// Single source of truth for role hierarchy — server-side. Mirrors src/context/AppContext.js's
// ROLES on the client. Admin sits above expert so every existing `roleMin: expert` /
// `['expert','senior']` check keeps working for admins automatically via level comparison,
// without needing to special-case 'admin' at every call site.
const ROLES_NIVEAU = { admin: 4, expert: 3, senior: 2, assistant: 1 };

// Rôle qui sert aux contrôles d'accès : un collaborateur senior à qui l'expert a donné les
// droits d'expert-comptable (utilisateurs.droits_expert) agit comme un expert sur les dossiers
// (tous les dossiers, bouclage, attestation…) tout en restant « senior » sur sa fiche. La
// gestion des comptes reste liée au vrai rôle (roleDuCompte).
function roleEffectif(utilisateur) {
  if (utilisateur.role === 'senior' && Number(utilisateur.droits_expert) === 1) return 'expert';
  return utilisateur.role;
}

module.exports = { ROLES_NIVEAU, roleEffectif };
