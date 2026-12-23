/** What the monitoring page keeps about a failure. Ids, addresses and quoted values are cut out: they may belong to a person. */
export function describeError(method: string, path: string, error: unknown) {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return {
    place: `${method} ${path.replace(/\/[^/]*\d[^/]*/g, '/…').slice(0, 80)}`,
    message: text
      .replace(/\S+@\S+/g, '…')
      .replace(/(["'`]).*?\1/gs, '…')
      .replace(/\d{4,}/g, '…')
      .slice(0, 200),
  };
}
