import type { MotifEcartOption, MotifsEcart, SensEcart } from '../types/logistique.types';

/**
 * Saisie des écarts d'un transfert (ADR 0081, lot 6). Le serveur fournit les motifs proposés, la
 * quantité de référence et le plafond ; l'application calcule seulement l'écart affiché et prépare
 * l'envoi. Le serveur revérifie tout à la validation : les contrôles d'ici évitent un aller-retour.
 */

/** Une part de l'écart : un motif et sa quantité (la seule part couvre tout l'écart). */
export interface PartSaisie {
  motif: string | null;
  quantite: string;
  commentaire: string;
}

/** Marchandise en trop déclarée à la réception d'un transfert, hors stock (ECLOG-010). */
export interface ExcedentSaisi {
  quantite: string;
  commentaire: string;
}

export interface EcartEnvoye {
  motif: string;
  quantite: number;
  commentaire: string | null;
}

export function partVide(): PartSaisie {
  return { motif: null, quantite: '', commentaire: '' };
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

function commentaire(texte: string): string | null {
  const propre = texte.trim();
  return propre === '' ? null : propre;
}

/** Parts envoyées avec la validation : une seule part couvre tout l'écart. */
export function ecartsEnvoyes(ecart: number | null, parts: PartSaisie[]): EcartEnvoye[] {
  if (ecart === null || ecart === 0) return [];
  if (parts.length === 1) {
    return [{ motif: parts[0].motif ?? '', quantite: Math.abs(ecart), commentaire: commentaire(parts[0].commentaire) }];
  }
  return parts.map(p => ({ motif: p.motif ?? '', quantite: entier(p.quantite) ?? 0, commentaire: commentaire(p.commentaire) }));
}

/** Quantité restant à répartir entre les motifs (négative si les motifs dépassent l'écart). */
export function resteARepartir(ecart: number, parts: PartSaisie[]): number {
  if (parts.length <= 1) return 0;
  return Math.abs(ecart) - parts.reduce((total, p) => total + (entier(p.quantite) ?? 0), 0);
}

export function excedentEnvoye(excedent: ExcedentSaisi | null): {
  quantite_excedent?: number;
  commentaire_excedent?: string | null;
} {
  const quantite = excedent ? entier(excedent.quantite) : null;
  if (!excedent || quantite === null || quantite <= 0) return {};
  return { quantite_excedent: quantite, commentaire_excedent: commentaire(excedent.commentaire) };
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
    parts: PartSaisie[];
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
    } else if (ligne.parts.some(p => !p.motif)) {
      erreurs.push(`« ${article} » : choisissez le motif de l'écart (${signe(ecart)}).`);
    } else if (ligne.parts.length > 1) {
      if (ligne.parts.some(p => (entier(p.quantite) ?? 0) < 1)) {
        erreurs.push(`« ${article} » : indiquez la quantité de chaque motif (au moins 1).`);
      } else if (resteARepartir(ecart, ligne.parts) !== 0) {
        const couvert = Math.abs(ecart) - resteARepartir(ecart, ligne.parts);
        erreurs.push(`« ${article} » : les motifs couvrent ${couvert} sur un écart de ${signe(ecart)}.`);
      }
    }
    for (const part of ligne.parts) {
      const option = ligne.options.find(o => o.value === part.motif);
      if (option?.commentaire_obligatoire && commentaire(part.commentaire) === null) {
        erreurs.push(`« ${article} » : le motif « ${option.label} » demande un commentaire.`);
      }
    }
  }

  if (ligne.excedent && (entier(ligne.excedent.quantite) ?? 0) < 1) {
    erreurs.push(`« ${article} » : indiquez la quantité de l'excédent (au moins 1), ou retirez-le.`);
  }

  return erreurs;
}
