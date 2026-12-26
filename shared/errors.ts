/** What the admin panel keeps about a failure. Ids, addresses and quoted values are cut out: they may belong to a person. */
export const messageOf = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error))
  .replace(/\S+@\S+/g, '…')
  .replace(/(["'`]).*?\1/gs, '…')
  .replace(/\d{4,}/g, '…')
  .slice(0, 200);

/** The address where it happened, without ids */
export const placeOf = (method: string, path: string) => `${method} ${path.replace(/\/[^/]*\d[^/]*/g, '/…').slice(0, 80)}`;
