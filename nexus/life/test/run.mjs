// Standalone, offline-only checks. Never import Nexus or use real instance data.
import { fileURLToPath } from 'node:url';
import { basename } from 'node:path';

if (process.argv.length !== 3 || process.argv[2] !== '--offline') {
  console.error('Usage: node test/run.mjs --offline');
  process.exitCode = 2;
} else {
  const totals = {passed:0, failed:0, skipped:0};
  async function test(title, run) {
    try {
      await run();
      totals.passed++;
      console.log('PASS', title);
    } catch (err) {
      const skip = err?.code === 'FIXTURE_UNAVAILABLE';
      totals[skip?'skipped':'failed']++;
      // Never echo exception messages, bodies, absolute paths, session values or codes.
      const frame = err?.stack?.match(/[/\\]test[/\\]([A-Za-z0-9_-]+\.mjs:\d+:\d+)/)?.[1] || 'test setup';
      const code = /^[A-Z_0-9]{1,48}$/.test(err?.code || '') ? err.code : 'CHECK_FAILED';
      console.log(skip?'SKIP':'FAIL',title,code,frame);
    }
  }
  try {
    const suites = ['./isolation.mjs','./memory.mjs','./chooser.mjs','./diary.mjs','./session.mjs','./review.mjs'];
    for (const entry of suites) {
      try {
        const suite=await import(entry);
        await suite.run(test);
      } catch {
        totals.failed++;
        console.log('FAIL',basename(fileURLToPath(new URL(entry,import.meta.url))),'SUITE_LOAD_OR_SETUP');
      }
    }
  } finally {
    console.log('Life offline checks · passed '+totals.passed+', failed '+totals.failed+', skipped '+totals.skipped);
    if (totals.failed || totals.skipped || totals.passed === 0) process.exitCode = 1;
  }
}
