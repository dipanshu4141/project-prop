const IST_OFFSET_MS = 330 * 60_000;

/** Month boundaries in IST, as UTC instants. Default: current IST month. "YYYY-MM" selects another month. */
export function monthRange(month?: string): { from: Date; to: Date } {
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  let y = ist.getUTCFullYear();
  let m = ist.getUTCMonth();
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [yy, mm] = month.split('-').map(Number);
    y = yy;
    m = mm - 1;
  }
  return {
    from: new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS),
    to: new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS),
  };
}