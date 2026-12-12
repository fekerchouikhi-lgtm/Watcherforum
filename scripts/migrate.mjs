import postgres from 'postgres';
import fs from 'fs';
import path from 'path';

const dbUrl = "postgresql://postgres:Shouikhy2029@db.xgaphvaxvexbcnvozakj.supabase.co:5432/postgres";
if (!dbUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const sql = postgres(dbUrl, { ssl: 'require' });

async function migrate() {
  try {
    const files = fs.readdirSync('db').filter(f => f.endsWith('.sql')).sort();
    for (const file of files) {
      console.log(`Applying ${file}...`);
      const schema = fs.readFileSync(path.join('db', file), 'utf8');
      await sql.unsafe(schema);
      console.log(`Applied ${file}`);
    }
    console.log("Migration finished.");
  } catch (err) {
    console.error(err);
  } finally {
    await sql.end();
  }
}
migrate();
