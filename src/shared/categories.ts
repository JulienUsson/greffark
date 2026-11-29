export type Weapon = 'CL' | 'CO' | 'BB';
export type Sex = 'F' | 'H';
export type Face = '80' | '60' | '40' | 'TCL' | 'TCO';
export type PriceTier = 'youth' | 'adult' | 'beginner';

export const WEAPONS: { code: Weapon; label: string }[] = [
  { code: 'CL', label: 'Arc classique' },
  { code: 'CO', label: 'Arc à poulies' },
  { code: 'BB', label: 'Arc nu' },
];

export type AgeCategory = {
  code: string;
  label: string;
  weapons: Weapon[];
  tier: PriceTier;
  sexed: boolean;
};

export const AGE_CATEGORIES: AgeCategory[] = [
  { code: 'U11', label: 'U11', weapons: ['CL'], tier: 'youth', sexed: true },
  { code: 'U13', label: 'U13', weapons: ['CL', 'CO'], tier: 'youth', sexed: true },
  { code: 'U15', label: 'U15', weapons: ['CL', 'CO', 'BB'], tier: 'youth', sexed: true },
  { code: 'U18', label: 'U18', weapons: ['CL', 'CO', 'BB'], tier: 'youth', sexed: true },
  { code: 'U21', label: 'U21', weapons: ['CL', 'CO', 'BB'], tier: 'youth', sexed: true },
  { code: 'S1', label: 'Senior 1', weapons: ['CL', 'CO', 'BB'], tier: 'adult', sexed: true },
  { code: 'S2', label: 'Senior 2', weapons: ['CL', 'CO', 'BB'], tier: 'adult', sexed: true },
  { code: 'S3', label: 'Senior 3', weapons: ['CL', 'CO', 'BB'], tier: 'adult', sexed: true },
  { code: 'DEB', label: 'Débutant', weapons: ['CL'], tier: 'beginner', sexed: false },
  { code: 'DEC', label: 'Découverte', weapons: ['CL'], tier: 'beginner', sexed: false },
];

export const FACE_LABELS: Record<Face, string> = {
  '80': 'Blason 80 cm',
  '60': 'Blason 60 cm',
  '40': 'Blason 40 cm',
  TCL: 'Trispot classique / arc nu',
  TCO: 'Trispot poulies',
};

export function findAgeCategory(code: string): AgeCategory | undefined {
  return AGE_CATEGORIES.find((c) => c.code === code);
}

export function isValidCombination(weapon: Weapon, ageCategory: string): boolean {
  return findAgeCategory(ageCategory)?.weapons.includes(weapon) ?? false;
}

export function ianseoClass(ageCategory: string, sex: Sex): string {
  const category = findAgeCategory(ageCategory);
  if (!category) throw new Error(`Catégorie inconnue : ${ageCategory}`);
  return category.sexed ? `${category.code}${sex}` : category.code;
}

export function trispotAllowed(weapon: Weapon, ageCategory: string): boolean {
  if (weapon === 'CL') return ['U18', 'U21', 'S1', 'S2', 'S3'].includes(ageCategory);
  if (weapon === 'BB') return ['U21', 'S1', 'S2', 'S3'].includes(ageCategory);
  return false;
}

export function faceFor(weapon: Weapon, ageCategory: string, trispot: boolean): Face {
  if (!isValidCombination(weapon, ageCategory)) throw new Error(`${weapon} ${ageCategory} n'existe pas`);
  if (weapon === 'CO') return 'TCO';
  if (weapon === 'CL' && ['U11', 'DEB', 'DEC'].includes(ageCategory)) return '80';
  if (weapon === 'CL' && ['U13', 'U15'].includes(ageCategory)) return '60';
  if (weapon === 'BB' && ['U15', 'U18'].includes(ageCategory)) return '60';
  return trispot && trispotAllowed(weapon, ageCategory) ? 'TCL' : '40';
}

export type Prices = Record<PriceTier, number | null>;

export function priceFor(ageCategory: string, prices: Prices): number | null {
  const category = findAgeCategory(ageCategory);
  if (!category) return null;
  return prices[category.tier];
}

export function normalizeClub(club: string): string {
  return club
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function normalizeLicence(licence: string): string {
  return licence.replace(/\s+/g, '').toUpperCase();
}
