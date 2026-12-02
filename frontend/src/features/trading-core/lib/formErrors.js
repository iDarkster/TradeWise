/**
 * Turns API validation details into a { field: message } map.
 * Supports OLD's `{ fields: { ... } }` envelope as well as array details.
 */
export function toFieldErrors(details) {
  if (!details) return {};
  if (details.fields && typeof details.fields === 'object' && !Array.isArray(details.fields)) {
    return { ...details.fields };
  }
  if (!Array.isArray(details)) return {};
  return details.reduce((map, detail) => {
    if (detail?.path && detail?.message) map[detail.path] = detail.message;
    return map;
  }, {});
}
