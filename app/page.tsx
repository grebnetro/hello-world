import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Lab from '../components/Lab';

export default function Page() {
  // Read at build time so the sample button and the CLI share one file.
  const sampleCsv = readFileSync(join(process.cwd(), 'sample_skus.csv'), 'utf8');
  return <Lab sampleCsv={sampleCsv} />;
}
