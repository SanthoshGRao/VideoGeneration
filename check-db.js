const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: "postgresql://postgres.skllolmlvhnandptkjeh:santhosh%40123@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
  });
  
  await client.connect();

  const res = await client.query("SELECT id, \"userId\" FROM projects WHERE id = 'cmpg2bcu10000t0uqdw3ya2an'");
  console.log("Project:", res.rows);

  const users = await client.query("SELECT id, email, \"clerkId\" FROM users");
  console.log("Users:", users.rows);

  const exports = await client.query("SELECT id, \"projectId\", status FROM export_jobs WHERE \"projectId\" = 'cmpg2bcu10000t0uqdw3ya2an'");
  console.log("Exports:", exports.rows);

  await client.end();
}

main().catch(console.error);
