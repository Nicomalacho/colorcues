const { Client } = require('pg');
const fs = require('fs');

async function main() {
  const client = new Client({
    host: 'aws-1-us-east-2.pooler.supabase.com',
    port: 5432,
    database: 'postgres',
    user: 'postgres.gwnwlscspbenrdhsulgn',
    password: 'YgtDyzX2RiDzQef@Cgz*',
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
    console.log('Connected!');
    
    const sql = fs.readFileSync('supabase/schema.sql', 'utf8');
    await client.query(sql);
    console.log('Schema executed successfully!');
    
    // Verify
    const res = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
    console.log('Tables:', res.rows.map(r => r.tablename).join(', '));
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

main();
