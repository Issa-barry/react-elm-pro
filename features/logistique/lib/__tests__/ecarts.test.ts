import {
  commentaireEnvoye,
  ecartDe,
  ecartsEnvoyes,
  erreursLigne,
  excedentEnvoye,
  optionsPour,
  sensDe,
} from '../ecarts';
import type { MotifsEcart } from '../../types/logistique.types';

const MOTIFS: MotifsEcart = {
  chargement_transfert: {
    surplus: [],
    manquant: [
      { value: 'casse', label: 'Casse', commentaire_obligatoire: false },
      { value: 'autre', label: 'Autre', commentaire_obligatoire: false },
    ],
  },
};

describe('écart et motifs proposés', () => {
  it('l’écart vient de la référence du serveur', () => {
    expect(ecartDe('95', 100)).toBe(-5);
    expect(ecartDe('', 100)).toBeNull();
    expect(ecartDe('95', null)).toBeNull();
    expect(sensDe(-5)).toBe('manquant');
    expect(sensDe(0)).toBe('conforme');
  });

  it('les motifs proposés sont ceux du serveur pour l’étape et le sens', () => {
    expect(optionsPour(MOTIFS, 'chargement_transfert', -5).map(o => o.value)).toEqual(['casse', 'autre']);
    expect(optionsPour(MOTIFS, 'chargement_transfert', 0)).toEqual([]);
    expect(optionsPour(undefined, 'chargement_transfert', -5)).toEqual([]);
  });
});

describe('envoi (D8 révisée : un seul motif par ligne)', () => {
  it('le motif choisi couvre tout l’écart, sans commentaire', () => {
    expect(ecartsEnvoyes(-5, 'casse')).toEqual([{ motif: 'casse', quantite: 5 }]);
    expect(ecartsEnvoyes(-5, 'autre')).toEqual([{ motif: 'autre', quantite: 5 }]);
  });

  it('une ligne conforme ou sans motif n’envoie rien', () => {
    expect(ecartsEnvoyes(0, 'casse')).toEqual([]);
    expect(ecartsEnvoyes(null, 'casse')).toEqual([]);
    expect(ecartsEnvoyes(-5, null)).toEqual([]);
  });

  it('le commentaire général n’est envoyé que s’il est renseigné', () => {
    expect(commentaireEnvoye('')).toEqual({});
    expect(commentaireEnvoye('   ')).toEqual({});
    expect(commentaireEnvoye(' Pluie au départ ')).toEqual({ commentaire: 'Pluie au départ' });
  });

  it('l’excédent n’est envoyé qu’avec une quantité', () => {
    expect(excedentEnvoye(null)).toEqual({});
    expect(excedentEnvoye({ quantite: '', commentaire: 'x' })).toEqual({});
    expect(excedentEnvoye({ quantite: '4', commentaire: ' Lot voisin ' })).toEqual({ quantite_excedent: 4, commentaire_excedent: 'Lot voisin' });
  });
});

describe('erreurs avant l’envoi', () => {
  const base = { saisie: '95', reference: 100, plafond: 100, options: MOTIFS.chargement_transfert.manquant };

  it('un écart sans motif est signalé', () => {
    expect(erreursLigne('Bidon', { ...base, motif: null })).toEqual(["« Bidon » : choisissez le motif de l'écart (-5)."]);
  });

  it('un motif qui n’est plus proposé est signalé', () => {
    expect(erreursLigne('Bidon', { ...base, motif: 'ajout_demande' })).toEqual(["« Bidon » : choisissez le motif de l'écart (-5)."]);
  });

  it('« Autre » suffit, sans commentaire (ECLOG-005 révisée)', () => {
    expect(erreursLigne('Bidon', { ...base, motif: 'autre' })).toEqual([]);
  });

  it('une quantité au-delà du plafond du serveur est signalée', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '101', motif: null })[0]).toContain('au plus 100');
  });

  it('un excédent sans quantité est signalé', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '100', motif: null, excedent: { quantite: '', commentaire: '' } })).toEqual([
      "« Bidon » : indiquez la quantité de l'excédent (au moins 1), ou retirez-le.",
    ]);
  });

  it('une ligne conforme et complète passe', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '100', motif: null })).toEqual([]);
  });
});
