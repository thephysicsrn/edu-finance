const { Client } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

async function migrate() {
  const connectionString = process.env.DATABASE_URL;
  console.log('Connecting to Render Postgres...');
  
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false }
  });

  await client.connect();
  console.log('Connected successfully!');

  // 1. Run supabase_setup.sql
  const setupSql = fs.readFileSync(path.join(__dirname, '../src/db/migrations/supabase_setup.sql'), 'utf8');
  console.log('Executing base schema & initial data...');
  await client.query(setupSql);
  console.log('Base schema and seed executed!');

  // 2. Add extra columns if not present
  console.log('Ensuring all financial and academic columns exist...');
  
  const alterStatements = [
    // Enrollments
    `ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "material_fee" decimal(10, 2) DEFAULT '0.00' NOT NULL;`,
    `ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "material_installments" integer DEFAULT 1 NOT NULL;`,
    
    // Invoices
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "tuition_amount" decimal(10, 2);`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "material_amount" decimal(10, 2) DEFAULT '0.00' NOT NULL;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "is_unified" boolean DEFAULT false NOT NULL;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "unified_details" text;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "gateway" varchar(50) DEFAULT 'INTERNAL' NOT NULL;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "gateway_invoice_id" varchar(255);`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "gateway_payment_url" text;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "barcode" varchar(100);`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "pix_copia_e_cola" text;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "pix_qrcode_url" text;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "last_synced_at" timestamp;`,
    `ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "notes" text;`,

    // Pos Terminals
    `CREATE TABLE IF NOT EXISTS "pos_terminals" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "name" varchar(100) NOT NULL,
      "provider" varchar(50) DEFAULT 'MERCADO_PAGO_POINT' NOT NULL,
      "device_id" varchar(100) NOT NULL UNIQUE,
      "model" varchar(50) DEFAULT 'SmartPOS',
      "is_active" boolean DEFAULT true NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );`,

    // Payments extra fields
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "source" varchar(50) DEFAULT 'GATEWAY_WEBHOOK';`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "pos_terminal_id" uuid REFERENCES "pos_terminals"("id") ON DELETE SET NULL;`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "card_brand" varchar(50);`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "card_last_digits" varchar(4);`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "nsu" varchar(100);`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "authorization_code" varchar(100);`,
    `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "installments" integer DEFAULT 1;`,

    // Ensure TI DevOps user exists
    `INSERT INTO "users" ("id", "name", "email", "password_hash", "role", "is_active")
     VALUES ('99999999-9999-9999-9999-999999999999', 'Administrador de TI (DevOps)', 'ti@edfinance.com.br', '$2a$10$wT0n2H3i8cR4K9uL.6d1jeZ5H9P8y1B0k3m5f7q9s1t3v5x7z9A2C', 'ADMIN', true)
     ON CONFLICT ("email") DO UPDATE SET "role" = 'ADMIN';`
  ];

  for (const stmt of alterStatements) {
    try {
      await client.query(stmt);
    } catch (err) {
      console.warn('Notice on statement:', err.message);
    }
  }

  // 3. Check tables count
  const res = await client.query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `);

  console.log('✅ TABLES CREATED IN RENDER:');
  console.log(res.rows.map(r => r.table_name).join(', '));

  await client.end();
  console.log('🚀 MIGRATION TO RENDER COMPLETE!');
}

migrate().catch(e => {
  console.error('Migration failed:', e);
  process.exit(1);
});
