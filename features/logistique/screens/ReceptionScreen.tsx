import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/shared/contexts/ThemeContext';
import { MotifEcart } from '../components/MotifEcart';
import { useTransfertDetail } from '../hooks/useTransfertDetail';
import {
  commentaireEnvoye,
  ecartDe,
  ecartsEnvoyes,
  erreursLigne,
  excedentEnvoye,
  libelleSens,
  optionsPour,
  sensDe,
  type ExcedentSaisi,
} from '../lib/ecarts';
import {
  CODES_RECEPTION_A_RELIRE,
  saisirReception,
  validerReception,
} from '../services/logistique-api.service';
import type { TransfertLigne } from '../types/logistique.types';

const ETAPE = 'reception_transfert';

interface LigneState {
  quantite_recue: string;
  /** Seul motif de l'écart (D8 révisée) ; null tant qu'aucun n'est choisi. */
  motif: string | null;
  excedent: ExcedentSaisi | null;
}

function formatNum(val: number | null | undefined): string {
  if (val == null) return '—';
  return new Intl.NumberFormat('fr-FR').format(val);
}

function article(ligne: TransfertLigne): string {
  return ligne.produit_nom ?? 'Produit';
}

/**
 * Réception d'un transfert (ADR 0081) : la quantité reçue en bon état, un seul motif d'écart choisi
 * parmi ceux du serveur (D8 révisée le 20/12/2026), sans commentaire par ligne, et, à part, la
 * marchandise en trop (excédent, avec son propre commentaire). Un commentaire général facultatif,
 * après les lignes, est enregistré dans la trace de la réception. Les quantités sont enregistrées
 * puis la réception est validée avec ses motifs, en une seule action.
 */
export default function ReceptionScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { transfert, loading, error, load } = useTransfertDetail(id ?? '');
  const [lignesState, setLignesState] = useState<Record<string, LigneState>>({});
  const [commentaire, setCommentaire] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const enCours = useRef(false);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (transfert) {
      const init: Record<string, LigneState> = {};
      transfert.lignes.forEach(l => {
        init[l.id] = { quantite_recue: '', motif: null, excedent: null };
      });
      setLignesState(init);
    }
  }, [transfert]);

  const reference = useCallback((l: TransfertLigne) => l.ecarts?.reception.reference ?? null, []);

  const modifierQuantite = useCallback((ligne: TransfertLigne, valeur: string) => {
    setLignesState(prev => {
      const actuel = prev[ligne.id];
      const avant = ecartDe(actuel.quantite_recue, reference(ligne));
      const apres = ecartDe(valeur, reference(ligne));
      // Le sens change : les motifs proposés aussi, le motif choisi est retiré.
      const memeSens = avant !== null && apres !== null && sensDe(avant) === sensDe(apres);
      return { ...prev, [ligne.id]: { ...actuel, quantite_recue: valeur, motif: memeSens ? actuel.motif : null } };
    });
  }, [reference]);

  const modifier = useCallback((idLigne: string, champ: 'motif' | 'excedent', valeur: unknown) => {
    setLignesState(prev => ({ ...prev, [idLigne]: { ...prev[idLigne], [champ]: valeur } }));
  }, []);

  const toutesSaisies = useMemo(() => {
    if (!transfert || transfert.lignes.length === 0) return false;
    return transfert.lignes.every(l => /^\d+$/.test(lignesState[l.id]?.quantite_recue.trim() ?? ''));
  }, [transfert, lignesState]);

  const envoyer = useCallback(async () => {
    if (!transfert || enCours.current) return;
    enCours.current = true;
    setEnvoi(true);
    const destinationAttendueId = transfert.site_destination.id;

    const quantites = transfert.lignes.map(l => ({ id: l.id, quantite_recue: Number(lignesState[l.id].quantite_recue) }));
    const lignes = transfert.lignes.map(l => {
      const etat = lignesState[l.id];
      return {
        id: l.id,
        ecarts: ecartsEnvoyes(ecartDe(etat.quantite_recue, reference(l)), etat.motif),
        ...excedentEnvoye(etat.excedent),
      };
    });

    // Destination affichée : refus serveur si le transfert a été redirigé entre-temps (ADR 0077).
    const saisie = await saisirReception(id ?? '', quantites, destinationAttendueId);
    const result = saisie.ok
      ? await validerReception(id ?? '', destinationAttendueId, lignes, commentaireEnvoye(commentaire))
      : saisie;

    enCours.current = false;
    setEnvoi(false);
    if (result.ok) {
      router.back();
      return;
    }
    Alert.alert('Réception non validée', result.error);
    // Transfert redirigé entre-temps : la réception est à saisir sur le transfert tel qu'il est.
    if (result.code && CODES_RECEPTION_A_RELIRE.includes(result.code)) load();
  }, [transfert, lignesState, commentaire, id, load, reference]);

  const handleValider = useCallback(() => {
    if (!transfert || enCours.current) return;
    const erreurs = transfert.lignes.flatMap(l => {
      const etat = lignesState[l.id];
      return erreursLigne(article(l), {
        saisie: etat.quantite_recue,
        reference: reference(l),
        plafond: l.ecarts?.reception.plafond,
        motif: etat.motif,
        options: optionsPour(transfert.motifs_ecart, ETAPE, ecartDe(etat.quantite_recue, reference(l))),
        excedent: etat.excedent,
      });
    });
    if (erreurs.length > 0) {
      Alert.alert('Réception incomplète', erreurs.join('\n'));
      return;
    }
    Alert.alert(
      'Valider la réception',
      'Confirmer la réception ? Le stock du site de destination sera mis à jour.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Valider', onPress: () => { envoyer(); } },
      ]
    );
  }, [transfert, lignesState, envoyer, reference]);

  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (loading || error || !transfert) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Text style={[styles.backLabel, { color: colors.primary }]}>‹ Retour</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          {loading
            ? <ActivityIndicator color={colors.primary} size="large" />
            : <Text style={{ color: colors.danger }}>{error ?? 'Erreur.'}</Text>}
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={[styles.backLabel, { color: colors.primary }]}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Saisie réception</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {transfert.reference} · {transfert.site_source.nom} → {transfert.site_destination.nom}
        </Text>
        <Text style={[styles.consigne, { color: colors.textMuted }]}>
          Saisissez la quantité reçue en bon état (la marchandise cassée n&apos;est pas comptée), puis le motif
          de tout écart (un seul motif par ligne). La marchandise en trop dans le véhicule se déclare à part,
          comme excédent.
        </Text>

        {transfert.lignes.map((ligne: TransfertLigne) => {
          const ls = lignesState[ligne.id];
          if (!ls) return null;
          const ecart = ecartDe(ls.quantite_recue, reference(ligne));
          const options = optionsPour(transfert.motifs_ecart, ETAPE, ecart);
          const retournee = ligne.quantite_retournee ?? 0;
          return (
            <View key={ligne.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.produitNom, { color: colors.text }]} numberOfLines={2}>{article(ligne)}</Text>
              <Text style={[styles.reference, { color: colors.textMuted }]}>
                Chargé : {formatNum(ligne.quantite_chargee)}
                {retournee > 0 ? ` · Retourné : ${formatNum(retournee)}` : ''}
                {` · Attendu : ${formatNum(reference(ligne))}`}
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Quantité reçue</Text>
              <View style={[styles.inputWrap, { borderColor: colors.border, backgroundColor: colors.background }]}>
                <TextInput
                  accessibilityLabel={`Quantité reçue : ${article(ligne)}`}
                  style={[styles.input, { color: colors.text }]}
                  value={ls.quantite_recue}
                  onChangeText={v => modifierQuantite(ligne, v.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  maxLength={6}
                  editable={!envoi}
                />
              </View>

              {ecart !== null && (
                <Text
                  testID={`sens-${ligne.id}`}
                  style={[styles.sens, { color: ecart === 0 ? colors.success : colors.warning }]}
                >
                  {ecart === 0 ? 'Conforme' : `Écart ${ecart > 0 ? '+' : ''}${ecart} · ${libelleSens(sensDe(ecart))}`}
                </Text>
              )}

              {ecart !== null && ecart !== 0 && (
                options.length > 0 ? (
                  <MotifEcart
                    article={article(ligne)}
                    options={options}
                    motif={ls.motif}
                    onChange={motif => modifier(ligne.id, 'motif', motif)}
                    disabled={envoi}
                  />
                ) : (
                  <Text style={{ color: colors.danger, fontSize: 12 }}>
                    Motifs indisponibles : rouvrez le transfert.
                  </Text>
                )
              )}

              {ls.excedent ? (
                <View style={[styles.excedent, { borderColor: colors.border }]} testID="excedent">
                  <View style={styles.ligneExcedent}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Excédent</Text>
                    <TextInput
                      accessibilityLabel={`Excédent : ${article(ligne)}`}
                      style={[styles.quantiteExcedent, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
                      value={ls.excedent.quantite}
                      onChangeText={v => modifier(ligne.id, 'excedent', { ...ls.excedent, quantite: v.replace(/[^0-9]/g, '') })}
                      keyboardType="numeric"
                      maxLength={6}
                      editable={!envoi}
                    />
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer l'excédent : ${article(ligne)}`}
                      onPress={() => !envoi && modifier(ligne.id, 'excedent', null)}
                      style={styles.retirer}
                    >
                      <Text style={{ color: colors.danger, fontWeight: '600' }}>Retirer</Text>
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    accessibilityLabel={`Commentaire de l'excédent : ${article(ligne)}`}
                    style={[styles.commentaire, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
                    value={ls.excedent.commentaire}
                    onChangeText={v => modifier(ligne.id, 'excedent', { ...ls.excedent, commentaire: v })}
                    placeholder="Commentaire (facultatif)"
                    placeholderTextColor={colors.textMuted}
                    maxLength={500}
                    editable={!envoi}
                  />
                  <Text style={[styles.aide, { color: colors.textMuted }]}>
                    Marchandise en trop dans le véhicule : elle reste hors stock jusqu&apos;à sa décision sur le
                    back-office (« Écarts à régulariser »).
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => !envoi && modifier(ligne.id, 'excedent', { quantite: '', commentaire: '' })}
                >
                  <Text style={[styles.lien, { color: colors.primary }]}>+ Déclarer un excédent</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}

        <View style={[styles.commentaireBloc, { borderTopColor: colors.border }]}>
          <Text style={[styles.commentaireLabel, { color: colors.text }]}>
            Commentaire général <Text style={{ color: colors.textMuted, fontWeight: '400' }}>(facultatif)</Text>
          </Text>
          <TextInput
            accessibilityLabel="Commentaire général de la réception"
            style={[styles.commentaireGeneral, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
            value={commentaire}
            onChangeText={setCommentaire}
            placeholder="Remarque sur l'ensemble de la réception…"
            placeholderTextColor={colors.textMuted}
            maxLength={500}
            multiline
            editable={!envoi}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.btn, { backgroundColor: colors.success, opacity: !toutesSaisies || envoi ? 0.5 : 1 }]}
          onPress={handleValider}
          disabled={!toutesSaisies || envoi}
          activeOpacity={0.8}
        >
          {envoi ? (
            <View style={styles.btnContenu}>
              <ActivityIndicator color="#fff" size="small" />
              <Text style={styles.btnText}>Validation…</Text>
            </View>
          ) : (
            <Text style={styles.btnText}>Valider la réception</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    root:    { flex: 1, backgroundColor: colors.background },
    scroll:  { flex: 1 },
    content: { padding: 16, gap: 12 },
    center:  { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },

    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
    backBtn: { minWidth: 60 },
    backLabel: { fontSize: 17 },
    headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
    headerSpacer: { minWidth: 60 },

    subtitle: { fontSize: 13, marginBottom: 4 },
    consigne: { fontSize: 12, lineHeight: 17 },

    card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
    produitNom: { fontSize: 15, fontWeight: '600' },
    reference:  { fontSize: 12 },
    fieldLabel: { fontSize: 12, fontWeight: '600' },
    sens:       { fontSize: 13, fontWeight: '700' },

    inputWrap: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
    input:     { fontSize: 16, fontWeight: '700', textAlign: 'left' },

    excedent: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, padding: 10, gap: 8 },
    ligneExcedent: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    quantiteExcedent: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minWidth: 72, fontSize: 15, fontWeight: '700' },
    retirer: { marginLeft: 'auto', paddingVertical: 8, paddingHorizontal: 4 },
    commentaire: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
    aide: { fontSize: 11, lineHeight: 15 },
    lien: { fontSize: 13, fontWeight: '600', paddingVertical: 4 },

    commentaireBloc: { gap: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
    commentaireLabel: { fontSize: 13, fontWeight: '600' },
    commentaireGeneral: {
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      minHeight: 64,
      fontSize: 14,
      textAlignVertical: 'top',
    },

    footer: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
    btn:    { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
    btnContenu: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  });
}
