jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: 't1' }),
}));

jest.mock('@/shared/contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      primary: '#2563eb', primaryLight: '#dbeafe', background: '#e8edf5', surface: '#ffffff',
      text: '#020617', textMuted: '#64748b', border: '#e2e8f0',
      danger: '#ef4444', warning: '#f59e0b', success: '#22c55e',
    },
    isDark: false,
  }),
}));

jest.mock('../../hooks/useTransfertDetail');
jest.mock('../../services/logistique-api.service', () => ({
  CODES_RECEPTION_A_RELIRE: ['transfert_destination_changee', 'acces_refuse'],
  saisirReception: jest.fn(),
  validerReception: jest.fn(),
}));

import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ReceptionScreen from '../ReceptionScreen';
import { useTransfertDetail } from '../../hooks/useTransfertDetail';
import { saisirReception, validerReception } from '../../services/logistique-api.service';
import type { Transfert } from '../../types/logistique.types';

const TRANSFERT = {
  id: 't1',
  reference: 'TRF-191226-001',
  site_source: { id: 's1', nom: 'Source' },
  site_destination: { id: 'site-dest', nom: 'Destination' },
  motifs_ecart: {
    reception_transfert: {
      surplus: [],
      manquant: [
        { value: 'casse', label: 'Casse', commentaire_obligatoire: false },
        { value: 'perte', label: 'Perte', commentaire_obligatoire: false },
        { value: 'autre', label: 'Autre', commentaire_obligatoire: false },
      ],
    },
  },
  lignes: [
    {
      id: 'l1', produit_nom: 'Bidon', quantite_demandee: 100, quantite_chargee: 100, quantite_retournee: 0,
      ecarts: { chargement: { reference: 100, plafond: null, ecart: null }, reception: { reference: 100, plafond: 100, ecart: null } },
    },
  ],
} as unknown as Transfert;

const alerte = jest.spyOn(Alert, 'alert');

function confirmerAlerte() {
  const boutons = alerte.mock.calls[alerte.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  boutons.find(b => b.text === 'Valider')?.onPress?.();
}

describe('ReceptionScreen (ADR 0081, lot 6)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useTransfertDetail as jest.Mock).mockReturnValue({ transfert: TRANSFERT, loading: false, error: null, load: jest.fn() });
    (saisirReception as jest.Mock).mockResolvedValue({ ok: true, data: TRANSFERT });
    (validerReception as jest.Mock).mockResolvedValue({ ok: true, data: TRANSFERT });
  });

  it('n’affiche plus de choix du type d’écart : le sens est calculé', () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '96');

    expect(screen.getByText('Écart -4 · Manquant')).toBeTruthy();
    expect(screen.queryByText('Cassé')).toBeNull();
    expect(screen.getByLabelText('Motif Casse : Bidon')).toBeTruthy();
  });

  it('envoie les quantités puis la validation avec un seul motif, l’excédent et le commentaire général', async () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '95');
    fireEvent.press(screen.getByLabelText('Motif Casse : Bidon'));
    // Choisir un autre motif remplace le premier : jamais deux motifs sur la ligne.
    fireEvent.press(screen.getByLabelText('Motif Perte : Bidon'));
    fireEvent.press(screen.getByText('+ Déclarer un excédent'));
    fireEvent.changeText(screen.getByLabelText('Excédent : Bidon'), '4');
    fireEvent.changeText(screen.getByLabelText("Commentaire de l'excédent : Bidon"), ' Lot voisin ');
    fireEvent.changeText(screen.getByLabelText('Commentaire général de la réception'), ' Contrôlé avec le chauffeur ');

    fireEvent.press(screen.getByText('Valider la réception'));
    await act(async () => { confirmerAlerte(); });

    expect(saisirReception).toHaveBeenCalledWith('t1', [{ id: 'l1', quantite_recue: 95 }], 'site-dest');
    expect(validerReception).toHaveBeenCalledWith(
      't1',
      'site-dest',
      [{
        id: 'l1',
        ecarts: [{ motif: 'perte', quantite: 5 }],
        quantite_excedent: 4,
        commentaire_excedent: 'Lot voisin',
      }],
      { commentaire: 'Contrôlé avec le chauffeur' }
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('aucune répartition ni commentaire par motif (D8 et ECLOG-005 révisées)', () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '95');
    fireEvent.press(screen.getByLabelText('Motif Autre : Bidon'));

    expect(screen.queryByText('+ Ajouter un motif')).toBeNull();
    expect(screen.queryByLabelText(/Quantité du motif/)).toBeNull();
    expect(screen.queryByLabelText(/Commentaire du motif/)).toBeNull();
    expect(screen.getAllByTestId('motif-ecart')).toHaveLength(1);
  });

  it('« Autre » suffit, sans commentaire', async () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '95');
    fireEvent.press(screen.getByLabelText('Motif Autre : Bidon'));

    fireEvent.press(screen.getByText('Valider la réception'));
    await act(async () => { confirmerAlerte(); });

    expect(validerReception).toHaveBeenCalledWith('t1', 'site-dest', [{ id: 'l1', ecarts: [{ motif: 'autre', quantite: 5 }] }], {});
  });

  it('un écart sans motif n’est pas envoyé', () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '96');

    fireEvent.press(screen.getByText('Valider la réception'));

    expect(alerte).toHaveBeenCalledWith('Réception incomplète', expect.stringContaining('choisissez le motif'));
    expect(saisirReception).not.toHaveBeenCalled();
  });

  it('une ligne conforme est validée sans motif', async () => {
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '100');

    fireEvent.press(screen.getByText('Valider la réception'));
    await act(async () => { confirmerAlerte(); });

    expect(validerReception).toHaveBeenCalledWith('t1', 'site-dest', [{ id: 'l1', ecarts: [] }], {});
  });

  it('un double appui n’envoie la réception qu’une fois', async () => {
    let terminer: (v: unknown) => void = () => {};
    (saisirReception as jest.Mock).mockReturnValue(new Promise(r => { terminer = r; }));
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '100');

    fireEvent.press(screen.getByText('Valider la réception'));
    await act(async () => { confirmerAlerte(); });
    await act(async () => { confirmerAlerte(); });
    await act(async () => { terminer({ ok: true, data: TRANSFERT }); });

    expect(saisirReception).toHaveBeenCalledTimes(1);
    expect(validerReception).toHaveBeenCalledTimes(1);
  });

  it('affiche le refus du serveur et ne quitte pas l’écran', async () => {
    (validerReception as jest.Mock).mockResolvedValue({ ok: false, error: '« Bidon » : les motifs couvrent 4 sur un écart de -5.' });
    render(<ReceptionScreen />);
    fireEvent.changeText(screen.getByLabelText('Quantité reçue : Bidon'), '100');

    fireEvent.press(screen.getByText('Valider la réception'));
    await act(async () => { confirmerAlerte(); });

    expect(alerte).toHaveBeenLastCalledWith('Réception non validée', '« Bidon » : les motifs couvrent 4 sur un écart de -5.');
    expect(router.back).not.toHaveBeenCalled();
  });
});
