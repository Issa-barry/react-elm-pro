import {
  ecartDe,
  ecartsEnvoyes,
  erreursLigne,
  excedentEnvoye,
  optionsPour,
  partVide,
  resteARepartir,
  sensDe,
} from '../ecarts';
import type { MotifsEcart } from '../../types/logistique.types';

const MOTIFS: MotifsEcart = {
  reception_transfert: {
    surplus: [],
    manquant: [
      { value: 'casse', label: 'Casse', commentaire_obligatoire: false },
      { value: 'autre', label: 'Autre', commentaire_obligatoire: true },
    ],
  },
};

const part = (motif: string | null, quantite = '', commentaire = '') => ({ motif, quantite, commentaire });

describe('écart et motifs proposés', () => {
  it('l’écart vient de la référence du serveur', () => {
    expect(ecartDe('95', 100)).toBe(-5);
    expect(ecartDe('', 100)).toBeNull();
    expect(ecartDe('95', null)).toBeNull();
    expect(sensDe(-5)).toBe('manquant');
    expect(sensDe(0)).toBe('conforme');
  });

  it('les motifs proposés sont ceux du serveur pour l’étape et le sens', () => {
    expect(optionsPour(MOTIFS, 'reception_transfert', -5).map(o => o.value)).toEqual(['casse', 'autre']);
    expect(optionsPour(MOTIFS, 'reception_transfert', 0)).toEqual([]);
    expect(optionsPour(undefined, 'reception_transfert', -5)).toEqual([]);
  });
});

describe('envoi des parts', () => {
  it('une seule part couvre tout l’écart', () => {
    expect(ecartsEnvoyes(-5, [part('casse', '', '  ')])).toEqual([{ motif: 'casse', quantite: 5, commentaire: null }]);
  });

  it('plusieurs parts gardent leurs quantités', () => {
    expect(ecartsEnvoyes(-5, [part('casse', '3'), part('autre', '2', 'Comptés deux fois')])).toEqual([
      { motif: 'casse', quantite: 3, commentaire: null },
      { motif: 'autre', quantite: 2, commentaire: 'Comptés deux fois' },
    ]);
  });

  it('une ligne conforme n’envoie aucune part', () => {
    expect(ecartsEnvoyes(0, [partVide()])).toEqual([]);
  });

  it('le reste à répartir suit les quantités des motifs', () => {
    expect(resteARepartir(-5, [part('casse', '3'), part(null, '')])).toBe(2);
    expect(resteARepartir(-5, [part('casse', '4'), part('autre', '3')])).toBe(-2);
  });

  it('l’excédent n’est envoyé qu’avec une quantité', () => {
    expect(excedentEnvoye(null)).toEqual({});
    expect(excedentEnvoye({ quantite: '', commentaire: 'x' })).toEqual({});
    expect(excedentEnvoye({ quantite: '4', commentaire: ' Lot voisin ' })).toEqual({ quantite_excedent: 4, commentaire_excedent: 'Lot voisin' });
  });
});

describe('erreurs avant l’envoi', () => {
  const base = { saisie: '95', reference: 100, plafond: 100, options: MOTIFS.reception_transfert.manquant };

  it('un écart sans motif est signalé', () => {
    expect(erreursLigne('Bidon', { ...base, parts: [partVide()] })).toEqual(["« Bidon » : choisissez le motif de l'écart (-5)."]);
  });

  it('« Autre » demande un commentaire (règle fournie par le serveur)', () => {
    expect(erreursLigne('Bidon', { ...base, parts: [part('autre')] })).toEqual(['« Bidon » : le motif « Autre » demande un commentaire.']);
  });

  it('des motifs qui ne couvrent pas l’écart sont signalés', () => {
    expect(erreursLigne('Bidon', { ...base, parts: [part('casse', '3'), part('autre', '1', 'x')] })).toEqual([
      '« Bidon » : les motifs couvrent 4 sur un écart de -5.',
    ]);
  });

  it('une quantité au-delà du plafond du serveur est signalée', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '101', parts: [partVide()] })[0]).toContain('au plus 100');
  });

  it('un excédent sans quantité est signalé', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '100', parts: [partVide()], excedent: { quantite: '', commentaire: '' } })).toEqual([
      "« Bidon » : indiquez la quantité de l'excédent (au moins 1), ou retirez-le.",
    ]);
  });

  it('une ligne conforme et complète passe', () => {
    expect(erreursLigne('Bidon', { ...base, saisie: '100', parts: [partVide()] })).toEqual([]);
  });
});
