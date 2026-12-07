jest.mock('@/features/auth/services/secure-storage.service', () => ({
  secureStorage: { getToken: jest.fn().mockResolvedValue('tok-test') },
}));

import { saisirReception, validerReception } from '../logistique-api.service';

const LIGNES = [{ id: 'l1', quantite_recue: 30, ecart_type: 'conforme' }];
const MESSAGE_DESTINATION_CHANGEE =
  "La destination de ce transfert a changé : la réception n'a pas été enregistrée. Actualisez la page.";

function reponse(status: number, json: Record<string, unknown>) {
  return { ok: status >= 200 && status < 300, status, json: async () => json };
}

function corpsEnvoye(): Record<string, unknown> {
  const [, init] = (global.fetch as jest.Mock).mock.calls[0];
  return JSON.parse(init.body);
}

describe('réception d’un transfert — destination attendue (ADR 0077)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it('la saisie envoie la destination affichée avec les lignes', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(reponse(200, { data: { id: 't1' } }));

    const result = await saisirReception('t1', LIGNES, 'site-sonfonia');

    expect(result.ok).toBe(true);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('/api/v1/backoffice/logistique/transferts/t1/reception');
    expect(init.method).toBe('PUT');
    expect(corpsEnvoye()).toEqual({ lignes: LIGNES, destination_attendue_id: 'site-sonfonia' });
  });

  it('la validation envoie la destination affichée', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(reponse(200, { id: 't1' }));

    const result = await validerReception('t1', 'site-sonfonia');

    expect(result.ok).toBe(true);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('/transferts/t1/valider-reception');
    expect(init.method).toBe('POST');
    expect(corpsEnvoye()).toEqual({ destination_attendue_id: 'site-sonfonia' });
  });

  it('un transfert redirigé entre-temps remonte son code et le message serveur', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      reponse(422, { message: MESSAGE_DESTINATION_CHANGEE, code: 'transfert_destination_changee' })
    );

    const result = await validerReception('t1', 'site-sonfonia');

    expect(result).toEqual({
      ok: false,
      error: MESSAGE_DESTINATION_CHANGEE,
      code: 'transfert_destination_changee',
    });
  });

  it('un réceptionnaire qui n’a plus accès (403) est signalé', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(reponse(403, { message: 'This action is unauthorized.' }));

    const result = await saisirReception('t1', LIGNES, 'site-sonfonia');

    expect(result).toEqual({ ok: false, error: 'This action is unauthorized.', code: 'acces_refuse' });
  });

  it('une erreur de validation ordinaire ne porte aucun code', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      reponse(422, { message: 'Erreur', errors: { 'lignes.0.ecart_type': ['Le type d\'écart est invalide.'] } })
    );

    const result = await saisirReception('t1', LIGNES, 'site-sonfonia');

    expect(result).toEqual({ ok: false, error: "Le type d'écart est invalide.", code: undefined });
  });
});
