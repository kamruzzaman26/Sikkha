/** Sync non-deleted affiliate rows without changing their activation state. */
export function planAffiliateLinkSync(rows) {
  const syncable = rows.filter((row) => row.deleted_at == null);
  return { updateIds: syncable.map((row) => row.id), createActive: syncable.length === 0 };
}
