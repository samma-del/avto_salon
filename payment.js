module.exports = function mountTestPayments(app, pool, portal) {
  app.post(
    '/api/test-payments/:id/:action',
    ...portal.bookingAccess,
    async (req, res) => {
      res.set('Cache-Control', 'no-store');

      const { id, action } = req.params;
      if (
        !/^[1-9]\d{0,9}$/.test(id) ||
        Number(id) > 2147483647 ||
        !['start', 'check'].includes(action)
      ) {
        return res.status(400).json({ error: 'Төлем сұранысы қате.' });
      }

      const params = [id, req.account.account_id];

      if (action === 'start') {
        await pool.query(
          `UPDATE public.test_drive_requests
           SET test_paid_at = NOW()
           WHERE request_id = $1
             AND account_id = $2
             AND fee_amount > 0
             AND test_paid_at IS NULL
             AND cancelled_at IS NULL
             AND (drive_date + drive_time) >
                 (NOW() AT TIME ZONE 'Asia/Almaty')`,
          params
        );
      }

      const { rows: [booking] } = await pool.query(
        `SELECT fee_amount, test_paid_at, cancelled_at,
                (drive_date + drive_time) >
                  (NOW() AT TIME ZONE 'Asia/Almaty') AS upcoming
         FROM public.test_drive_requests
         WHERE request_id = $1 AND account_id = $2`,
        params
      );

      if (!booking || !(Number(booking.fee_amount) > 0)) {
        return res.status(404).json({ error: 'Ақылы өтінім табылмады.' });
      }

      if (booking.cancelled_at) {
        return res.status(409).json({ error: 'Бұл өтінім тоқтатылған.' });
      }

      if (!booking.test_paid_at && !booking.upcoming) {
        return res.status(409).json({ error: 'Тест-драйв уақыты өтіп кеткен.' });
      }

      return res.json({
        state: booking.test_paid_at ? 'paid' : 'pending',
        amount: Number(booking.fee_amount)
      });
    }
  );

  app.use('/api/test-payments', portal.jsonError);
  console.log('Демо төлем маршруты қосылды');
};