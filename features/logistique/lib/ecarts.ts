import type { MotifEcartOption, MotifsEcart, SensEcart } from '../types/logistique.types';

/**
 * Saisie des écarts d'un transfert (ADR 0081). Le serveur fournit les motifs proposés, la quantité
 * de référence et le plafond ; l'application calcule seulement l'écart affiché et prépare l'envoi.
 * Un seul motif par ligne, qui couvre tout l'écart (D8 révisée le 20/12/2026) ; aucun commentaire
 * par motif, « Autre » compris (ECLOG-005 révisée) : un commentaire général facultatif accompagne
 * la validation. Le serveur revérifie tout : les contrôles d'ici évitent un aller-retour.
 */

/** Marchandise en trop déclarée à la réception d'un transfert, hors stock (ECLOG-010). */
export interface ExcedentSaisi {
  quantite: string;
  commentaire: string;
}

/** Motif envoyé pour une ligne en écart : toujours un seul, sur toute la quantité. */
export interface EcartEnvoye {
  motif: string;
  quantite: number;
}

export function entier(valeur: string): number | null {
  const texte = valeur.trim();
  return /^\d+$/.test(texte) ? Number(texte) : null;
}

/** Écart = saisie − référence du serveur ; null tant que la quantité n'est pas saisie. */
export function ecartDe(saisie: string, reference: number | null | undefined): number | null {
  const quantite = entier(saisie);
  return quantite === null || reference == null ? null : quantite - reference;
}

export function sensDe(ecart: number): SensEcart {
  return ecart === 0 ? 'conforme' : ecart > 0 ? 'surplus' : 'manquant';
}

export function libelleSens(sens: SensEcart): string {
  return sens === 'conforme' ? 'Conforme' : sens === 'surplus' ? 'Surplus' : 'Manquant';
}

/** Motifs proposés par le serveur pour l'étape et le sens de l'écart. */
export function optionsPour(
  motifs: MotifsEcart | undefined,
  etape: string,
  ecart: number | null
): MotifEcartOption[] {
  if (ecart === null || ecart === 0) return [];
  return motifs?.[etape]?.[ecart > 0 ? 'surplus' : 'manquant'] ?? [];
}

function texteOuNull(texte: string): string | null {
  const propre = texte.trim();
  return propre === '' ? null : propre;
}

/** Motif envoyé avec la validation : le seul motif choisi couvre tout l'écart. */
export function ecartsEnvoyes(ecart: number | null, motif: string | null): EcartEnvoye[] {
  if (ecart === null || ecart === 0 || !motif) return [];
  return [{ motif, quantite: Math.abs(ecart) }];
}

/** Commentaire général de l'opération : envoyé seulement s'il est renseigné. */
export function commentaireEnvoye(commentaire: string): { commentaire?: string } {
  const texte = texteOuNull(commentaire);
  return texte === null ? {} : { commentaire: texte };
}

export function excedentEnvoye(excedent: ExcedentSaisi | null): {
  quantite_excedent?: number;
  commentaire_excedent?: string | null;
} {
  const quantite = excedent ? entier(excedent.quantite) : null;
  if (!excedent || quantite === null || quantite <= 0) return {};
  return { quantite_excedent: quantite, commentaire_excedent: texteOuNull(excedent.commentaire) };
}

function signe(ecart: number): string {
  return `${ecart > 0 ? '+' : ''}${ecart}`;
}

/** Erreurs de saisie d'une ligne, avant l'envoi. */
export function erreursLigne(
  article: string,
  ligne: {
    saisie: string;
    reference: number | null | undefined;
    plafond?: number | null;
    motif: string | null;
    options: MotifEcartOption[];
    excedent?: ExcedentSaisi | null;
  }
): string[] {
  const erreurs: string[] = [];
  const quantite = entier(ligne.saisie);
  if (quantite === null) return [`« ${article} » : indiquez la quantité.`];

  if (ligne.plafond != null && quantite > ligne.plafond) {
    erreurs.push(`« ${article} » : au plus ${ligne.plafond}. Déclarez la marchandise en trop comme excédent.`);
    return erreurs;
  }

  const ecart = ecartDe(ligne.saisie, ligne.reference);
  if (ecart !== null && ecart !== 0) {
    if (ligne.options.length === 0) {
      erreurs.push(`« ${article} » : les motifs ne sont pas disponibles, rouvrez le transfert.`);
    } else if (!ligne.motif || !ligne.options.some(o => o.value === ligne.motif)) {
      erreurs.push(`« ${article} » : choisissez le motif de l'écart (${signe(ecart)}).`);
    }
  }

  if (ligne.excedent && (entier(ligne.excedent.quantite) ?? 0) < 1) {
    erreurs.push(`« ${article} » : indiquez la quantité de l'excédent (au moins 1), ou retirez-le.`);
  }

  return erreurs;
}
