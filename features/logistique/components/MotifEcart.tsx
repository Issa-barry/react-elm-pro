import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/shared/contexts/ThemeContext';
import type { MotifEcartOption } from '../types/logistique.types';

interface Props {
  article: string;
  /** Motifs proposés par le serveur pour l'étape et le sens. */
  options: MotifEcartOption[];
  motif: string | null;
  onChange: (motif: string) => void;
  disabled?: boolean;
}

/**
 * Motif d'un écart (ADR 0081) : un seul par ligne, choisi dans la liste du serveur, qui couvre tout
 * l'écart (D8 révisée le 20/12/2026). Aucun commentaire par motif, « Autre » compris (ECLOG-005
 * révisée) : l'écran propose un commentaire général facultatif.
 */
export function MotifEcart({ article, options, motif, onChange, disabled = false }: Props) {
  const { colors } = useTheme();

  return (
    <View style={styles.bloc} testID="motif-ecart">
      <Text style={[styles.label, { color: colors.textMuted }]}>
        Motif de l&apos;écart <Text style={{ color: colors.danger }} accessibilityElementsHidden importantForAccessibility="no">*</Text>
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`Motif : ${article}`}>
        {options.map(o => {
          const choisi = motif === o.value;
          return (
            <TouchableOpacity
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: choisi, checked: choisi, disabled }}
              accessibilityLabel={`Motif ${o.label} : ${article}`}
              onPress={() => !disabled && onChange(o.value)}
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
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 6 },
  label: { fontSize: 12, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  chipLabel: { fontSize: 12, fontWeight: '600' },
});
