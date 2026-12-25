import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { runBenchmark } from '@/eval/benchmark';
import { INTENTS_DATASET, validateEvalDataset } from '@/eval/dataset';

function loadDotEnvFile(filePath: string): void {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  loadDotEnvFile(resolve(cwd, '.env.local'));
  loadDotEnvFile(resolve(cwd, '.env'));

  const validation = validateEvalDataset(INTENTS_DATASET);
  if (!validation.ok) {
    throw new Error(
      `Eval veri seti geçersiz:\n- ${validation.errors.join('\n- ')}`,
    );
  }

  const report = await runBenchmark(INTENTS_DATASET);

  const outputPath = resolve(cwd, 'reports/benchmark-results.json');
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf-8');

  console.log(
    `=== UX Ustası 30 Intent Benchmark (${report.single_count} single, ${report.page_count} page) ===`,
  );

  for (const method of report.methods) {
    console.log(`\n[${method.method}] ${method.label}`);
    if (method.status !== 'EXECUTED' || !method.metrics) {
      console.log(`  Durum: ATLANDI (${method.skip_reason})`);
      console.log(
        '  Canlı çalıştırma komutu (PowerShell): $env:GEMINI_NEON_API_KEY="..."; npm run eval:benchmark',
      );
      continue;
    }

    const m = method.metrics;
    console.log(
      `  Tam eşleşme: ${m.exact_match_count}/${m.total_intents} (${formatPct(m.exact_match_rate)})`,
    );
    console.log(
      `  Kabul edilebilir küme uyumu: ${m.acceptable_set_match_count}/${m.total_intents} (${formatPct(m.acceptable_set_match_rate)})`,
    );
    console.log(
      `  Single tam / Page kabul / NO_FIT tespiti: ${formatPct(m.single_exact_rate)} / ${formatPct(m.page_acceptable_rate)} / ${formatPct(m.no_fit_detection_rate)}`,
    );
    console.log(
      `  Geçersiz ID oranı: ${m.invalid_id_count}/${m.total_predicted_ids} (${formatPct(m.invalid_id_rate)})`,
    );
    console.log(
      `  Gecikme: p50=${m.latency_p50_ms} ms | p95=${m.latency_p95_ms} ms | ort=${m.latency_mean_ms} ms`,
    );
  }

  console.log(`\nRapor kaydedildi: ${outputPath}`);
}

void main();
