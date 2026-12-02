const express = require('express');
const path = require('node:path');
const { Pool } = require('pg');

const app = express();
const pool = new Pool({ connectionTimeoutMillis: 5000 });

const testDriveTimes = ['10:00', '11:00', '14:00', '15:00', '16:00'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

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

  return sendRows(
    response,
    `SELECT *
     FROM find_cars($1::text, $2::numeric)
     ORDER BY brand, model, car_id`,
    [brand?.trim() || null, maxPrice ?? null]
  );
});

app.get('/api/stats', async (request, response) => {
  return sendRows(response, 'SELECT * FROM catalog_stats()');
});

app.get('/api/stats/brands', async (request, response) => {
  return sendRows(response, 'SELECT * FROM brand_stats()');
});

app.get('/api/test-drives/available', async (request, response) => {
  const { carId, date } = request.query;

  if (
    typeof carId !== 'string' ||
    !/^[1-9]\d*$/.test(carId) ||
    Number(carId) > 2147483647 ||
    typeof date !== 'string' ||
    !datePattern.test(date)
  ) {
    return response.status(400).json({
      error: 'Көлік пен күнді дұрыс таңда.'
    });
  }

  try {
    const { rows } = await pool.query(
      `SELECT to_char($2::date + slot.start_time, 'HH24:MI') AS time
       FROM unnest($3::time[]) AS slot(start_time)
       WHERE ($2::date + slot.start_time) >
             (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Almaty')
         AND EXISTS (
           SELECT 1
           FROM cars
           WHERE car_id = $1::integer
         )
         AND NOT EXISTS (
           SELECT 1
           FROM test_drive_requests AS booked
           WHERE booked.car_id = $1::integer
             AND booked.drive_date = $2::date
             AND booked.drive_time = slot.start_time
         )
       ORDER BY slot.start_time`,
      [carId, date, testDriveTimes]
    );

    return response.json(rows.map((row) => row.time));
  } catch (error) {
    if (error.code === '22007' || error.code === '22008') {
      return response.status(400).json({ error: 'Күнді дұрыс енгіз.' });
    }

    console.error('Бос уақыттарды жүктеу қатесі:', error.message);
    return response.status(500).json({
      error: 'Бос уақыттарды жүктеу мүмкін болмады.'
    });
  }
});

app.post('/api/test-drives', express.json(), async (request, response) => {
  const { carId, customerName, date, time } = request.body ?? {};
  const name = typeof customerName === 'string' ? customerName.trim() : '';

  if (
    !Number.isInteger(carId) ||
    carId < 1 ||
    carId > 2147483647 ||
    name.length < 2 ||
    name.length > 80 ||
    typeof date !== 'string' ||
    !datePattern.test(date) ||
    !testDriveTimes.includes(time)
  ) {
    return response.status(400).json({
      error: 'Көлікті, атыңды, күнді және уақытты дұрыс енгіз.'
    });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO test_drive_requests (
         car_id, customer_name, drive_date, drive_time
       )
       SELECT $1, $2, $3::date, $4::time
       WHERE ($3::date + $4::time) >
             (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Almaty')
       RETURNING request_id`,
      [carId, name, date, time]
    );

    if (rows.length === 0) {
      return response.status(400).json({
        error: 'Алдағы күн мен уақытты таңда.'
      });
    }

    return response.status(201).json({
      requestId: rows[0].request_id
    });
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({
        error: 'Бұл көлік осы уақытта бос емес. Басқа уақытты таңда.'
      });
    }

    if (error.code === '23503') {
      return response.status(400).json({
        error: 'Көлік каталогтан табылмады. Бетті жаңарт.'
      });
    }

    if (error.code === '22007' || error.code === '22008') {
      return response.status(400).json({ error: 'Күнді дұрыс енгіз.' });
    }

    console.error('Тест-драйв қатесі:', error.message);
    return response.status(500).json({
      error: 'Өтінімді сақтау мүмкін болмады.'
    });
  }
});

app.use(express.static(path.join(__dirname, 'public')));

const server = app.listen(3000);

server.on('listening', () => {
  console.log('Сайт ашылды: http://localhost:3000');
});

server.on('error', (error) => {
  console.error('Сервер іске қосылмады:', error.message);
  process.exitCode = 1;
});