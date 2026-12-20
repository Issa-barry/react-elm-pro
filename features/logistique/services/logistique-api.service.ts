import { secureStorage } from '@/features/auth/services/secure-storage.service';
import type { ApiResult } from '@/features/auth/types/auth.types';
import type { EcartEnvoye } from '../lib/ecarts';
import type {
  Commission,
  CreateTransfertInput,
  ProduitRef,
  SiteRef,
  Transfert,
  VehiculeRef,
} from '../types/logistique.types';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

async function headers(): Promise<Record<string, string>> {
  const token = await secureStorage.getToken();
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * Refus d'une réception : `code` = `transfert_destination_changee` si le transfert a été redirigé
 * (ADR 0077), `acces_refuse` si l'utilisateur n'est plus réceptionnaire (403).
 */
export const CODES_RECEPTION_A_RELIRE = ['transfert_destination_changee', 'acces_refuse'];

/** Refus du serveur quand l'application est trop ancienne pour son contrôle des écarts (ADR 0081). */
export const CODE_APPLICATION_A_METTRE_A_JOUR = 'application_a_mettre_a_jour';

/** Écarts d'une ligne envoyés avec la validation de la réception (ADR 0081, ECLOG-012). */
export interface LigneValidationReception {
  id: string;
  ecarts: EcartEnvoye[];
  quantite_excedent?: number;
  commentaire_excedent?: string | null;
}

function receptionError(res: Response, json: Record<string, unknown>, fallback: string) {
  const code = typeof json.code === 'string' ? json.code : res.status === 403 ? 'acces_refuse' : undefined;
  return { ok: false as const, error: parseError(json, fallback), code };
}

function parseError(json: Record<string, unknown>, fallback: string): string {
  if (json.errors && typeof json.errors === 'object') {
    return Object.values(json.errors as Record<string, string[]>)
      .flat()
      .join(' ');
  }
  return (json.message as string) ?? fallback;
}

export async function fetchTransferts(params?: {
  statut?: string;
  search?: string;
}): Promise<ApiResult<Transfert[]>> {
  try {
    const qs = new URLSearchParams();
    if (params?.statut) qs.set('statut', params.statut);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/transferts${query}`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement transferts') };
    return { ok: true, data: Array.isArray(json) ? json : (json.data ?? []) };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function fetchTransfert(id: string): Promise<ApiResult<Transfert>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/transferts/${id}`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement transfert') };
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

/**
 * Enregistre les quantités reçues, sans motif : les motifs partent avec la validation (ADR 0081).
 * `destinationAttendueId` : destination affichée à l'ouverture de la réception. Le serveur refuse
 * si le transfert a été redirigé entre-temps (ADR 0077) ; le champ y devient obligatoire.
 */
export async function saisirReception(
  id: string,
  lignes: { id: string; quantite_recue: number }[],
  destinationAttendueId: string
): Promise<ApiResult<Transfert>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/transferts/${id}/reception`, {
      method: 'PUT',
      headers: await headers(),
      body: JSON.stringify({ lignes, destination_attendue_id: destinationAttendueId }),
    });
    const json = await res.json();
    if (!res.ok) return receptionError(res, json, 'Erreur saisie réception');
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

/**
 * Valide la réception avec le motif de chaque écart (un seul par ligne), l'excédent déclaré et le
 * commentaire général facultatif, enregistré dans la trace de la réception (ADR 0081).
 */
export async function validerReception(
  id: string,
  destinationAttendueId: string,
  lignes?: LigneValidationReception[],
  enPlus: { commentaire?: string } = {}
): Promise<ApiResult<Transfert>> {
  try {
    const res = await fetch(
      `${API_URL}/api/v1/backoffice/logistique/transferts/${id}/valider-reception`,
      {
        method: 'POST',
        headers: await headers(),
        body: JSON.stringify({
          destination_attendue_id: destinationAttendueId,
          ...(lignes ? { lignes } : {}),
          ...enPlus,
        }),
      }
    );
    const json = await res.json();
    if (!res.ok) return receptionError(res, json, 'Erreur validation réception');
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function validationAdmin(
  id: string,
  data: { decision: 'accord' | 'refus' | 'invalider'; motif?: string; montant_par_pack?: number }
): Promise<ApiResult<Transfert>> {
  try {
    const res = await fetch(
      `${API_URL}/api/v1/backoffice/logistique/transferts/${id}/validation-admin`,
      { method: 'POST', headers: await headers(), body: JSON.stringify(data) }
    );
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur validation admin') };
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function fetchRessources(): Promise<ApiResult<{ user_site: SiteRef | null; sites: SiteRef[]; vehicules: VehiculeRef[] }>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/ressources`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement ressources') };
    return { ok: true, data: json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function fetchProduits(): Promise<ApiResult<ProduitRef[]>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/produits`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement produits') };
    const data = Array.isArray(json) ? json : (json.data ?? []);
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function createTransfert(input: CreateTransfertInput): Promise<ApiResult<Transfert>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/transferts`, {
      method: 'POST',
      headers: await headers(),
      body: JSON.stringify(input),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur création transfert') };
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function fetchCommissions(): Promise<ApiResult<Commission[]>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/commissions`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement commissions') };
    return { ok: true, data: Array.isArray(json) ? json : (json.data ?? []) };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}

export async function fetchCommission(id: string): Promise<ApiResult<Commission>> {
  try {
    const res = await fetch(`${API_URL}/api/v1/backoffice/logistique/commissions/${id}`, {
      headers: await headers(),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: parseError(json, 'Erreur chargement commission') };
    return { ok: true, data: json.data ?? json };
  } catch {
    return { ok: false, error: 'Erreur réseau' };
  }
}
