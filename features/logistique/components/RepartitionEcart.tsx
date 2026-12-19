import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/shared/contexts/ThemeContext';
import { partVide, resteARepartir, type PartSaisie } from '../lib/ecarts';
import type { MotifEcartOption } from '../types/logistique.types';

interface Props {
  article: string;
  /** Écart calculé (saisie − référence du serveur), jamais nul ici. */
  ecart: number;
  /** Motifs proposés par le serveur pour l'étape et le sens. */
  options: MotifEcartOption[];
  parts: PartSaisie[];
  onChange: (parts: PartSaisie[]) => void;
  disabled?: boolean;
}

/**
 * Motifs d'un écart (ADR 0081) : par défaut un seul motif couvre tout l'écart ; « Ajouter un motif »
 * répartit la quantité entre plusieurs motifs, chacun choisi une seule fois.
 */
export function RepartitionEcart({ article, ecart, options, parts, onChange, disabled = false }: Props) {
  const { colors } = useTheme();
  const aQualifier = Math.abs(ecart);
  const reparti = parts.length > 1;
  const reste = resteARepartir(ecart, parts);

  const modifier = (index: number, champ: keyof PartSaisie, valeur: string | null) => {
    onChange(parts.map((p, i) => (i === index ? { ...p, [champ]: valeur } : p)));
  };

  const ajouter = () => {
    const premieres = parts.length === 1 ? [{ ...parts[0], quantite: String(aQualifier) }] : parts;
    onChange([...premieres, partVide()]);
  };

  const retirer = (index: number) => {
    const restantes = parts.filter((_, i) => i !== index);
    onChange(restantes.length === 1 ? [{ ...restantes[0], quantite: '' }] : restantes);
  };

  const peutAjouter =
    !disabled && parts.every(p => p.motif) && parts.length < options.length && parts.length < aQualifier;

  return (
    <View style={styles.bloc}>
      {parts.map((part, index) => {
        const choisisAilleurs = parts.filter((_, i) => i !== index).map(p => p.motif);
        const option = options.find(o => o.value === part.motif);
        return (
          <View key={index} style={[styles.part, reparti && { borderWidth: 1, borderColor: colors.border, padding: 10 }]} testID="part-ecart">
            {reparti && (
              <View style={styles.ligneQuantite}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Quantité</Text>
                <TextInput
                  accessibilityLabel={`Quantité du motif ${index + 1} : ${article}`}
                  style={[styles.quantite, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
                  value={part.quantite}
                  onChangeText={v => modifier(index, 'quantite', v.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  maxLength={6}
                  editable={!disabled}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Retirer le motif ${index + 1} : ${article}`}
                  onPress={() => !disabled && retirer(index)}
                  style={styles.retirer}
                >
                  <Text style={{ color: colors.danger, fontWeight: '600' }}>Retirer</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.chips}>
              {options
                .filter(o => !choisisAilleurs.includes(o.value))
                .map(o => {
                  const choisi = part.motif === o.value;
                  return (
                    <TouchableOpacity
                      key={o.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: choisi }}
                      accessibilityLabel={`Motif ${o.label}${reparti ? ` (${index + 1})` : ''} : ${article}`}
                      onPress={() => !disabled && modifier(index, 'motif', o.value)}
                      style={[
                        styles.chip,
                        {
                          borderColor: choisi ? colors.primary : colors.border,
                          backgroundColor: choisi ? colors.primaryLight : colors.background,
                        },
                      ]}
                    >
                      <Text style={[styles.chipLabel, { color: choisi ? colors.primary : colors.textMuted }]}>{o.label}</Text>
                    </TouchableOpacity>
                  );
                })}
            </View>

            <TextInput
              accessibilityLabel={`Commentaire du motif ${index + 1} : ${article}`}
              style={[styles.commentaire, { borderColor: colors.border, color: colors.text, backgroundColor: colors.background }]}
              value={part.commentaire}
              onChangeText={v => modifier(index, 'commentaire', v)}
              placeholder={option?.commentaire_obligatoire ? 'Commentaire (obligatoire)' : 'Commentaire (facultatif)'}
              placeholderTextColor={colors.textMuted}
              maxLength={500}
              editable={!disabled}
            />
          </View>
        );
      })}

      {reparti && (
        <Text testID="reste-a-repartir" style={[styles.reste, { color: reste === 0 ? colors.textMuted : colors.warning }]}>
          {reste === 0
            ? `Écart entièrement réparti (${aQualifier}).`
            : reste > 0
              ? `Reste à répartir : ${reste} sur ${aQualifier}.`
              : `Les motifs dépassent l'écart de ${-reste}.`}
        </Text>
      )}

      {peutAjouter && (
        <TouchableOpacity accessibilityRole="button" onPress={ajouter}>
          <Text style={[styles.ajouter, { color: colors.primary }]}>+ Ajouter un motif</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 8 },
  part: { gap: 8, borderRadius: 10 },
  ligneQuantite: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 12, fontWeight: '600' },
  quantite: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minWidth: 72, fontSize: 15, fontWeight: '700' },
  retirer: { marginLeft: 'auto', paddingVertical: 8, paddingHorizontal: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  chipLabel: { fontSize: 12, fontWeight: '600' },
  commentaire: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  reste: { fontSize: 12 },
  ajouter: { fontSize: 13, fontWeight: '600', paddingVertical: 4 },
});
