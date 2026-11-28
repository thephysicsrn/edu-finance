const { Client } = require('pg');
require('dotenv').config({ path: '.env.local' });

async function cleanDatabase() {
  console.log('Connecting to Render Postgres for cleaning...');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  await client.connect();
  console.log('Connected!');

  await client.query('BEGIN');

  try {
    // 1. Limpeza de tabelas transacionais e dados fictícios
    console.log('Apagando faturas (invoices)...');
    await client.query('DELETE FROM invoices;');

    console.log('Apagando pagamentos (payments)...');
    await client.query('DELETE FROM payments;');

    console.log('Apagando frequências (attendance)...');
    await client.query('DELETE FROM attendance;');

    console.log('Apagando aulas (lessons)...');
    await client.query('DELETE FROM lessons;');

    console.log('Apagando matrículas (enrollments)...');
    await client.query('DELETE FROM enrollments;');

    console.log('Apagando alunos fictícios (students)...');
    await client.query('DELETE FROM students;');

    console.log('Apagando responsáveis fictícios (guardians)...');
    await client.query('DELETE FROM guardians;');

    // 2. Limpeza de usuários que não sejam do staff/equipe
    console.log('Removendo usuários de teste que não sejam da equipe escolar...');
    const staffEmails = [
      'admin@cursinhopro.com.br',
      'secretaria@cursinhopro.com.br',
      'professor@cursinhopro.com.br',
      'ti@edfinance.com.br'
    ];
    await client.query('DELETE FROM users WHERE email NOT IN ($1, $2, $3, $4);', staffEmails);

    // 3. Limpeza de turmas duplicadas
    console.log('Limpando turmas duplicadas...');
    await client.query('DELETE FROM classes WHERE id = $1;', ['533bbd68-9001-49ea-98ea-2faaa7d4efec']);

    // 4. Garante que exista 1 turma para cada curso (Medicina e Enem)
    const enemCourse = await client.query("SELECT id FROM courses WHERE code = 'INT-ENEM-2026';");
    if (enemCourse.rows.length > 0) {
      await client.query(`
        INSERT INTO classes (id, course_id, name, shift, room, capacity, start_date, end_date, is_active)
        VALUES ('33333333-4444-4444-4444-444444444444', $1, 'Turma Beta - Intensivo Enem (Noite)', 'NIGHT', 'Auditório 02', 40, '2026-02-01', '2026-11-30', true)
        ON CONFLICT (id) DO NOTHING;
      `, [enemCourse.rows[0].id]);
    }

    await client.query('COMMIT');
    console.log('✅ COMMIT REALIZADO COM SUCESSO!');

    // 5. Relatório final de verificação
    console.log('\n📊 ESTADO FINAL DO BANCO DE DADOS:');
    const tables = ['students', 'guardians', 'enrollments', 'invoices', 'payments', 'courses', 'classes', 'users'];
    for (const t of tables) {
      const res = await client.query(`SELECT count(*) FROM ${t}`);
      console.log(`- ${t}: ${res.rows[0].count} registro(s)`);
    }

    const remainingUsers = await client.query('SELECT name, email, role FROM users');
    console.log('\n👥 Usuários mantidos para acesso da equipe:');
    console.table(remainingUsers.rows);

    const remainingClasses = await client.query('SELECT c.name as turma, c.shift, co.name as curso FROM classes c JOIN courses co ON c.course_id = co.id');
    console.log('\n🏫 Turmas disponíveis para novas matrículas:');
    console.table(remainingClasses.rows);

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Erro durante limpeza, transação abortada:', error);
  } finally {
    await client.end();
  }
}

cleanDatabase();
