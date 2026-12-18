export const DESIGN_STYLES = ['katalog', 'buchhandlung', 'classic'];

export function normalizeDesignStyle(value) {
  if (DESIGN_STYLES.includes(value)) return value;
  return 'katalog';
}

export function chunkItems(list, size = 3) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const step = Math.max(1, Number(size) || 1);
  const rows = [];
  for (let i = 0; i < list.length; i += step) {
    rows.push(list.slice(i, i + step));
  }
  return rows;
}

export function getWoodLedgeSx(isDark) {
  const topBevel = isDark ? '#5A4230' : '#E6D2B5';
  const face1 = isDark ? '#433022' : '#C8A77D';
  const face2 = isDark ? '#2B1E15' : '#A68256';
  const shadowColor = isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(42, 28, 16, 0.20)';

  return {
    height: 11,
    width: '100%',
    borderRadius: '0 0 4px 4px',
    background: `repeating-linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.04) 0px,
      rgba(255, 255, 255, 0.04) 2px,
      rgba(0, 0, 0, 0.06) 2px,
      rgba(0, 0, 0, 0.06) 4px
    ), linear-gradient(180deg, ${topBevel} 0%, ${topBevel} 2px, ${face1} 3px, ${face2} 100%)`,
    borderTop: isDark
      ? '1px solid rgba(255, 255, 255, 0.14)'
      : '1px solid rgba(255, 255, 255, 0.45)',
    boxShadow: `0 6px 12px -2px ${shadowColor}, 0 2px 3px rgba(0, 0, 0, ${isDark ? '0.26' : '0.10'})`,
  };
}

export function getShelfRecessSx(isDark) {
  return {
    borderRadius: '10px 10px 0 0',
    background: isDark
      ? 'linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.05) 68%, rgba(0, 0, 0, 0.16) 100%)'
      : 'linear-gradient(180deg, transparent 0%, rgba(42, 33, 26, 0.02) 68%, rgba(42, 33, 26, 0.07) 100%)',
  };
}
