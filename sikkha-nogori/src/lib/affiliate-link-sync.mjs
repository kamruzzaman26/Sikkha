/** Sync live affiliate rows without changing activation state or resurrecting deleted links. */
export function planAffiliateLinkSync(rows) {
  const syncable = rows.filter((row) => row.deleted_at == null);
  return {
    updateIds: syncable.map((row) => row.id),
    createActive: rows.length === 0,
  };
}
