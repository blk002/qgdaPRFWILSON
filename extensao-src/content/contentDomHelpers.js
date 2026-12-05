export function mergeVideoIndexMaps(syncedMap = {}, localMap = {}) {
  return {
    ...(syncedMap && typeof syncedMap === 'object' ? syncedMap : {}),
    ...(localMap && typeof localMap === 'object' ? localMap : {}),
  };
}
