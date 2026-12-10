import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { instances } from './instances';
import { inAgency } from './agency-scope';
import { database } from './store';

// Complete unusually large first-time imports before health checks can send
// visitor traffic to this instance. Persisted databases are reused normally.
export function warmLargeAddressImports() {
  for (const instance of instances) {
    const file = path.join(process.cwd(), 'data', instance.seedDirectory, 'addresses.json.gz');
    if (existsSync(file) && statSync(file).size >= 50 * 1024 * 1024) {
      const started = Date.now();
      inAgency(instance.id, () => database().prepare('SELECT 1').get());
      console.info(`Address database ready: ${instance.id} (${Date.now() - started} ms)`);
    }
  }
}
