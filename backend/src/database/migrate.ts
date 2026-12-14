import 'reflect-metadata';
import { createDataSource } from './data-source.js';

// Usage: npm run migration:run | npm run migration:revert
const revert = process.argv.includes('--revert');
const dataSource = createDataSource();
await dataSource.initialize();
try {
  if (revert) {
    await dataSource.undoLastMigration({ transaction: 'each' });
    console.log('Reverted the last migration');
  } else {
    const applied = await dataSource.runMigrations({ transaction: 'each' });
    console.log(
      applied.length
        ? `Applied: ${applied.map((m) => m.name).join(', ')}`
        : 'Database schema is up to date',
    );
  }
} finally {
  await dataSource.destroy();
}
