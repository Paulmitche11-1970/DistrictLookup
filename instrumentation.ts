export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.WARM_LARGE_ADDRESS_IMPORTS === '1') {
    const { warmLargeAddressImports } = await import('./lib/startup-addresses');
    warmLargeAddressImports();
  }
}
