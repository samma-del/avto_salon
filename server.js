const express = require('express');
const path = require('node:path');
const { Pool } = require('pg');

const app = express();
const pool = new Pool({ connectionTimeoutMillis: 5000 });
const portal = require('./portal')(app, pool);

const testDriveTimes = ['10:00', '11:00', '14:00', '15:00', '16:00'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const maxCarId = 2147483647;

async function sendRows(response, sql, params = []) {
  try {
    const { rows } = await pool.query(sql, params);
    return response.json(rows);
  } catch (error) {
    console.error('PostgreSQL қатесі:', error.message);
    return response.status(500).json({
      error: 'Деректерді жүктеу мүмкін болмады.'
    });
  }
}

app.get('/api/cars', async (request, response) => {
  const { brand, maxPrice } = request.query;

  if (brand !== undefined && typeof brand !== 'string') {
    return response.status(400).json({ error: 'Марка қате енгізілді.' });
  }

  if (
    maxPrice !== undefined &&
    (typeof maxPrice !== 'string' || !/^\d+(\.\d{1,2})?$/.test(maxPrice))
  ) {
    return response.status(400).json({ error: 'Баға қате енгізілді.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT c.*, b.name AS brand
       FROM public.cars AS c
       JOIN public.brands AS b ON b.brand_id = c.brand_id
       WHERE ($1::text IS NULL OR LOWER(b.name) = LOWER($1::text))
         AND ($2::numeric IS NULL OR c.price <= $2::numeric)
       ORDER BY b.name, c.model, c.car_id`,
      [brand?.trim() || null, maxPrice ?? null]
    );

    return response.json(rows);
  } catch (error) {
    console.error('КАТАЛОГ:', error.code ?? '', error.message);
    return response.status(500).json({
      error: 'Каталог SQL сұранысында қате шықты.'
    });
  }
});

app.get('/api/stats', (request, response) => {
  return sendRows(response, `
    SELECT COUNT(*) AS total_cars,
           COUNT(DISTINCT brand_id) AS total_brands,
           ROUND(AVG(price), 2) AS average_price
    FROM public.cars
  `);
});

app.get('/api/stats/brands', (request, response) => {
  return sendRows(response, 'SELECT * FROM brand_stats()');
});

app.post(
  '/api/test-drives',
  ...portal.bookingAccess,
  express.json({ limit: '8kb' }),
  async (request, response) => {
    const { carId, date, time } = request.body ?? {};

    if (
      !Number.isInteger(carId) ||
      carId < 1 ||
      carId > maxCarId ||
      typeof date !== 'string' ||
      !datePattern.test(date) ||
      !testDriveTimes.includes(time)
    ) {
      return response.status(400).json({ error: 'Көлік, күн және уақытты тексер.' });
    }

    try {
      const { rows } = await pool.query(
        `INSERT INTO test_drive_requests (
           car_id, customer_name, drive_date, drive_time, account_id
         )
         SELECT $1, $2, $3::date, $4::time, $5
         WHERE ($3::date + $4::time) >
               (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Almaty')
         RETURNING request_id`,
        [carId, request.account.display_name, date, time, request.account.account_id]
      );

      if (rows.length === 0) {
        return response.status(400).json({ error: 'Алдағы күн мен уақытты таңда.' });
      }

      return response.status(201).json({ requestId: rows[0].request_id });
    } catch (error) {
      if (error.code === '23505') {
        return response.status(409).json({
          error: 'Бұл уақыт бос емес. Басқа уақытты таңда.'
        });
      }

      if (error.code === '23503') {
        return response.status(400).json({ error: 'Көлік табылмады. Бетті жаңарт.' });
      }

      if (error.code === '22007' || error.code === '22008') {
        return response.status(400).json({ error: 'Күнді дұрыс енгіз.' });
      }

      throw error;
    }
  }
);

app.use('/api/test-drives', portal.jsonError);
app.use(express.static(path.join(__dirname, 'public')));

const server = app.listen(3000);

server.on('listening', () => {
  console.log('Сайт ашылды: http://localhost:3000');
});

server.on('error', (error) => {
  console.error('Сервер іске қосылмады:', error.message);
  process.exitCode = 1;
});