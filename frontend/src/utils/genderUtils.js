const FEMALE_VALUES = new Set(['girls', 'female', 'girl', 'women', 'female only', 'girls only']);
const MALE_VALUES = new Set(['boys', 'male', 'boy', 'men', 'male only', 'boys only']);
const FAMILY_VALUES = new Set(['family', 'families']);
const BOTH_VALUES = new Set(['both', 'unisex', 'co-ed', 'coed', 'all', 'male & female', 'both (boys & girls)']);

/**
 * Normalize raw stay gender policy values (including legacy Boys/Girls/Both DB strings)
 * into a canonical category ('male' | 'female' | 'family' | 'both' | 'custom') and display label.
 */
export function resolveGenderPolicy(stayOrValue, { useTitleFallback = false, variant = 'badge' } = {}) {
  const isObject = stayOrValue && typeof stayOrValue === 'object' && !Array.isArray(stayOrValue);
  const rawValue = isObject
    ? (stayOrValue.genderType || stayOrValue.gender || stayOrValue.targetGender || '')
    : Array.isArray(stayOrValue)
    ? stayOrValue.join(', ')
    : (stayOrValue || '');

  const trimmed = String(rawValue).trim();
  const normalized = trimmed.toLowerCase();
  const title = isObject ? String(stayOrValue.title || stayOrValue.propertyName || '') : '';

  let category;
  if (MALE_VALUES.has(normalized)) {
    category = 'male';
  } else if (FEMALE_VALUES.has(normalized)) {
    category = 'female';
  } else if (FAMILY_VALUES.has(normalized)) {
    category = 'family';
  } else if (BOTH_VALUES.has(normalized) || !normalized) {
    if (!normalized && useTitleFallback && title) {
      if (/girls|\bfemale\b|\bwomen\b/i.test(title)) {
        category = 'female';
      } else if (/bachelor|boys|\bmale\b|\bmen\b/i.test(title)) {
        category = 'male';
      } else {
        category = 'both';
      }
    } else {
      category = 'both';
    }
  } else {
    return {
      category: 'custom',
      label: trimmed.charAt(0).toUpperCase() + trimmed.slice(1),
    };
  }

  const labels = {
    male: variant === 'short' ? 'Male' : 'Male only',
    female: variant === 'short' ? 'Female' : 'Female only',
    family: 'Family',
    both: 'Male & Female',
  };

  return { category, label: labels[category] };
}
