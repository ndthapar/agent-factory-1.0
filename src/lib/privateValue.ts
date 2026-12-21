// Use Secrets Store bindings in production. Strings support offline fixtures.
export type PrivateValue = SecretsStoreSecret | string;

export async function privateValue(value?: PrivateValue): Promise<string | undefined> {
  if (typeof value === 'string' || value === undefined) return value;
  try {
    const result = await value.get();
    if (typeof result === 'string' && result.trim()) return result;
  } catch {
    // Binding errors can contain private names and details.
  }
  throw new Error('Private configuration unavailable');
}
